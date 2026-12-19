import { describe, expect, it, vi } from "vitest";
import { newSpecialDuty } from "@/domain/special-duty";
import {
  createMonthlyRustFinanceBridge,
  type MonthlyRustTransport,
} from "@/features/analysis/monthly-rust-finance";
import { createEditorRustPreview } from "./editor-rust-preview";

const draft = {
  date: "2027-03-27",
  timeZone: "Europe/Berlin",
  startTime: "21:00",
  endTime: "07:00",
  breakMinutes: "30",
  overtimeMinutes: "511",
  specialDuty: null,
};
const result = { durationMinutes: 510, overtimeExceedsNet: true, gapMinutes: [], feedback: null };
function response(header: string, value: unknown, override: object = {}) {
  const request = JSON.parse(header);
  return {
    metadataJson: JSON.stringify({
      ok: true,
      state: "DAY_EDITOR_PREVIEW",
      value,
      engineVersion: request.expectedEngineVersion,
      calculationContractVersion: request.calculationContractVersion,
      wireSchemaVersion: 1,
      guard: request.guard,
      ...override,
    }),
    planBody: null,
  };
}
function harness() {
  const invoke = vi.fn<MonthlyRustTransport["invoke"]>().mockResolvedValue('{"ok":true}');
  const send = vi
    .fn<NonNullable<MonthlyRustTransport["invokeFormResource"]>>()
    .mockImplementation(async (header) => response(header, result));
  const transport: MonthlyRustTransport = {
    expectedEngineVersion: "test",
    dayEditorPreviewVersion: 1,
    invoke,
    invokeFormResource: send,
    source: vi.fn(),
    calendarRanks: vi.fn(),
    catalogFinalize: vi.fn(),
  };
  return { transport, send, invoke, calculate: createEditorRustPreview(transport)! };
}
describe("guarded draft preview", () => {
  it("uses only original time fields and the active owner across drafts", async () => {
    const { invoke, calculate, send } = harness();
    const input = { ...draft, title: "private", netMinutes: 60, location: "private" };
    expect(await calculate(input, () => true)).toEqual(result);
    await calculate({ ...draft, overtimeMinutes: "512" }, () => true);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][0]).toBe("bindOwner");
    const owner = JSON.parse(invoke.mock.calls[0][1]);
    expect(JSON.parse(send.mock.calls[0][1])).toEqual(draft);
    expect(JSON.parse(send.mock.calls[1][0]).guard).toMatchObject({ ...owner, draftRevision: 2 });
  });
  it("rejects stale drafts before dispatch and does not rebind while another operation owns the queue", async () => {
    const { transport, invoke, calculate, send } = harness();
    let release!: () => void;
    const pending = new Promise<void>((complete) => {
      release = complete;
    });
    const work = createMonthlyRustFinanceBridge(transport).withOwner(
      async () => pending,
      () => true,
    );
    const stale = calculate(draft, () => true);
    const latest = calculate({ ...draft, breakMinutes: "40" }, () => true);
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();
    release();
    await work;
    await expect(stale).rejects.toThrow("STALE");
    await latest;
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0][1]).breakMinutes).toBe("40");
  });
  it("protects the draft when the native reply is stale, malformed or contains a write plan", async () => {
    const { send, calculate } = harness();
    for (const override of [
      { guard: {} },
      { engineVersion: "other" },
      { value: { ...result, durationMinutes: -1 } },
      { ok: false },
    ]) {
      send.mockImplementationOnce(async (header) => response(header, result, override));
      await expect(calculate(draft, () => true)).rejects.toThrow("RUST_EDITOR_OUTPUT_INVALID");
    }
    send.mockImplementationOnce(async (header) => ({
      ...response(header, result),
      planBody: "unexpected",
    }));
    await expect(calculate(draft, () => true)).rejects.toThrow("RUST_EDITOR_TRANSPORT_INVALID");
  });
  it("requires a matching error and gap slot for every split-duty block", async () => {
    const { send, calculate } = harness();
    const input = {
      ...draft,
      startTime: "06:00",
      endTime: "10:00",
      specialDuty: {
        ...newSpecialDuty("SPLIT", "06:00", "10:00", draft.timeZone),
        parts: [{ start: 780, end: 960, breakMinutes: 0 }],
      },
    };
    const value = {
      ...result,
      durationMinutes: 390,
      gapMinutes: [180],
      feedback: {
        parentError: null,
        partErrors: [null],
        calloutErrors: [],
        workMinutes: 390,
        interruptionMinutes: 180,
      },
    };
    send.mockImplementationOnce(async (header) => response(header, value));
    await expect(calculate(input, () => true)).resolves.toEqual(value);
    send.mockImplementationOnce(async (header) => response(header, { ...value, gapMinutes: [] }));
    await expect(calculate(input, () => true)).rejects.toThrow("RUST_EDITOR_OUTPUT_INVALID");
  });
  it("distinguishes a legacy build from an advertised but missing method", async () => {
    const { transport } = harness();
    expect(
      createEditorRustPreview({ ...transport, dayEditorPreviewVersion: undefined }),
    ).toBeNull();
    const missing = createEditorRustPreview({ ...transport, invokeFormResource: undefined })!;
    await expect(missing(draft, () => true)).rejects.toThrow("RUST_EDITOR_TRANSPORT_MISSING");
  });
  it("only sends an undated template to a reader that supports wall-clock feedback", async () => {
    const { transport, send, calculate } = harness();
    const template = {
      mode: "TEMPLATE" as const,
      startTime: "23:00",
      endTime: "03:00",
      breakMinutes: "15",
      specialDuty: {
        ...newSpecialDuty("SPLIT", "23:00", "03:00", "Europe/Berlin"),
        parts: [{ start: 1680, end: 1800, breakMinutes: 0 }],
      },
    };
    expect(createEditorRustPreview(transport, true)).toBeNull();
    await expect(calculate(template, () => true)).rejects.toThrow("MODE_MISMATCH");
    const preview = createEditorRustPreview({ ...transport, dayEditorTemplateVersion: 1 }, true)!;
    const value = {
      durationMinutes: 345,
      overtimeExceedsNet: null,
      gapMinutes: [60],
      feedback: {
        parentError: null,
        partErrors: [null],
        calloutErrors: [],
        workMinutes: 345,
        interruptionMinutes: 60,
      },
    };
    send.mockImplementationOnce(async (header) => response(header, value));
    await expect(preview(template, () => true)).resolves.toEqual(value);
    const body = JSON.parse(send.mock.calls[0][1]);
    expect(body.mode).toBe("TEMPLATE");
    expect(body).not.toHaveProperty("date");
    expect(body).not.toHaveProperty("timeZone");
    expect(body).not.toHaveProperty("overtimeMinutes");
    send.mockImplementationOnce(async (header) =>
      response(header, { ...value, overtimeExceedsNet: false }),
    );
    await expect(preview(template, () => true)).rejects.toThrow("OUTPUT_INVALID");
  });
});
