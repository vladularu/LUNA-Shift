import type { SpecialDuty } from "@/domain/special-duty";
import {
  createMonthlyRustFinanceBridge,
  type MonthlyRustTransport,
} from "@/features/analysis/monthly-rust-finance";
import type { dutyFormFeedback } from "./special-duty-form-state";

export type TimedEditorDraft = {
  readonly startTime: string;
  readonly endTime: string;
  readonly breakMinutes: string;
} & (
  | {
      readonly mode?: undefined;
      readonly date: string;
      readonly timeZone: string;
      readonly overtimeMinutes: string;
      readonly specialDuty: SpecialDuty | null;
    }
  | {
      readonly mode: "TEMPLATE";
      readonly date?: never;
      readonly timeZone?: never;
      readonly overtimeMinutes?: never;
      readonly specialDuty: SpecialDuty;
    }
);

export interface EditorPreview {
  readonly durationMinutes: number | null;
  readonly overtimeExceedsNet: boolean | null;
  readonly feedback: ReturnType<typeof dutyFormFeedback> | null;
  readonly gapMinutes: readonly (number | null)[];
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const minutes = (value: unknown) =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
const message = (value: unknown) => value === null || typeof value === "string";
const list = (value: unknown, length: number, valid: (item: unknown) => boolean) =>
  Array.isArray(value) && value.length === length && value.every(valid);
function validPreview(value: unknown, duty: SpecialDuty | null): value is EditorPreview {
  if (
    !record(value) ||
    !minutes(value.durationMinutes) ||
    !(value.overtimeExceedsNet === null || typeof value.overtimeExceedsNet === "boolean") ||
    !list(value.gapMinutes, duty?.kind === "SPLIT" ? duty.parts.length : 0, minutes)
  )
    return false;
  const feedback = value.feedback;
  if (!duty)
    return (
      feedback === null && (value.durationMinutes === null) === (value.overtimeExceedsNet === null)
    );
  return (
    record(feedback) &&
    message(feedback.parentError) &&
    list(feedback.partErrors, duty.parts.length, message) &&
    list(feedback.calloutErrors, duty.callouts.length, message) &&
    minutes(feedback.workMinutes) &&
    minutes(feedback.interruptionMinutes) &&
    (feedback.workMinutes === null ||
      (duty.kind === "SPLIT" && feedback.workMinutes === value.durationMinutes))
  );
}

/** Only original time fields cross the bridge. No titles, notes, locations or pay data. */
export function createEditorRustPreview(transport: MonthlyRustTransport | null, template = false) {
  if (
    !transport ||
    transport.dayEditorPreviewVersion !== 1 ||
    (template && transport.dayEditorTemplateVersion !== 1)
  )
    return null;
  const bridge = createMonthlyRustFinanceBridge(transport);
  const requestId = `editor-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  let revision = 0;
  return (draft: TimedEditorDraft, current: () => boolean) => {
    const draftRevision = ++revision;
    const active = () => draftRevision === revision && current();
    return bridge.withOwner(async (owner) => {
      if ((draft.mode === "TEMPLATE") !== template) throw new Error("RUST_EDITOR_MODE_MISMATCH");
      if (!transport.invokeFormResource) throw new Error("RUST_EDITOR_TRANSPORT_MISSING");
      const guard = { ...owner, requestId, draftRevision };
      const header = {
        wireSchemaVersion: 1,
        expectedEngineVersion: transport.expectedEngineVersion,
        calculationContractVersion: "luna-engine-contract-v1",
        guard,
        command: { kind: "DAY_EDITOR_PREVIEW" },
      };
      const {
        date,
        timeZone,
        startTime,
        endTime,
        breakMinutes,
        overtimeMinutes,
        specialDuty: duty,
      } = draft;
      const response = await transport.invokeFormResource(
        JSON.stringify(header),
        JSON.stringify({
          mode: draft.mode,
          date,
          timeZone,
          startTime,
          endTime,
          breakMinutes,
          overtimeMinutes,
          specialDuty: duty && {
            kind: duty.kind,
            timeZone: duty.timeZone,
            endDay: duty.endDay,
            parts: duty.parts,
            callouts: duty.callouts,
          },
        }),
      );
      if (!active()) throw new Error("RUST_EDITOR_STALE");
      if (
        !record(response) ||
        response.planBody !== null ||
        typeof response.metadataJson !== "string"
      )
        throw new Error("RUST_EDITOR_TRANSPORT_INVALID");
      const reply: unknown = JSON.parse(response.metadataJson);
      if (
        !record(reply) ||
        reply.ok !== true ||
        reply.state !== "DAY_EDITOR_PREVIEW" ||
        reply.engineVersion !== header.expectedEngineVersion ||
        reply.wireSchemaVersion !== header.wireSchemaVersion ||
        reply.calculationContractVersion !== header.calculationContractVersion ||
        !record(reply.guard) ||
        reply.guard.ownerEpoch !== guard.ownerEpoch ||
        reply.guard.ownerScope !== guard.ownerScope ||
        reply.guard.requestId !== requestId ||
        reply.guard.draftRevision !== draftRevision ||
        !validPreview(reply.value, duty) ||
        (template &&
          (reply.value.overtimeExceedsNet !== null ||
            reply.value.durationMinutes !== reply.value.feedback?.workMinutes))
      )
        throw new Error("RUST_EDITOR_OUTPUT_INVALID");
      return reply.value;
    }, active);
  };
}
