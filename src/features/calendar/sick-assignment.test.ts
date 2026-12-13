import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_ABSENCE_PAY, validateAbsencePay } from "@/domain/absence-pay";
import { asSickOutage, restoreSickOutage, SickConflictError } from "@/domain/sick-outage";
import type { SaveShiftInput, ShiftEntry, ShiftTemplate } from "@/domain/types";
import { buildQuickEntryActions, quickEntryShiftInputFromTemplate } from "./quick-entry-actions";
import { createQuickStampQueue } from "./quick-stamp-queue";
import { resolveSickAssignment } from "./sick-assignment";

const alert = vi.hoisted(() => vi.fn());
vi.mock("./sick-assignment-native-alert", () => ({
  getSickAssignmentAlert: () => ({ Alert: { alert }, Platform: { OS: "ios" } }),
}));
const date = "2026-12-13";
const plan: ShiftEntry = {
  id: "late",
  templateId: "late",
  title: "Spät",
  kind: "SHIFT",
  date,
  type: "LATE",
  startTime: "13:18",
  endTime: "21:30",
  breakMinutes: 30,
  color: "#123456",
  symbol: "S",
  overtimeMinutes: 0,
  holidayPremiumMode: "WITH_TIME_OFF",
  substitutionBonusCents: 5000,
  alarmEnabled: true,
  alarm: { time: "11:00" },
  note: "Station",
  revision: 3,
  createdAt: "",
  updatedAt: "",
  deletedAt: null,
};
const template: ShiftTemplate = {
  id: "sick",
  name: "Krank",
  type: "SICK",
  allDay: true,
  startTime: null,
  endTime: null,
  breakMinutes: 0,
  color: "#abcdef",
  symbol: "K",
  sortOrder: 1,
  revision: 1,
  createdAt: "",
  updatedAt: "",
  deletedAt: null,
};
const absence = quickEntryShiftInputFromTemplate(template, date);
const original: SaveShiftInput = { ...plan, id: undefined };

function choose(index: number) {
  alert.mockImplementationOnce((_title, _message, buttons) => buttons[index].onPress());
}

describe("Krank über Vorlage und Schnelleinfügen", () => {
  beforeEach(() => alert.mockReset());
  it("defaults standalone Sunday to a planned workday without taking a previous night's shift", () => {
    const saved = resolveSickAssignment(absence, [
      { ...plan, date: "2026-12-12", startTime: "21:00", endTime: "07:00" },
      { ...plan, deletedAt: "now" },
    ]);
    expect(saved).toMatchObject({ date, type: "SICK", absencePay: { day: "PAID" } });
    expect(alert).not.toHaveBeenCalled();
  });
  it("updates only the selected duty, keeps its revision and can restore it", async () => {
    const early = { ...plan, id: "early", title: "Früh", startTime: "06:00", endTime: "10:00" };
    choose(1);
    const saved = await resolveSickAssignment(absence, [early, plan]);
    expect(alert.mock.calls[0][2].map((item: { text: string }) => item.text)).toEqual([
      "Früh · 06:00–10:00",
      "Spät · 13:18–21:30",
      "Abbrechen",
    ]);
    expect(saved).toMatchObject({
      id: plan.id,
      expectedRevision: 3,
      type: "SICK",
      substitutionBonusCents: null,
      alarm: null,
      absencePay: { day: "PAID", plannedShift: { startTime: "13:18", breakMinutes: 30 } },
    });
    expect(validateAbsencePay(saved?.absencePay, "SICK", date)).toEqual(saved?.absencePay);
    expect(restoreSickOutage({ ...plan, ...saved })).toMatchObject(plan);
    choose(0);
    expect(await resolveSickAssignment(absence, [early, { ...plan, ...saved }])).toMatchObject({
      id: "early",
    });
  });
  it("offers an explicit correction when a scheduled duty follows a sick day marked free", async () => {
    const existing: ShiftEntry = {
      ...plan,
      ...absence,
      id: "existing",
      note: null,
      absencePay: { ...EMPTY_ABSENCE_PAY, day: "FREE", dailyRateCents: 1700 },
    };
    choose(0);
    expect(await resolveSickAssignment(original, [existing])).toMatchObject({
      id: "existing",
      expectedRevision: 3,
      absencePay: { day: "PAID", dailyRateCents: 1700, plannedShift: { type: "LATE" } },
    });
    expect(alert.mock.calls[0][1]).toContain("dienstfrei");
  });
  it("keeps conflicting records unchanged", () => {
    for (const entry of [
      { ...plan, type: "VACATION" as const },
      { ...plan, ...absence },
      { ...plan, ...asSickOutage(plan) },
      { ...plan, type: "TRAINING" as const, endTime: null },
      { ...plan, allDay: true, startTime: null },
    ])
      expect(() => resolveSickAssignment(absence, [entry])).toThrow(SickConflictError);
    expect(alert).not.toHaveBeenCalled();
  });

  function stampHarness(entries: ShiftEntry[]) {
    const action = buildQuickEntryActions([template])[0];
    if (action.kind !== "TEMPLATE") throw Error("template");
    const save = vi.fn(async (input: SaveShiftInput) => ({
      ...plan,
      ...input,
      id: input.id ?? "new",
      revision: (input.expectedRevision ?? 0) + 1,
    }));
    const remove = vi.fn(async () => {});
    const failed = vi.fn();
    const completed = vi.fn();
    const queue = createQuickStampQueue({
      entries: () => entries,
      save,
      remove,
      failed,
      completed,
      changed: vi.fn(),
    });
    return { stamp: () => queue.stamp(action, date), save, remove, failed, completed };
  }
  it.each(["TRAINING", "VACATION", "FREE", "CUSTOM"] as const)(
    "marks and restores %s in the same record",
    async (type) => {
      const training = type === "TRAINING" || type === "CUSTOM";
      const entry = {
        ...plan,
        type,
        title: type,
        allDay: type !== "TRAINING",
        startTime: training ? "08:00" : null,
        endTime: training ? "16:00" : null,
        breakMinutes: type === "TRAINING" ? 30 : 0,
        absencePay: type === "VACATION" ? { ...EMPTY_ABSENCE_PAY, dailyRateCents: 1442 } : null,
      };
      const { stamp, save, remove, failed } = stampHarness([entry]);
      choose(0);
      expect(await Promise.all([stamp(), stamp()])).toEqual([true, true]);
      const sick = save.mock.calls[0][0];
      expect(sick).toMatchObject({
        id: plan.id,
        type: "SICK",
        absencePay: { day: type === "FREE" ? "FREE" : type === "VACATION" ? "AUTO" : "PAID" },
      });
      expect(alert.mock.calls[0][1]).not.toContain("null");
      expect(() => validateAbsencePay(sick.absencePay, "SICK", date)).not.toThrow();
      expect(save.mock.calls[1][0]).toMatchObject({
        id: plan.id,
        type,
        expectedRevision: 4,
        startTime: entry.startTime,
        allDay: entry.allDay,
        absencePay: entry.absencePay,
      });
      expect(remove).not.toHaveBeenCalled();
      expect(failed).not.toHaveBeenCalled();
    },
  );
  it("deletes a standalone sickness on a second stamp even before provider refresh", async () => {
    const { stamp, save, remove, failed } = stampHarness([]);
    expect(await Promise.all([stamp(), stamp()])).toEqual([true, true]);
    expect(save).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ id: "new", type: "SICK" }));
    expect(failed).not.toHaveBeenCalled();
  });
  it("restores a linked shift with the latest revision on a second fast stamp", async () => {
    const { stamp, save, remove, failed, completed } = stampHarness([plan]);
    choose(0);
    expect(await Promise.all([stamp(), stamp()])).toEqual([true, true]);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[1][0]).toMatchObject({
      id: plan.id,
      expectedRevision: 4,
      type: plan.type,
      startTime: plan.startTime,
      endTime: plan.endTime,
      breakMinutes: plan.breakMinutes,
      alarm: plan.alarm,
      substitutionBonusCents: 5000,
      absencePay: null,
    });
    expect(remove).not.toHaveBeenCalled();
    expect(completed).toHaveBeenLastCalledWith(expect.anything(), date, 1);
    expect(failed).not.toHaveBeenCalled();
  });
  it("restores a previously saved outage without a new dialog or deleting the shift", async () => {
    const { stamp, save, remove, failed } = stampHarness([{ ...plan, ...asSickOutage(plan) }]);
    expect(await stamp()).toBe(true);
    expect(save.mock.calls[0][0]).toMatchObject({
      id: plan.id,
      type: plan.type,
      expectedRevision: 3,
    });
    expect(alert).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });
  it("selects just one outage or another plan and respects cancellation", async () => {
    const early = { ...plan, id: "early", title: "Früh", startTime: "06:00", endTime: "10:00" };
    const { stamp, save, remove, failed } = stampHarness([
      early,
      { ...plan, ...asSickOutage(plan) },
    ]);
    choose(2);
    expect(await stamp()).toBe(false);
    expect(save).not.toHaveBeenCalled();
    choose(0);
    expect(await stamp()).toBe(true);
    expect(save.mock.calls[0][0]).toMatchObject({ id: early.id, type: "SICK" });
    choose(0);
    expect(await stamp()).toBe(true);
    expect(save.mock.calls[1][0]).toMatchObject({ id: plan.id, type: plan.type });
    expect(remove).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });
  it("never adds a duplicate optimistic row and supports retry after cancellation", async () => {
    const save = vi.fn(async (input: SaveShiftInput) => ({ ...plan, ...input, revision: 4 }));
    const queue = createQuickStampQueue({
      entries: () => [plan],
      save,
      remove: vi.fn(),
      failed: vi.fn(),
      completed: vi.fn(),
      changed: (days) => {
        for (const day of days) expect(day.entries).toHaveLength(1);
      },
    });
    const action = buildQuickEntryActions([template])[0];
    if (action.kind !== "TEMPLATE") throw Error("template");
    choose(1);
    expect(await queue.stamp(action, date)).toBe(false);
    expect(save).not.toHaveBeenCalled();
    choose(0);
    expect(await queue.stamp(action, date)).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject({ id: plan.id, expectedRevision: 3, type: "SICK" });
  });
});
