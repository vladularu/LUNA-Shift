import { describe, expect, it, vi } from "vitest";
import {
  createCloudSharingClient,
  SharingCloudError,
  type SharingCloudTransport,
} from "./cloud-sharing-client";
import type { LocalSharingBinding, SharingPublication } from "../../domain/calendar-sharing";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER = "11111111-1111-4111-8111-111111111111";
const DEVICE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const MUTATION = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const NOW = "2026-10-12T12:00:00+00:00";
const SECRET = "a".repeat(64);
const calendar = {
  id: ID,
  ownerId: USER,
  name: "Mein Dienstplan",
  color: "#D19A22",
  visibility: "DETAILS",
  revision: 1,
  isOwner: true,
  publishedAt: NOW,
  deviceId: DEVICE,
};
const entry = {
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  startsAt: "2026-10-02T21:00:00+02:00",
  endsAt: "2026-10-03T07:30:00+02:00",
  timeZone: "Europe/Berlin",
  allDay: false,
  title: "Nacht",
  color: "#D19A22",
  symbol: "moon",
};
const binding: LocalSharingBinding = {
  accountId: USER,
  calendarId: ID,
  deviceId: DEVICE,
  deviceSecret: SECRET,
  name: "Mein Dienstplan",
  color: "#D19A22",
  visibility: "DETAILS",
  selectedAppointmentIds: [],
  generation: 1,
  acknowledgedGeneration: 0,
  serverRevision: 0,
  enabled: true,
};
const publication: SharingPublication = {
  accountId: USER,
  calendarId: ID,
  mutationId: MUTATION,
  generation: 1,
  expectedRevision: 0,
  entries: [entry],
};
function fixture(data: unknown = calendar, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  const invoke = vi.fn().mockResolvedValue({ data, error });
  const transport = { rpc, functions: { invoke } } as SharingCloudTransport;
  return { rpc, invoke, api: createCloudSharingClient(transport) };
}
it("negotiates photos separately and leaves older servers on the existing contract", async () => {
  const f = fixture(null, { code: "PGRST202" });
  expect(await f.api.supportsProfilePhotos()).toBe(false);
  await expect(
    f.api.createInvite(ID, MUTATION, { shifts: true, appointments: false, notes: false }, true),
  ).rejects.toThrow("SHARE_INVALID_ARGUMENT");
  expect(f.rpc).toHaveBeenCalledTimes(1);
});
it("sends explicit photo consent only through v3 invitations and strictly decodes photo responses", async () => {
  const f = fixture({ profilePhotoVersion: 1 });
  expect(await f.api.supportsProfilePhotos()).toBe(true);
  const rights = { shifts: true, appointments: false, notes: false };
  f.rpc.mockResolvedValue({
    data: { inviteId: MUTATION, calendarId: ID, token: SECRET, expiresAt: NOW },
    error: null,
  });
  await f.api.createInvite(ID, MUTATION, rights, true);
  expect(f.rpc).toHaveBeenLastCalledWith("sharing_create_invite_v3", {
    p_calendar_id: ID,
    p_mutation_id: MUTATION,
    p_rights: rights,
    p_share_profile_photo: true,
  });
  f.rpc.mockResolvedValue({
    data: {
      calendarId: ID,
      photoKey: SECRET,
      image: null,
      unchanged: true,
      needsNormalization: false,
    },
    error: null,
  });
  expect((await f.api.getProfilePhoto(ID, SECRET)).unchanged).toBe(true);
  expect(f.invoke).not.toHaveBeenCalled();
  for (const response of [
    { calendarId: USER, photoKey: null, image: null, unchanged: false },
    { calendarId: ID, photoKey: SECRET, image: null, unchanged: true },
    {
      calendarId: ID,
      photoKey: SECRET,
      image: "https://example.invalid/photo.jpg",
      unchanged: false,
    },
    { calendarId: ID, photoKey: SECRET, image: "/9j/AA==", unchanged: false },
    { calendarId: ID, photoKey: null, image: null, unchanged: false, document: {} },
  ]) {
    f.rpc.mockResolvedValue({ data: { needsNormalization: false, ...response }, error: null });
    await expect(f.api.getProfilePhoto(ID, null)).rejects.toThrow("SHARE_INVALID_RESPONSE");
  }
});
it("detects the additive server contract and uses v2 fetch without widening a legacy response parser", async () => {
  const f = fixture({ contentVersion: 2 });
  expect(await f.api.supportsContentRights()).toBe(true);
  f.rpc.mockResolvedValue({
    data: {
      calendar,
      revision: 1,
      unchanged: false,
      reset: true,
      entries: [{ ...entry, kind: "SHIFT", note: "Zeile 1\nZeile 2" }],
      fetchedAt: NOW,
    },
    error: null,
  });
  const data = await f.api.fetch(ID, null);
  expect(data.entries[0].note).toBe("Zeile 1\nZeile 2");
  expect(data.calendar.contentVersion).toBe(2);
  expect(f.rpc).toHaveBeenLastCalledWith("sharing_fetch_calendar_v2", {
    p_calendar_id: ID,
    p_after_revision: null,
  });
});
it("falls back only when the v2 capability RPC is absent, preserving old strict formats", async () => {
  const f = fixture(null, { code: "PGRST202" });
  expect(await f.api.supportsContentRights()).toBe(false);
  f.rpc.mockResolvedValue({
    data: {
      calendar,
      revision: 1,
      unchanged: false,
      reset: true,
      entries: [{ ...entry, note: "Unexpected" }],
      fetchedAt: NOW,
    },
    error: null,
  });
  await expect(f.api.fetch(ID, null)).rejects.toMatchObject({ code: "SHARE_INVALID_RESPONSE" });
});
it("rejects unsafe note fields in the versioned response", async () => {
  const f = fixture({ contentVersion: 2 });
  await f.api.supportsContentRights();
  for (const note of ["x".repeat(4097), "bad\u0001", 12]) {
    f.rpc.mockResolvedValue({
      data: {
        calendar,
        revision: 1,
        unchanged: false,
        reset: true,
        entries: [{ ...entry, kind: "SHIFT", note }],
        fetchedAt: NOW,
      },
      error: null,
    });
    await expect(f.api.fetch(ID, null)).rejects.toMatchObject({ code: "SHARE_INVALID_RESPONSE" });
  }
});
const invalid = async (promise: Promise<unknown>) => {
  await expect(promise).rejects.toMatchObject({ code: "SHARE_INVALID_RESPONSE" });
};

describe("automatic shared pauses contract", () => {
  const durations = { ...entry, kind: "SHIFT", note: null, breakMinutes: 60 } as const;
  const snapshot = (entries: unknown[] = [durations]) => ({
    calendar,
    revision: 1,
    unchanged: false,
    reset: true,
    entries,
    fetchedAt: NOW,
  });
  it("publishes pauses with no extra consent and retains the original RPC for queued legacy snapshots", async () => {
    const f = fixture({ contentVersion: 2, durationVersion: 1 });
    await f.api.supportsContentRights();
    f.rpc.mockResolvedValue({
      data: { calendarId: ID, revision: 1, publishedAt: NOW },
      error: null,
    });
    await f.api.publish(binding, { ...publication, entries: [durations] });
    expect(f.rpc).toHaveBeenLastCalledWith(
      "sharing_publish_calendar_v3",
      expect.objectContaining({ p_entries: [durations] }),
    );
    await f.api.publish(binding, publication);
    expect(f.rpc).toHaveBeenLastCalledWith(
      "sharing_publish_calendar",
      expect.objectContaining({ p_entries: [entry] }),
    );
    const typed = { ...entry, kind: "SHIFT", note: null } as const;
    await f.api.publish(
      { ...binding, content: { version: 2, shifts: true, allAppointments: false, notes: false } },
      { ...publication, entries: [typed] },
    );
    expect(f.rpc).toHaveBeenLastCalledWith(
      "sharing_publish_calendar_v2",
      expect.objectContaining({ p_entries: [typed] }),
    );
  });
  it("loads pauses once even when an old cache already has the current revision, then resumes cursor fetches", async () => {
    const f = fixture({ contentVersion: 2, durationVersion: 1 });
    await f.api.supportsContentRights();
    f.rpc.mockResolvedValue({ data: snapshot(), error: null });
    const full = await f.api.fetch(ID, 1);
    expect(full.entries[0].breakMinutes).toBe(60);
    expect(full.calendar.durationVersion).toBe(1);
    expect(f.rpc).toHaveBeenLastCalledWith("sharing_fetch_calendar_v3", {
      p_calendar_id: ID,
      p_after_revision: null,
    });
    f.rpc.mockResolvedValue({
      data: { ...snapshot([]), unchanged: true, reset: false },
      error: null,
    });
    expect((await f.api.fetch(ID, 1, full.calendar.durationVersion)).unchanged).toBe(true);
    expect(f.rpc).toHaveBeenLastCalledWith("sharing_fetch_calendar_v3", {
      p_calendar_id: ID,
      p_after_revision: 1,
    });
  });
  it.each([-1, 2881, 1.5, "60", true, undefined])(
    "rejects malformed server pause %s",
    async (breakMinutes) => {
      const f = fixture({ contentVersion: 2, durationVersion: 1 });
      await f.api.supportsContentRights();
      f.rpc.mockResolvedValue({ data: snapshot([{ ...durations, breakMinutes }]), error: null });
      await invalid(f.api.fetch(ID, null));
    },
  );
  it("uses legacy capability fallback while leaving new snapshots pending until the server upgrade", async () => {
    const f = fixture({ contentVersion: 2 });
    f.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    await f.api.supportsContentRights();
    expect(f.rpc).toHaveBeenLastCalledWith("sharing_capabilities", {});
    f.rpc.mockClear();
    await expect(
      f.api.publish(binding, { ...publication, entries: [durations] }),
    ).rejects.toMatchObject({ code: "SHARE_DURATION_UNAVAILABLE" });
    expect(f.rpc).not.toHaveBeenCalled();
  });
});

describe("typed sharing RPC adapter", () => {
  it("uses exact device-secret args and validates matching owner creation", async () => {
    const f = fixture();
    await expect(
      f.api.createCalendar({
        expectedAccountId: USER,
        id: ID,
        deviceId: DEVICE,
        deviceSecret: SECRET,
        name: "Mein Dienstplan",
        color: "#D19A22",
        visibility: "DETAILS",
      }),
    ).resolves.toEqual(calendar);
    expect(f.rpc).toHaveBeenCalledWith("sharing_create_calendar", {
      p_expected_actor_id: USER,
      p_calendar_id: ID,
      p_device_id: DEVICE,
      p_device_secret: SECRET,
      p_name: "Mein Dienstplan",
      p_color: "#D19A22",
      p_visibility: "DETAILS",
    });
  });
  it("publishes only eight safe entry fields and rejects identity mismatch before transport", async () => {
    const f = fixture({ calendarId: ID, revision: 1, publishedAt: NOW });
    await f.api.publish(binding, publication);
    expect(f.rpc).toHaveBeenCalledWith("sharing_publish_calendar", {
      p_calendar_id: ID,
      p_device_id: DEVICE,
      p_device_secret: SECRET,
      p_mutation_id: MUTATION,
      p_expected_revision: 0,
      p_entries: [entry],
    });
    await expect(
      f.api.publish(binding, { ...publication, accountId: DEVICE }),
    ).rejects.toMatchObject({ code: "SHARE_INVALID_ARGUMENT" });
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it("rejects private payload fields without uploading them", async () => {
    const f = fixture();
    await expect(
      f.api.publish(binding, {
        ...publication,
        entries: [{ ...entry, note: "private" }],
      } as unknown as SharingPublication),
    ).rejects.toMatchObject({ code: "SHARE_INVALID_ARGUMENT" });
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it("validates complete snapshot, matched calendar, revision and unchanged/reset invariants", async () => {
    const good = {
      calendar,
      revision: 1,
      unchanged: false,
      reset: true,
      entries: [entry],
      fetchedAt: NOW,
    };
    await expect(fixture(good).api.fetch(ID, 0)).resolves.toEqual(good);
    for (const value of [
      { ...good, calendar: { ...calendar, id: DEVICE } },
      { ...good, revision: 2 },
      { ...good, unchanged: true },
      { ...good, entries: [{ ...entry, note: "private" }] },
      { ...good, entries: [entry, entry] },
      { ...good, fetchedAt: "not-time" },
    ])
      await invalid(fixture(value).api.fetch(ID, 0));
    await invalid(
      fixture({ ...good, unchanged: true, reset: false, entries: [] }).api.fetch(ID, 0),
    );
    await expect(
      fixture({ ...good, unchanged: true, reset: false, entries: [] }).api.fetch(ID, 1),
    ).resolves.toMatchObject({ unchanged: true });
  });
  it("rejects huge lists, invalid DTO keys, enums, IDs and unsafe revisions", async () => {
    for (const value of [
      [{ ...calendar, revision: Number.MAX_SAFE_INTEGER + 1 }],
      [{ ...calendar, visibility: "PUBLIC" }],
      [{ ...calendar, id: "local" }],
      [{ ...calendar, note: "secret" }],
      [{ ...calendar, isOwner: false, deviceId: DEVICE }],
      [{ ...calendar, isOwner: true, deviceId: undefined }],
    ])
      await invalid(fixture(value).api.listCalendars());
    await invalid(fixture(Array(1001).fill({ ...calendar, isOwner: false })).api.listCalendars());
  });
  it("accepts viewer metadata without publishing device and sanitizes known errors only", async () => {
    const { deviceId: _deviceId, ...viewer } = calendar;
    await expect(
      fixture([{ ...viewer, isOwner: false }]).api.listCalendars(),
    ).resolves.toHaveLength(1);
    await expect(
      fixture(null, { message: "SHARE_REVISION_CONFLICT", details: "private" }).api.listCalendars(),
    ).rejects.toMatchObject({
      code: "SHARE_REVISION_CONFLICT",
      message: "SHARE_REVISION_CONFLICT",
    });
    try {
      await fixture(null, {
        message: "Authorization Bearer private-token",
        code: "secret",
      }).api.listCalendars();
    } catch (error) {
      expect(error).toBeInstanceOf(SharingCloudError);
      expect(String(error)).not.toContain("private-token");
      expect(error).toMatchObject({ code: "SHARE_NETWORK_FAILED" });
    }
  });
  it("validates invites/members and keeps raw token only in explicit create/claim arguments", async () => {
    const invite = { inviteId: MUTATION, calendarId: ID, token: SECRET, expiresAt: NOW };
    await expect(fixture(invite).api.createInvite(ID, MUTATION)).resolves.toEqual(invite);
    await invalid(fixture({ ...invite, calendarId: DEVICE }).api.createInvite(ID, MUTATION));
    await invalid(fixture({ ...invite, token: "bad" }).api.createInvite(ID, MUTATION));
    const claimed = { calendarId: ID, calendarName: "Plan", status: "PENDING" };
    const f = fixture(claimed);
    await f.api.claimInvite(USER, SECRET, "Leserin");
    expect(f.rpc).toHaveBeenCalledWith("sharing_claim_invite", {
      p_expected_actor_id: USER,
      p_token: SECRET,
      p_display_name: "Leserin",
    });
    await invalid(
      fixture({ ...claimed, status: "OWNER" }).api.claimInvite(USER, SECRET, "Leserin"),
    );
    const member = {
      userId: USER,
      displayName: "Leserin",
      status: "ACTIVE",
      requestedAt: NOW,
      updatedAt: NOW,
    };
    await expect(fixture(member).api.setMember(ID, USER, "APPROVE")).resolves.toEqual(member);
    await invalid(fixture({ ...member, userId: DEVICE }).api.setMember(ID, USER, "APPROVE"));
  });
  it("calls all management RPCs with strict IDs and validates boolean acknowledgements", async () => {
    const member = {
      userId: USER,
      displayName: "Leserin",
      status: "PENDING",
      requestedAt: NOW,
      updatedAt: NOW,
    };
    await expect(
      fixture({ members: [member], invites: [] }).api.listMembers(ID),
    ).resolves.toMatchObject({ members: [member] });
    await expect(fixture({ revoked: true }).api.revokeInvite(ID, MUTATION)).resolves.toEqual({
      revoked: true,
    });
    await expect(fixture({ left: true }).api.leaveCalendar(USER, ID)).resolves.toEqual({
      left: true,
    });
    await expect(fixture({ deleted: true }).api.deleteCalendar(ID)).resolves.toEqual({
      deleted: true,
    });
    await invalid(fixture({ deleted: false }).api.deleteCalendar(ID));
  });
  it("uses authenticated Edge deletion for every provider and returns manual-revoke status", async () => {
    const f = fixture({ deleted: true, revocationStatus: "manual_required" });
    await expect(f.api.deleteAccount(USER)).resolves.toEqual({
      deleted: true,
      revocationStatus: "manual_required",
    });
    expect(f.invoke).toHaveBeenCalledWith("sharing-delete-account", {
      body: { expectedAccountId: USER },
    });
    expect(f.rpc).not.toHaveBeenCalled();
    const g = fixture({ deleted: true, revocationStatus: "revoked" });
    await g.api.deleteAccount(USER, "fresh-code");
    expect(g.invoke).toHaveBeenCalledWith("sharing-delete-account", {
      body: { expectedAccountId: USER, appleAuthorizationCode: "fresh-code" },
    });
  });
});

it("rejects hostile entry DTOs and preserves no partial validated snapshot", async () => {
  const base = {
    calendar,
    revision: 1,
    unchanged: false,
    reset: true,
    entries: [entry],
    fetchedAt: NOW,
  };
  for (const bad of [
    { ...entry, timeZone: "Bad/Zone" },
    { ...entry, startsAt: "2026-10-02" },
    { ...entry, endsAt: entry.startsAt },
    { ...entry, color: "transparent" },
    { ...entry, symbol: "medical-kit" },
    { ...entry, title: "private\ntext" },
    { ...entry, allDay: 1 },
    { ...entry, id: "private-local-id" },
  ])
    await invalid(fixture({ ...base, entries: [entry, bad] }).api.fetch(ID, 0));
});
it("validates profile acknowledgement and availability redaction", async () => {
  await expect(
    fixture({ userId: USER, displayName: "Leserin" }).api.saveProfile(USER, "Leserin"),
  ).resolves.toEqual({ userId: USER, displayName: "Leserin" });
  await invalid(
    fixture({ userId: USER, displayName: "Leserin", email: "private" }).api.saveProfile(
      USER,
      "Leserin",
    ),
  );
  await invalid(
    fixture({
      calendar: { ...calendar, visibility: "AVAILABILITY" },
      revision: 1,
      unchanged: false,
      reset: true,
      entries: [entry],
      fetchedAt: NOW,
    }).api.fetch(ID, 0),
  );
});

it("captures confirmed expected account ID and rejects malformed IDs before Edge call", async () => {
  const f = fixture({ deleted: true, revocationStatus: "not_applicable" });
  await f.api.deleteAccount(USER);
  expect(f.invoke).toHaveBeenCalledWith("sharing-delete-account", {
    body: { expectedAccountId: USER },
  });
  await expect(f.api.deleteAccount("local-id")).rejects.toMatchObject({
    code: "SHARE_INVALID_ARGUMENT",
  });
  expect(f.invoke).toHaveBeenCalledTimes(1);
});
it.each(["SHARE_RATE_LIMIT", "SHARE_PROVIDER_REVOKE_REQUIRED", "SHARE_ACCOUNT_MISMATCH"])(
  "preserves only known sanitized server code %s",
  async (code) => {
    await expect(
      fixture(null, { message: code, details: "private-token" }).api.listCalendars(),
    ).rejects.toMatchObject({ code, message: code });
  },
);

it("profile save asserts captured account and rejects mismatched acknowledgement", async () => {
  const f = fixture({ userId: USER, displayName: "Leserin" });
  await f.api.saveProfile(USER, "Leserin");
  expect(f.rpc).toHaveBeenCalledWith("sharing_save_profile", {
    p_expected_actor_id: USER,
    p_display_name: "Leserin",
  });
  await invalid(
    fixture({ userId: DEVICE, displayName: "Leserin" }).api.saveProfile(USER, "Leserin"),
  );
});
it("new calendar creation pins actor independently of generated calendar ID", async () => {
  await invalid(
    fixture({ ...calendar, ownerId: DEVICE }).api.createCalendar({
      expectedAccountId: USER,
      id: ID,
      deviceId: DEVICE,
      deviceSecret: SECRET,
      name: calendar.name,
      color: calendar.color,
      visibility: "DETAILS",
    }),
  );
});
it("invalid captured actor aborts profile/create/claim before any RPC", async () => {
  const f = fixture();
  await expect(f.api.saveProfile("local", "Leserin")).rejects.toMatchObject({
    code: "SHARE_INVALID_ARGUMENT",
  });
  await expect(f.api.claimInvite("local", SECRET, "Leserin")).rejects.toMatchObject({
    code: "SHARE_INVALID_ARGUMENT",
  });
  await expect(
    f.api.createCalendar({
      expectedAccountId: "local",
      id: ID,
      deviceId: DEVICE,
      deviceSecret: SECRET,
      name: calendar.name,
      color: calendar.color,
      visibility: "DETAILS",
    }),
  ).rejects.toMatchObject({ code: "SHARE_INVALID_ARGUMENT" });
  expect(f.rpc).not.toHaveBeenCalled();
});

it("calendar leave asserts captured actor and cannot silently affect a changed account", async () => {
  const f = fixture({ left: true });
  await f.api.leaveCalendar(USER, ID);
  expect(f.rpc).toHaveBeenCalledWith("sharing_leave_calendar", {
    p_expected_actor_id: USER,
    p_calendar_id: ID,
  });
  await expect(f.api.leaveCalendar("local", ID)).rejects.toMatchObject({
    code: "SHARE_INVALID_ARGUMENT",
  });
  expect(f.rpc).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  "rejects published intervals over48h before upload (allDay=%s)",
  async (allDay) => {
    const f = fixture({ calendarId: ID, revision: 1, publishedAt: NOW });
    const tooLong = { ...entry, allDay, endsAt: "2026-10-04T21:00:00.000001+02:00" };
    await expect(
      f.api.publish(binding, { ...publication, entries: [tooLong] }),
    ).rejects.toMatchObject({ code: "SHARE_INVALID_ARGUMENT" });
    expect(f.rpc).not.toHaveBeenCalled();
  },
);
it.each([false, true])(
  "rejects fetched intervals over48h before exposing DTO (allDay=%s)",
  async (allDay) => {
    const tooLong = { ...entry, allDay, endsAt: "2026-10-04T21:00:00.000001+02:00" };
    await invalid(
      fixture({
        calendar,
        revision: 1,
        unchanged: false,
        reset: true,
        entries: [tooLong],
        fetchedAt: NOW,
      }).api.fetch(ID, 0),
    );
  },
);
it("accepts exact48 elapsed hours and25hour DST availability day", async () => {
  for (const bounded of [
    { ...entry, endsAt: "2026-10-04T21:00:00+02:00" },
    {
      ...entry,
      allDay: true,
      startsAt: "2026-10-25T00:00:00+02:00",
      endsAt: "2026-10-26T00:00:00+01:00",
    },
  ]) {
    await expect(
      fixture({
        calendar,
        revision: 1,
        unchanged: false,
        reset: true,
        entries: [bounded],
        fetchedAt: NOW,
      }).api.fetch(ID, 0),
    ).resolves.toMatchObject({ entries: [bounded] });
  }
});

it("requests normalization once and reads the preview through the membership-protected RPC", async () => {
  const f = fixture({ profilePhotoVersion: 1 });
  await f.api.supportsProfilePhotos();
  const image = Buffer.from([
    255, 216, 255, 192, 0, 17, 8, 1, 0, 1, 0, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 255, 217,
  ]).toString("base64");
  const pending = {
    calendarId: ID,
    photoKey: null,
    image: null,
    unchanged: false,
    needsNormalization: true,
  };
  f.rpc.mockResolvedValueOnce({ data: pending, error: null }).mockResolvedValueOnce({
    data: { calendarId: ID, photoKey: SECRET, image, unchanged: false, needsNormalization: false },
    error: null,
  });
  f.invoke.mockResolvedValue({ data: { ready: true }, error: null });
  await expect(f.api.getProfilePhoto(ID, null)).resolves.toEqual({
    calendarId: ID,
    photoKey: SECRET,
    image,
    unchanged: false,
  });
  expect(f.invoke).toHaveBeenCalledExactlyOnceWith("sharing-profile-photo", {
    body: { calendarId: ID },
  });
  expect(f.rpc.mock.calls.slice(1)).toEqual([
    ["sharing_get_profile_photo_v2", { p_calendar_id: ID, p_known_key: null }],
    ["sharing_get_profile_photo_v2", { p_calendar_id: ID, p_known_key: null }],
  ]);

  f.rpc.mockResolvedValueOnce({ data: pending, error: null }).mockResolvedValueOnce({
    data: { ...pending, needsNormalization: false },
    error: null,
  });
  await expect(f.api.getProfilePhoto(ID, SECRET)).resolves.toMatchObject({
    photoKey: null,
    image: null,
  });
});

it("does not fall back to the original photo RPC when the preview migration is missing", async () => {
  const f = fixture({ profilePhotoVersion: 1 });
  await f.api.supportsProfilePhotos();
  f.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
  await expect(f.api.getProfilePhoto(ID, null)).rejects.toThrow("SHARE_NETWORK_FAILED");
  expect(f.rpc).toHaveBeenCalledTimes(2);
  expect(f.invoke).not.toHaveBeenCalled();
});
