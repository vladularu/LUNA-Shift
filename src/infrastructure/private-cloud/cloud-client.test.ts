import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { PrivateCloudDocument } from "@/domain/private-cloud";
import { createPrivateCloudClient } from "./cloud-client";

it("reports the cloud write quota through the existing retryable sync error path", async () => {
  const document: PrivateCloudDocument = {
    format: "lunashift-private-cloud",
    version: 1,
    backupVersion: 20,
    databaseSchemaVersion: 33,
    data: {},
    presentation: { calendarImage: null, calendarImageStrength: "medium" },
  };
  const fetch = vi.fn(async () =>
    Response.json(
      {
        code: "PT429",
        message: "CLOUD_RATE_LIMIT",
        details: null,
        hint: null,
      },
      { status: 429 },
    ),
  );
  const client = createClient("https://private-cloud.invalid", "unit-test-key", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch },
  });
  const remote = createPrivateCloudClient(client, async () => document);

  await expect(
    remote.write({
      accountId: "owner",
      expectedRevision: 1,
      mutationId: "pending-mutation",
      document,
    }),
  ).rejects.toThrow("Die Cloud hat gerade das Limit für Sicherungen erreicht.");
});
