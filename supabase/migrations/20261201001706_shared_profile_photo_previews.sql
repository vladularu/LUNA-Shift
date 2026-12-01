begin;

alter function luna_sharing.current_profile_photo(uuid) rename to current_profile_photo_source;

create table luna_sharing.profile_photo_previews (
  user_id uuid primary key references luna_private_cloud.accounts(user_id) on delete cascade,
  source_key text not null check (source_key ~ '^[a-f0-9]{64}$'),
  -- A null image records a rejected source so it is only decoded once.
  image text check (length(image) between 4 and 262144 and length(image)%4=0
    and image ~ '^/9j/[A-Za-z0-9+/]*={0,2}$')
);
alter table luna_sharing.profile_photo_previews enable row level security;
revoke all on luna_sharing.profile_photo_previews from public, anon, authenticated, service_role;

create function luna_sharing.clear_obsolete_profile_photo_preview() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from luna_sharing.profile_photo_previews
   where user_id=new.user_id and source_key is distinct from
     encode(extensions.digest(luna_sharing.current_profile_photo_source(new.user_id),'sha256'),'hex');
  return new;
end;
$$;
create trigger clear_obsolete_profile_photo_preview after update of revision on luna_private_cloud.accounts
  for each row when (old.revision is distinct from new.revision)
  execute function luna_sharing.clear_obsolete_profile_photo_preview();

-- Reuse the same session checks for JWT-authenticated RPCs and the trusted Edge Function.
create function luna_sharing.require_actor(p_actor uuid, p_session_claim text) returns uuid
language plpgsql stable security definer set search_path='' as $$
begin
  if p_session_claim is null or p_session_claim !~ '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' then
    raise exception using errcode='42501', message='SHARE_UNAUTHENTICATED';
  end if;
  if p_actor is null or not exists (
    select 1 from auth.users u join auth.sessions s on s.user_id=u.id
    where u.id=p_actor and s.id=p_session_claim::uuid and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
      and (s.not_after is null or s.not_after>now())
  ) then
    raise exception using errcode='42501', message='SHARE_UNAUTHENTICATED';
  end if;
  return p_actor;
end;
$$;
create or replace function luna_sharing.require_actor() returns uuid
language sql stable security definer set search_path='' as $$
  select luna_sharing.require_actor(auth.uid(), auth.jwt()->>'session_id');
$$;

create function luna_sharing.profile_photo_owner(p_calendar_id uuid, p_actor uuid) returns uuid
language plpgsql set search_path='' as $$
declare owner_id uuid; consent boolean;
begin
  select c.owner_id into owner_id from luna_sharing.calendars c where c.id=p_calendar_id for share;
  if not found then raise exception using errcode='42501', message='SHARE_NOT_FOUND'; end if;
  select m.share_profile_photo into consent from luna_sharing.members m
   where m.calendar_id=p_calendar_id and m.user_id=p_actor and m.status='ACTIVE' for share;
  if not found then raise exception using errcode='42501', message='SHARE_NOT_FOUND'; end if;
  return case when consent then owner_id else null end;
end;
$$;

create function public.sharing_get_profile_photo_v2(p_calendar_id uuid, p_known_key text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; source_digest text; image text; photo_key text; same boolean; needs_normalization boolean:=false;
begin
  owner_id:=luna_sharing.profile_photo_owner(p_calendar_id,luna_sharing.require_actor());
  if p_known_key is not null and p_known_key !~ '^[a-f0-9]{64}$' then
    raise exception using errcode='22023', message='SHARE_INVALID_ARGUMENT';
  end if;
  if owner_id is not null then
    source_digest:=encode(extensions.digest(luna_sharing.current_profile_photo_source(owner_id),'sha256'),'hex');
    if source_digest is not null then
      select p.image into image from luna_sharing.profile_photo_previews p
       where p.user_id=owner_id and p.source_key=source_digest;
      needs_normalization:=not found;
    end if;
  end if;
  photo_key:=encode(extensions.digest(image,'sha256'),'hex');
  same:=coalesce(photo_key=p_known_key,false);
  return jsonb_build_object('calendarId',p_calendar_id,'photoKey',photo_key,
    'image',case when same then null else image end,'unchanged',same,'needsNormalization',needs_normalization);
end;
$$;

create or replace function public.sharing_get_profile_photo(p_calendar_id uuid, p_known_key text default null) returns jsonb
language sql security definer set search_path='' as $$
  select public.sharing_get_profile_photo_v2(p_calendar_id,p_known_key)-'needsNormalization';
$$;

-- Only the Edge Function may receive source bytes or record the output of the codec.
create function public.sharing_normalize_profile_photo(
  p_calendar_id uuid, p_actor uuid, p_session_id text, p_source_key text default null, p_preview text default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; source_image text; source_digest text;
begin
  owner_id:=luna_sharing.profile_photo_owner(p_calendar_id,luna_sharing.require_actor(p_actor,p_session_id));
  if owner_id is null then return null; end if;

  -- Serialize a cache write with Private Cloud updates and deletes of the source.
  if p_source_key is not null then
    perform 1 from luna_private_cloud.accounts where user_id=owner_id for share;
    if not found then return null; end if;
  end if;
  source_image:=luna_sharing.current_profile_photo_source(owner_id);
  source_digest:=encode(extensions.digest(source_image,'sha256'),'hex');
  if source_digest is null then return null; end if;
  if p_source_key is null then
    if exists (select 1 from luna_sharing.profile_photo_previews p
                where p.user_id=owner_id and p.source_key=source_digest) then return null; end if;
    return jsonb_build_object('sourceKey',source_digest,'image',source_image);
  end if;
  if p_source_key=source_digest then
    insert into luna_sharing.profile_photo_previews as p(user_id,source_key,image)
      values(owner_id,source_digest,p_preview)
      on conflict (user_id) do update set source_key=excluded.source_key,image=excluded.image
      where p.source_key<>excluded.source_key;
  end if;
  return null;
end;
$$;

revoke all on function luna_sharing.require_actor(uuid,text), luna_sharing.profile_photo_owner(uuid,uuid),
  luna_sharing.clear_obsolete_profile_photo_preview(), luna_sharing.current_profile_photo_source(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.sharing_get_profile_photo_v2(uuid,text) from public, anon;
grant execute on function public.sharing_get_profile_photo_v2(uuid,text) to authenticated;
revoke all on function public.sharing_normalize_profile_photo(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.sharing_normalize_profile_photo(uuid,uuid,text,text,text) to service_role;

commit;
