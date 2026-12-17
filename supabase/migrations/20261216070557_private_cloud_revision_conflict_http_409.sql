-- A stale revision must reach the client as HTTP 409. PostgREST retries SQLSTATE
-- 40001 with the same stale revision, which can exhaust the API connection pool.
create or replace function public.private_cloud_write(
  p_expected_actor uuid, p_expected_revision bigint, p_mutation_id uuid, p_document jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := luna_private_cloud.require_actor();
  current_revision bigint;
  receipt luna_private_cloud.mutations;
  next_revision bigint;
  write_time timestamptz;
begin
  if p_expected_actor is distinct from actor then
    raise exception using errcode='42501', message='CLOUD_ACCOUNT_CHANGED';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_expected_revision > 9007199254740990
     or p_mutation_id is null or p_document is null
     or jsonb_typeof(p_document) <> 'object'
     or p_document->>'format' is distinct from 'lunashift-private-cloud'
     or p_document->'version' is distinct from '1'::jsonb
     or jsonb_typeof(p_document->'data') is distinct from 'object'
     or jsonb_typeof(p_document->'presentation') is distinct from 'object'
     or octet_length(p_document::text)>16777216 then
    raise exception using errcode='22023', message='CLOUD_INVALID_DOCUMENT';
  end if;

  -- The account lock serializes receipt lookup, quota evaluation and revision allocation.
  insert into luna_private_cloud.accounts(user_id) values(actor) on conflict do nothing;
  select revision into current_revision from luna_private_cloud.accounts where user_id=actor for update;
  write_time := clock_timestamp();
  select * into receipt from luna_private_cloud.mutations
    where user_id=actor and mutation_id=p_mutation_id;

  if found and receipt.updated_at > write_time - interval '720 hours' then
    if receipt.expected_revision <> p_expected_revision
      or receipt.document_digest <> encode(extensions.digest(p_document::text,'sha256'),'hex') then
      raise exception using errcode='22023', message='CLOUD_MUTATION_REUSED';
    end if;
    return jsonb_build_object('revision',receipt.revision,'updatedAt',receipt.updated_at,'document',p_document);
  end if;

  -- After receipt expiry, the monotonic revision still prevents replaying a committed write.
  if current_revision <> p_expected_revision then
    raise exception using errcode='PT409', message='CLOUD_REVISION_CONFLICT';
  end if;
  if receipt.mutation_id is not null or exists (
    select 1 from luna_private_cloud.snapshots s
    where s.user_id=actor and s.mutation_id=p_mutation_id
  ) then
    raise exception using errcode='22023', message='CLOUD_MUTATION_REUSED';
  end if;

  -- The 120th successful write in the preceding hour exhausts the account quota.
  if exists (
    select 1 from luna_private_cloud.mutations m
    where m.user_id=actor and m.updated_at > write_time - interval '1 hour'
    order by m.updated_at desc
    offset 119 limit 1
  ) then
    raise exception using errcode='PT429', message='CLOUD_RATE_LIMIT';
  end if;

  -- Honor existing receipts before checking the stricter schema for new writes.
  if luna_private_cloud.is_valid_backup_document(p_document) is distinct from true then
    raise exception using errcode='22023', message='CLOUD_INVALID_DOCUMENT';
  end if;

  next_revision := current_revision+1;
  insert into luna_private_cloud.snapshots(user_id,revision,mutation_id,expected_revision,document,updated_at)
    values(actor,next_revision,p_mutation_id,p_expected_revision,p_document,write_time);
  insert into luna_private_cloud.mutations(user_id,mutation_id,revision,expected_revision,document_digest,updated_at)
    values(actor,p_mutation_id,next_revision,p_expected_revision,encode(extensions.digest(p_document::text,'sha256'),'hex'),write_time);
  update luna_private_cloud.accounts set revision=next_revision where user_id=actor;
  perform luna_private_cloud.prune(actor);
  return jsonb_build_object('revision',next_revision,'updatedAt',write_time,'document',p_document);
end;
$$;
