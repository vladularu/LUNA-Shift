begin;

-- Stored SQLite row shapes from readLocalBackupSnapshotInTransaction. Version-specific
-- omissions and compatibility defaults are checked in is_valid_backup_row below.
create function luna_private_cloud.backup_collection_schema()
returns table (collection text, key_fields text[], text_fields text[], integer_fields text[], nullable_fields text[])
language sql immutable set search_path='' as $$
  select v.collection, string_to_array(v.keys,' '), string_to_array(v.text_columns,' '),
    string_to_array(v.integer_columns,' '), string_to_array(v.nullable_columns,' ')
  from (values
    ('profile', 'id',
      'id federal_state time_zone pay_group tariff_sector holiday_region tariff_region industry display_name employer_name created_at updated_at',
      'weekly_minutes pay_level full_time_weekly_minutes regular_rotating_night_work sunday_holiday_work_eligible all_employment_work_recorded manual_monthly_gross_cents', 'pay_group pay_level tariff_sector full_time_weekly_minutes regular_rotating_night_work sunday_holiday_work_eligible all_employment_work_recorded industry manual_monthly_gross_cents display_name employer_name'),
    ('workingTimeTargetSettings', 'id',
      'id settings_json created_at updated_at',
      'revision', ''),
    ('netPayProfiles', 'month',
      'month settings_json created_at updated_at',
      'revision', ''),
    ('remunerationProfiles', 'id',
      'id effective_from data_json created_at updated_at',
      'revision', 'effective_from'),
    ('allowanceDecisions', 'month',
      'month decisions_json updated_at',
      'revision', ''),
    ('overtimeAllocations', 'shift_id',
      'shift_id time_zone allocations_json confirmed_at updated_at',
      'shift_revision revision', ''),
    ('paidAbsences', 'shift_id',
      'shift_id shift_date shift_updated_at time_zone confirmed_at updated_at',
      'shift_revision paid_minutes revision', 'paid_minutes'),
    ('trainingProfiles', 'effective_from',
      'effective_from data_json updated_at',
      'revision', ''),
    ('shiftTrainingDetails', 'shift_id',
      'shift_id shift_date shift_updated_at time_zone data_json updated_at',
      'shift_revision revision', ''),
    ('actualAnnualPayments', 'entitlement_year payment_id',
      'payment_id payment_json updated_at',
      'entitlement_year revoked', ''),
    ('tariffAnnualClaims', 'entitlement_year claim_id',
      'claim_id claim_json actual_payment_json updated_at',
      'entitlement_year revoked revision', 'actual_payment_json'),
    ('tvlShiftWork', 'shift_id profile_effective_from',
      'shift_id profile_effective_from confirmation_json',
      '', ''),
    ('caritasWorkDays', 'shift_id date',
      'shift_id date confirmation_json',
      '', ''),
    ('caritasMonthFacts', 'month',
      'month facts_json',
      '', ''),
    ('caritasOvertime', 'shift_id',
      'shift_id confirmation_json',
      '', ''),
    ('tvoedAnnexAMonthConfirmations', 'month',
      'month confirmation_json',
      '', ''),
    ('tvoedSueMonthConfirmations', 'month',
      'month confirmation_json',
      '', ''),
    ('tvoedSueAllowanceConfirmations', 'month',
      'month confirmation_json',
      '', ''),
    ('tvoedAnnexAPremiumFacts', 'month',
      'month facts_json',
      '', ''),
    ('drkEmployeeMonthConfirmations', 'month',
      'month confirmation_json',
      '', ''),
    ('drkTrainingMonthConfirmations', 'month',
      'month confirmation_json',
      '', ''),
    ('templates', 'id',
      'id name type start_time end_time color symbol notification_json location_json special_duty_json created_at updated_at deleted_at',
      'break_minutes sort_order all_day revision', 'start_time end_time notification_json location_json special_duty_json deleted_at'),
    ('shifts', 'id',
      'id date template_id title type start_time end_time color symbol note notification_json location_json holiday_premium_mode special_duty_json absence_pay_json created_at updated_at deleted_at',
      'all_day break_minutes alarm_enabled overtime_minutes tariff_overtime_confirmed revision', 'template_id start_time end_time note notification_json location_json special_duty_json absence_pay_json deleted_at'),
    ('appointments', 'id',
      'id date title start_time end_time color note recurrence_frequency notification_json location_json created_at updated_at deleted_at',
      'all_day recurrence_interval alarm_enabled revision', 'start_time end_time note recurrence_frequency recurrence_interval notification_json location_json deleted_at'),
    ('monthlyTariffDecisions', 'month',
      'month allowance_status confirmed_at updated_at',
      'revision', ''),
    ('preferences', 'key',
      'key value updated_at',
      '', '')
  ) as v(collection,keys,text_columns,integer_columns,nullable_columns);
$$;

create function luna_private_cloud.is_valid_backup_special_duty(p_backup_version integer, p_duty jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare keys text[]:=array['version','kind','timeZone','endDay','parts','callouts','calloutsComplete','standbyLevel','settlement'];
begin
  if jsonb_typeof(p_duty) is distinct from 'object' or not coalesce(
    p_duty->'version'='1'::jsonb or
    (p_backup_version>=23 and p_duty->'version'='2'::jsonb) or
    (p_backup_version>=24 and p_duty->'version'='3'::jsonb),false
  ) then return false; end if;
  if p_duty->'version' in ('2'::jsonb,'3'::jsonb) then keys:=keys||array['standbyAgreement']; end if;
  if p_duty->'version'='3'::jsonb then keys:=keys||array['breakStart']; end if;
  if not p_duty ?& keys or p_duty-keys<>'{}'::jsonb
    or p_duty->'kind' not in ('"SPLIT"'::jsonb,'"ON_CALL"'::jsonb,'"STANDBY"'::jsonb)
    or jsonb_typeof(p_duty->'timeZone')<>'string'
    or jsonb_typeof(p_duty->'endDay')<>'number'
    or jsonb_typeof(p_duty->'parts')<>'array'
    or jsonb_typeof(p_duty->'callouts')<>'array'
    or jsonb_typeof(p_duty->'calloutsComplete')<>'boolean'
    or jsonb_typeof(p_duty->'standbyLevel')<>'string'
    or jsonb_typeof(p_duty->'settlement')<>'string' then return false; end if;
  return jsonb_array_length(p_duty->'parts')<=8 and jsonb_array_length(p_duty->'callouts')<=64;
end;
$$;

create function luna_private_cloud.is_valid_backup_row(
  p_collection text, p_version integer, p_row jsonb, p_text_fields text[],
  p_integer_fields text[], p_nullable_fields text[]
) returns boolean
language plpgsql immutable set search_path='' as $$
declare field record; amount numeric; embedded jsonb;
begin
  if jsonb_typeof(p_row) is distinct from 'object' then return false; end if;

  -- Old profile identity fields and the appointment alarm can be absent, even in a merged backup.
  if p_collection='profile' then
    p_row:='{"display_name":null,"employer_name":null}'::jsonb||p_row;
  elsif p_collection='workingTimeTargetSettings' then
    if p_row->'id' is distinct from '"singleton"'::jsonb then return false; end if;
  elsif p_collection='appointments' then
    p_row:='{"alarm_enabled":0}'::jsonb||p_row;
    if (p_version<26 or p_row->'all_day'='1'::jsonb) and p_row->'alarm_enabled'<>'0'::jsonb then
      return false;
    end if;
  end if;
  if p_collection in ('templates','shifts') and p_version<22 then
    p_row:='{"special_duty_json":null}'::jsonb||p_row;
    if p_row->'special_duty_json'<>'null'::jsonb then return false; end if;
  end if;
  if p_collection='shifts' and p_version<25 then
    p_row:='{"absence_pay_json":null}'::jsonb||p_row;
    if p_row->'absence_pay_json'<>'null'::jsonb then return false; end if;
  end if;

  if not p_row ?& (p_text_fields||p_integer_fields) then return false; end if;
  for field in select key,value from jsonb_each(p_row) loop
    if field.value='null'::jsonb then
      if not field.key=any(p_nullable_fields) then return false; end if;
    elsif field.key=any(p_text_fields) then
      if jsonb_typeof(field.value)<>'string' then return false; end if;
      if right(field.key,5)='_json' then
        begin
          embedded:=(field.value#>>'{}')::jsonb;
        exception when data_exception then
          return false;
        end;
        if (field.key='settings_json' and jsonb_typeof(embedded)<>'object')
          or (field.key='decisions_json' and jsonb_typeof(embedded)<>'array')
          or (field.key='allocations_json' and jsonb_typeof(embedded) not in ('array','null')) then
          return false;
        end if;
        if field.key='special_duty_json' and embedded<>'null'::jsonb
          and not luna_private_cloud.is_valid_backup_special_duty(p_version,embedded) then return false; end if;
      end if;
    elsif field.key=any(p_integer_fields) then
      if jsonb_typeof(field.value)<>'number' then return false; end if;
      amount:=field.value::numeric;
      if amount<>trunc(amount) or abs(amount)>9007199254740991 then return false; end if;
      if field.key='revision' and amount<1 then return false; end if;
      if field.key in (
        'all_day','alarm_enabled','all_employment_work_recorded','regular_rotating_night_work',
        'sunday_holiday_work_eligible','tariff_overtime_confirmed','revoked'
      ) and amount not in (0,1) then return false; end if;
    else
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create function luna_private_cloud.is_valid_backup_document(p_document jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare
  data jsonb:=p_document->'data';
  presentation jsonb:=p_document->'presentation';
  profile jsonb:=data->'profile';
  backup_version integer;
  schema_version numeric;
  fields record;
  rows jsonb;
  image record;
  opacity numeric;
  template_ids text[];
  preference_keys constant text[]:=array[
    'check_workplace_rules_v1', 'analysis_view_v1', 'salary_payment_v1', 'salary_nursing_training',
    'salary_vka_e', 'salary_tvl_kr', 'salary_tvuk_nursing', 'simpleSalary.tvhKr',
    'salary_tval_pflege', 'appearance_theme', 'appearance_mode', 'check_show_planning_hints',
    'check_youth_protection', 'tvoed_workplace_coverage', 'tvoed_assignment', 'calendar_view_mode',
    'calendar_show_shifts', 'calendar_show_appointments', 'calendar_show_holidays', 'calendar_holiday_color',
    'calendar_pastel_colors', 'calendar_label_mode', 'calendar_show_shift_times', 'calendar_show_shift_duration'
  ];
begin
  if jsonb_typeof(p_document) is distinct from 'object'
    or not p_document ?& array['format','version','backupVersion','databaseSchemaVersion','data','presentation']
    or p_document-array['format','version','backupVersion','databaseSchemaVersion','data','presentation']<>'{}'::jsonb
    or p_document->'format' is distinct from '"lunashift-private-cloud"'::jsonb
    or p_document->'version' is distinct from '1'::jsonb
    or jsonb_typeof(data) is distinct from 'object'
    or jsonb_typeof(presentation) is distinct from 'object'
    or jsonb_typeof(p_document->'backupVersion') is distinct from 'number'
    or jsonb_typeof(p_document->'databaseSchemaVersion') is distinct from 'number' then
    return false;
  end if;
  if (p_document->'backupVersion')::numeric not in (20,21,22,23,24,25,26) then return false; end if;
  backup_version:=(p_document->'backupVersion')::numeric::integer;
  schema_version:=(p_document->'databaseSchemaVersion')::numeric;
  if schema_version<>trunc(schema_version) or schema_version>37
    or schema_version<(case
      when backup_version=20 then 32
      when backup_version=21 then 34
      when backup_version<=24 then 35
      when backup_version=25 then 36
      else 37
    end) then return false; end if;

  if not presentation ?& array['calendarImage','calendarImageStrength']
    or presentation-array['calendarImage','calendarImageStrength','calendarImageOpacity','accountPhoto']<>'{}'::jsonb
    or presentation->'calendarImageStrength' not in ('"subtle"'::jsonb,'"medium"'::jsonb,'"strong"'::jsonb) then
    return false;
  end if;
  if presentation ? 'calendarImageOpacity' then
    if jsonb_typeof(presentation->'calendarImageOpacity')<>'number' then return false; end if;
    opacity:=(presentation->'calendarImageOpacity')::numeric;
    if opacity<>trunc(opacity) or opacity not between 0 and 100 then return false; end if;
  end if;
  for image in
    select key,value from jsonb_each(presentation)
    where key in ('calendarImage','accountPhoto') and value<>'null'::jsonb
  loop
    if jsonb_typeof(image.value)<>'string'
      or length(image.value#>>'{}')>(case when image.key='accountPhoto' then 524288 else 8388608 end)
      or length(image.value#>>'{}')%4<>0
      or image.value#>>'{}' !~ '^/9j/[A-Za-z0-9+/]*={0,2}$' then return false; end if;
  end loop;

  -- Only v20 predates workingTimeTargetSettings. The document byte cap in the RPC
  -- bounds collection size alongside the cardinality and unique-key checks below.
  if (select count(*) from jsonb_object_keys(data))<>(case when backup_version=20 then 25 else 26 end) then
    return false;
  end if;
  for fields in
    select * from luna_private_cloud.backup_collection_schema()
    where backup_version>=21 or collection<>'workingTimeTargetSettings'
  loop
    rows:=data->fields.collection;
    if fields.collection='profile' then
      if rows is distinct from 'null'::jsonb and (
        rows->'id' is distinct from '"singleton"'::jsonb or
        not luna_private_cloud.is_valid_backup_row(
          fields.collection,backup_version,rows,fields.text_fields,fields.integer_fields,fields.nullable_fields
        )
      ) then return false; end if;
      continue;
    end if;
    if jsonb_typeof(rows) is distinct from 'array' then return false; end if;
    if fields.collection='workingTimeTargetSettings' and jsonb_array_length(rows)>1 then return false; end if;
    if profile='null'::jsonb
      and fields.collection not in ('templates','shifts','appointments','monthlyTariffDecisions','preferences')
      and jsonb_array_length(rows)>0 then return false; end if;

    if exists (
      select 1 from jsonb_array_elements(rows) as r(value)
      where not luna_private_cloud.is_valid_backup_row(
        fields.collection,backup_version,r.value,fields.text_fields,fields.integer_fields,fields.nullable_fields
      )
    ) then return false; end if;
    if exists (
      select 1 from jsonb_array_elements(rows) as r(value)
      group by array(select r.value->k.name from unnest(fields.key_fields) as k(name))
      having count(*)>1
    ) then return false; end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(data->'preferences') as p(value)
    where not (p.value->>'key')=any(preference_keys)
  ) then return false; end if;
  template_ids:=array(select t.value->>'id' from jsonb_array_elements(data->'templates') as t(value));
  if not array[
    'default-early','default-late','default-night','default-day','default-vacation','default-sick','default-free'
  ]<@template_ids or exists (
    select 1 from jsonb_array_elements(data->'shifts') as s(value)
    where s.value->>'template_id' is not null and not (s.value->>'template_id')=any(template_ids)
  ) then return false; end if;
  return true;
end;
$$;

revoke all on function luna_private_cloud.backup_collection_schema(),
  luna_private_cloud.is_valid_backup_special_duty(integer,jsonb),
  luna_private_cloud.is_valid_backup_row(text,integer,jsonb,text[],text[],text[]),
  luna_private_cloud.is_valid_backup_document(jsonb) from public, anon, authenticated, service_role;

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
    raise exception using errcode='40001', message='CLOUD_REVISION_CONFLICT';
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

commit;
