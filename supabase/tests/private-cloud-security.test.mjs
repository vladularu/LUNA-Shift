import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, beforeEach, after, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const INSTANT = "2026-10-23T12:00:00Z";
let db;
const templates = [
  ["early", "Früh", "06:00", "14:12", "#4FCB68", "rise"],
  ["late", "Spät", "13:48", "22:00", "#E8589A", "sunset"],
  ["night", "Nacht", "21:48", "06:00", "#7785E8", "moon"],
  ["day", "Tag", "08:00", "16:12", "#F6C860", "sun"],
  ["vacation", "Urlaub", null, null, "#858A8E", "palm"],
  ["sick", "Krank", null, null, "#858A8E", "medical"],
  ["free", "Frei", null, null, "#858A8E", "home"],
].map(([kind, name, startTime, endTime, color, symbol], index) => ({
  id: `default-${kind}`,
  name,
  type: kind.toUpperCase(),
  start_time: startTime,
  end_time: endTime,
  break_minutes: startTime === null ? 0 : 30,
  color,
  symbol,
  sort_order: (index + 1) * 10,
  all_day: startTime === null ? 1 : 0,
  notification_json: null,
  location_json: null,
  special_duty_json: null,
  revision: 1,
  created_at: INSTANT,
  updated_at: INSTANT,
  deleted_at: null,
}));
const document = {
  format: "lunashift-private-cloud",
  version: 1,
  backupVersion: 26,
  databaseSchemaVersion: 37,
  data: {
    profile: null,
    workingTimeTargetSettings: [],
    netPayProfiles: [],
    remunerationProfiles: [],
    allowanceDecisions: [],
    overtimeAllocations: [],
    paidAbsences: [],
    trainingProfiles: [],
    shiftTrainingDetails: [],
    actualAnnualPayments: [],
    tariffAnnualClaims: [],
    tvlShiftWork: [],
    caritasWorkDays: [],
    caritasMonthFacts: [],
    caritasOvertime: [],
    tvoedAnnexAMonthConfirmations: [],
    tvoedSueMonthConfirmations: [],
    tvoedSueAllowanceConfirmations: [],
    tvoedAnnexAPremiumFacts: [],
    drkEmployeeMonthConfirmations: [],
    drkTrainingMonthConfirmations: [],
    templates,
    shifts: [],
    appointments: [],
    monthlyTariffDecisions: [],
    preferences: [],
  },
  presentation: { calendarImage: null, calendarImageStrength: "medium" },
};
const write = (revision = 0, id = crypto.randomUUID(), value = document) => [
  revision,
  id,
  JSON.stringify(value),
];
async function rpc(name, args = [], actor = OWNER, expectedActor = actor, session = SESSION) {
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
  await db.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify({ sub: actor, session_id: session }),
  ]);
  try {
    const values = [expectedActor, ...args];
    const result = await db.query(
      `select public.${name}(${values.map((_, i) => `$${i + 1}`).join(",")}) as value`,
      values,
    );
    return result.rows[0].value;
  } finally {
    await db.exec("reset role");
  }
}
before(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create schema extensions;
    create table auth.users(id uuid primary key,banned_until timestamptz,deleted_at timestamptz,email_confirmed_at timestamptz default now());
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade,not_after timestamptz);
    create table auth.identities(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,provider text);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to anon,authenticated;
    grant execute on function auth.jwt(),auth.uid() to anon,authenticated;
  `);
  await db.exec(await readFile("supabase/migrations/202610120001_calendar_sharing.sql", "utf8"));
  await db.exec(await readFile("supabase/migrations/20261017211850_private_cloud.sql", "utf8"));
  await db.exec(
    await readFile("supabase/migrations/20261130224558_private_cloud_write_limits.sql", "utf8"),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261201011535_private_cloud_document_validation.sql",
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261210225634_private_cloud_entry_alarm_clock.sql",
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261216070557_private_cloud_revision_conflict_http_409.sql",
      "utf8",
    ),
  );
});
beforeEach(async () => {
  await db.exec("truncate auth.users cascade");
  await db.query("insert into auth.users(id) values($1),($2)", [OWNER, OTHER]);
  await db.query("insert into auth.sessions(id,user_id) values($1,$2)", [SESSION, OWNER]);
});
after(async () => {
  if (db) await db.close();
});

test("personal snapshots are private and versioned", async () => {
  assert.equal(await rpc("private_cloud_read"), null);
  assert.equal((await rpc("private_cloud_write", write())).revision, 1);
  assert.deepEqual((await rpc("private_cloud_read")).document, document);
  assert.equal((await rpc("private_cloud_head")).revision, 1);
  assert.equal((await rpc("private_cloud_head")).document, undefined);
  assert.equal((await rpc("private_cloud_history")).length, 1);
  await assert.rejects(rpc("private_cloud_read", [], OWNER, OTHER), /CLOUD_ACCOUNT_CHANGED/);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from luna_private_cloud.snapshots"), /permission denied/);
  await db.exec("reset role");
});
test("backup v21 target settings roundtrip in the unchanged v1 document envelope", async () => {
  const value = {
    ...document,
    backupVersion: 21,
    databaseSchemaVersion: 34,
    data: {
      ...document.data,
      profile: {
        id: "singleton",
        federal_state: "NW",
        weekly_minutes: 2340,
        time_zone: "Europe/Berlin",
        pay_group: null,
        pay_level: null,
        tariff_sector: null,
        full_time_weekly_minutes: null,
        holiday_region: "NW",
        tariff_region: "west",
        regular_rotating_night_work: null,
        sunday_holiday_work_eligible: null,
        all_employment_work_recorded: null,
        industry: null,
        manual_monthly_gross_cents: null,
        created_at: INSTANT,
        updated_at: INSTANT,
      },
      workingTimeTargetSettings: [
        {
          id: "singleton",
          settings_json: JSON.stringify({
            version: 1,
            context: { periods: [], days: [] },
            planBindings: [],
          }),
          revision: 1,
          created_at: "2026-10-23T12:00:00Z",
          updated_at: "2026-10-23T12:00:00Z",
        },
      ],
    },
  };
  assert.equal(
    (await rpc("private_cloud_write", write(0, crypto.randomUUID(), value))).revision,
    1,
  );
  assert.deepEqual((await rpc("private_cloud_read")).document, value);
});

test("version-specific validation preserves both legacy and current backups", async () => {
  for (const [backupVersion, databaseSchemaVersion] of [
    [20, 32],
    [21, 34],
    [22, 35],
    [23, 35],
    [24, 35],
    [25, 36],
    [26, 37],
  ]) {
    const revision = backupVersion - 20;
    const value = structuredClone(document);
    value.backupVersion = backupVersion;
    value.databaseSchemaVersion = databaseSchemaVersion;
    if (backupVersion === 20) delete value.data.workingTimeTargetSettings;
    if (backupVersion < 22) {
      for (const template of value.data.templates) delete template.special_duty_json;
    }
    const args = write(revision, crypto.randomUUID(), value);
    const receipt = await rpc("private_cloud_write", args);
    assert.equal(receipt.revision, revision + 1);
    assert.deepEqual(receipt.document, value);
    assert.deepEqual(await rpc("private_cloud_write", args), receipt);
  }
});

test("invalid schema writes leave no revision or receipt and can be corrected with the same mutation ID", async () => {
  const invalidCases = [
    (value) => {
      value.backupVersion = 27;
    },
    (value) => {
      value.backupVersion = "26";
    },
    (value) => {
      value.databaseSchemaVersion = 36;
    },
    (value) => {
      value.databaseSchemaVersion = 39;
    },
    (value) => {
      value.backupVersion = 20;
      value.databaseSchemaVersion = 32;
    },
    (value) => {
      delete value.data.workingTimeTargetSettings;
    },
    (value) => {
      value.data.extraTable = [];
    },
    (value) => {
      value.data.preferences = {};
    },
    (value) => {
      value.data.templates.push(null);
    },
    (value) => {
      value.data.templates[0].revision = "1";
    },
    (value) => {
      value.data.templates[0].all_day = 2;
    },
    (value) => {
      value.data.templates[0].break_minutes = 2.5;
    },
    (value) => {
      value.data.templates[0].location_json = "incomplete JSON";
    },
    (value) => {
      value.data.templates[0].special_duty_json = JSON.stringify({ version: 3 });
    },
    (value) => {
      value.data.templates.push(value.data.templates[0]);
    },
    (value) => {
      value.data.templates.pop();
    },
    (value) => {
      value.data.profile = [];
    },
    (value) => {
      value.data.preferences = [{ key: "device_secret", value: "unused", updated_at: INSTANT }];
    },
    (value) => {
      value.presentation.calendarImageOpacity = 101;
    },
  ];
  const mutation = crypto.randomUUID();
  const invalid = structuredClone(document);
  invalidCases[0](invalid);
  await assert.rejects(rpc("private_cloud_write", write(0, mutation, invalid)), {
    code: "22023",
    message: "CLOUD_INVALID_DOCUMENT",
  });
  assert.equal(await rpc("private_cloud_head"), null);
  let state = await db.query(`select
    (select count(*)::int from luna_private_cloud.accounts) as accounts,
    (select count(*)::int from luna_private_cloud.snapshots) as snapshots,
    (select count(*)::int from luna_private_cloud.mutations) as receipts`);
  assert.deepEqual(state.rows[0], { accounts: 0, snapshots: 0, receipts: 0 });

  const first = await rpc("private_cloud_write", write(0, mutation));
  const nextId = crypto.randomUUID();
  for (const change of invalidCases) {
    const invalid = structuredClone(document);
    change(invalid);
    await assert.rejects(rpc("private_cloud_write", write(1, nextId, invalid)), {
      code: "22023",
      message: "CLOUD_INVALID_DOCUMENT",
    });
  }
  assert.deepEqual(await rpc("private_cloud_read"), first);
  assert.equal((await rpc("private_cloud_history")).length, 1);
  state = await db.query("select count(*)::int as count from luna_private_cloud.mutations");
  assert.equal(state.rows[0].count, 1);
  const retried = write(1, nextId);
  const second = await rpc("private_cloud_write", retried);
  assert.equal(second.revision, 2);
  assert.deepEqual(await rpc("private_cloud_write", retried), second);
});

test("a receipt for a pre-validation write remains replayable without storing its document again", async () => {
  const historical = {
    format: "lunashift-private-cloud",
    version: 1,
    data: {},
    presentation: {},
  };
  const mutation = crypto.randomUUID();
  const payload = JSON.stringify(historical);
  await db.query("insert into luna_private_cloud.accounts(user_id,revision) values($1,1)", [OWNER]);
  await db.query(
    `insert into luna_private_cloud.snapshots(user_id,revision,mutation_id,expected_revision,document)
    values($1,1,$2,0,$3::jsonb)`,
    [OWNER, mutation, payload],
  );
  await db.query(
    `insert into luna_private_cloud.mutations(user_id,mutation_id,revision,expected_revision,document_digest,updated_at)
    values($1,$2,1,0,encode(extensions.digest(($3::jsonb)::text,'sha256'),'hex'),clock_timestamp())`,
    [OWNER, mutation, payload],
  );

  const receipt = await rpc("private_cloud_write", write(0, mutation, historical));
  assert.equal(receipt.revision, 1);
  assert.deepEqual(receipt.document, historical);
  await assert.rejects(
    rpc("private_cloud_write", write(1, crypto.randomUUID(), historical)),
    /CLOUD_INVALID_DOCUMENT/,
  );
  assert.equal((await rpc("private_cloud_head")).revision, 1);
  assert.equal((await rpc("private_cloud_history")).length, 1);
});

test("retries are idempotent even after another revision", async () => {
  const first = write();
  const receipt = await rpc("private_cloud_write", first);
  await rpc("private_cloud_write", write(1));
  assert.deepEqual(await rpc("private_cloud_write", first), receipt);
  assert.equal((await rpc("private_cloud_history")).length, 2);
  await assert.rejects(
    rpc("private_cloud_write", write(0, first[1], { ...document, data: {} })),
    /CLOUD_MUTATION_REUSED/,
  );
});
test("stale writers receive HTTP 409 without a PostgREST serialization retry", async () => {
  const current = { ...document, backupVersion: 27, databaseSchemaVersion: 38 };
  const saved = await rpc("private_cloud_write", write(0, crypto.randomUUID(), current));
  await assert.rejects(rpc("private_cloud_write", write()), {
    code: "PT409",
    message: "CLOUD_REVISION_CONFLICT",
  });
  assert.deepEqual(await rpc("private_cloud_read"), saved);
  assert.equal((await rpc("private_cloud_history")).length, 1);
  assert.equal((await rpc("private_cloud_write", write(saved.revision))).revision, 2);
});
test("another authenticated account has an independent empty cloud", async () => {
  await rpc("private_cloud_write", write());
  const otherSession = crypto.randomUUID();
  await db.query("insert into auth.sessions(id,user_id) values($1,$2)", [otherSession, OTHER]);
  assert.equal(await rpc("private_cloud_read", [], OTHER, OTHER, otherSession), null);
  assert.deepEqual(await rpc("private_cloud_history", [], OTHER, OTHER, otherSession), []);
});
test("deleted and revoked sessions cannot use old JWT claims", async () => {
  await rpc("private_cloud_write", write());
  await db.query("delete from auth.sessions where id=$1", [SESSION]);
  await assert.rejects(rpc("private_cloud_read"), /SHARE_UNAUTHENTICATED/);
});
test("an unconfirmed email identity cannot access personal cloud data", async () => {
  await db.query("insert into auth.identities(user_id,provider) values($1,'email')", [OWNER]);
  await db.query("update auth.users set email_confirmed_at=null where id=$1", [OWNER]);
  await assert.rejects(rpc("private_cloud_read"), /CLOUD_EMAIL_UNCONFIRMED/);
  await assert.rejects(rpc("private_cloud_write", write()), /CLOUD_EMAIL_UNCONFIRMED/);
});
test("account deletion cascades through all private copies", async () => {
  await rpc("private_cloud_write", write());
  await db.query("delete from auth.users where id=$1", [OWNER]);
  assert.equal(
    (await db.query("select count(*)::int as n from luna_private_cloud.snapshots")).rows[0].n,
    0,
  );
});
test("anonymous access and malformed payloads are denied", async () => {
  await db.exec("set role anon");
  await assert.rejects(
    db.query("select public.private_cloud_read($1)", [OWNER]),
    /permission denied/,
  );
  await db.exec("reset role");
  await assert.rejects(rpc("private_cloud_write", write(-1)), /CLOUD_INVALID_DOCUMENT/);
  await assert.rejects(
    rpc("private_cloud_write", write(0, crypto.randomUUID(), { ...document, version: 2 })),
    /CLOUD_INVALID_DOCUMENT/,
  );
});

test("retention keeps the current state and at most one older copy per Berlin day for 30 calendar days", async () => {
  await db.query("insert into luna_private_cloud.accounts(user_id,revision) values($1,100)", [
    OWNER,
  ]);
  await db.query(
    `insert into luna_private_cloud.snapshots(user_id,revision,mutation_id,expected_revision,document,updated_at)
    select $1,day*2+copy+1,gen_random_uuid(),0,$2::jsonb,
      (((now() at time zone 'Europe/Berlin')::date-day)::timestamp at time zone 'Europe/Berlin')+copy*interval '1 hour'
    from generate_series(0,35) day cross join generate_series(0,1) copy`,
    [OWNER, JSON.stringify(document)],
  );
  await db.query(
    "insert into luna_private_cloud.snapshots(user_id,revision,mutation_id,expected_revision,document,updated_at) values($1,100,gen_random_uuid(),0,$2::jsonb,now()-interval '90 days')",
    [OWNER, JSON.stringify(document)],
  );
  await db.exec("select public.private_cloud_retention()");
  const kept = await db.query(
    "select revision from luna_private_cloud.snapshots where user_id=$1",
    [OWNER],
  );
  assert.equal(kept.rows.length, 31);
  assert.ok(kept.rows.some((row) => row.revision === 100));
  const duplicates = await db.query(
    "select count(*)::int as n from (select (updated_at at time zone 'Europe/Berlin')::date from luna_private_cloud.snapshots where revision<>100 group by 1 having count(*)>1) d",
  );
  assert.equal(duplicates.rows[0].n, 0);
});

test("pruning old daily copies does not break retries of an earlier acknowledged mutation", async () => {
  const first = write();
  const receipt = await rpc("private_cloud_write", first);
  await rpc("private_cloud_write", write(1));
  await rpc("private_cloud_write", write(2));
  assert.equal(
    (await db.query("select count(*)::int as n from luna_private_cloud.snapshots where revision=1"))
      .rows[0].n,
    0,
  );
  assert.deepEqual(await rpc("private_cloud_write", first), receipt);
  assert.equal((await rpc("private_cloud_read")).revision, 3);
});

test("the rolling account quota counts new writes and preserves acknowledged retries", async () => {
  const first = write();
  const receipt = await rpc("private_cloud_write", first);
  for (let revision = 1; revision < 120; revision++) {
    assert.equal((await rpc("private_cloud_write", write(revision))).revision, revision + 1);
  }

  const pending = write(120);
  await assert.rejects(rpc("private_cloud_write", pending), {
    code: "PT429",
    message: "CLOUD_RATE_LIMIT",
  });
  assert.deepEqual(await rpc("private_cloud_write", first), receipt);
  await assert.rejects(
    rpc("private_cloud_write", write(0, first[1], { ...document, data: {} })),
    /CLOUD_MUTATION_REUSED/,
  );
  assert.equal((await rpc("private_cloud_head")).revision, 120);
  assert.equal(
    (await db.query("select count(*)::int as n from luna_private_cloud.mutations")).rows[0].n,
    120,
  );

  const otherSession = crypto.randomUUID();
  await db.query("insert into auth.sessions(id,user_id) values($1,$2)", [otherSession, OTHER]);
  assert.equal((await rpc("private_cloud_write", write(), OTHER, OTHER, otherSession)).revision, 1);

  await db.query(
    "update luna_private_cloud.mutations set updated_at=now()-interval '61 minutes' where user_id=$1 and mutation_id=$2",
    [OWNER, first[1]],
  );
  const resumed = await rpc("private_cloud_write", pending);
  assert.equal(resumed.revision, 121);
  assert.deepEqual(await rpc("private_cloud_read"), resumed);
  assert.deepEqual(await rpc("private_cloud_write", pending), resumed);
});

test("expired receipts reject stale retries and are pruned on writes and scheduled retention", async () => {
  const first = write();
  const ownerReceipt = await rpc("private_cloud_write", first);
  const otherSession = crypto.randomUUID();
  await db.query("insert into auth.sessions(id,user_id) values($1,$2)", [otherSession, OTHER]);
  const otherReceipt = await rpc("private_cloud_write", write(), OTHER, OTHER, otherSession);
  await db.exec("update luna_private_cloud.mutations set updated_at=now()-interval '721 hours'");

  await assert.rejects(rpc("private_cloud_write", first), /CLOUD_REVISION_CONFLICT/);
  await assert.rejects(rpc("private_cloud_write", write(1, first[1])), /CLOUD_MUTATION_REUSED/);
  assert.deepEqual(await rpc("private_cloud_read"), ownerReceipt);

  const next = await rpc("private_cloud_write", write(1));
  assert.deepEqual(await rpc("private_cloud_read"), next);
  assert.deepEqual(
    (await db.query("select user_id from luna_private_cloud.mutations order by user_id")).rows,
    [{ user_id: OWNER }, { user_id: OTHER }],
  );

  await db.exec("set role authenticated");
  await assert.rejects(db.exec("select public.private_cloud_retention()"), /permission denied/);
  await db.exec("reset role");
  await db.exec("set role service_role; select public.private_cloud_retention(); reset role");
  assert.deepEqual((await db.query("select user_id from luna_private_cloud.mutations")).rows, [
    { user_id: OWNER },
  ]);
  assert.deepEqual(await rpc("private_cloud_read", [], OTHER, OTHER, otherSession), otherReceipt);
  await assert.rejects(rpc("private_cloud_write", first), /CLOUD_REVISION_CONFLICT/);
  assert.equal((await rpc("private_cloud_head")).revision, 2);
});
