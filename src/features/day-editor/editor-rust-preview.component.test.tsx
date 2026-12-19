import { act, renderHook } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { MonthlyRustTransport } from "@/features/analysis/monthly-rust-finance";
import { useEditorRustPreview } from "./use-editor-rust-preview";

const mockSend = jest.fn<NonNullable<MonthlyRustTransport["invokeFormResource"]>>();
const mockTransport: MonthlyRustTransport = {
  dayEditorPreviewVersion: 1,
  expectedEngineVersion: "test",
  invoke: async () => '{"ok":true}',
  invokeFormResource: mockSend,
  source: async () => "",
  calendarRanks: async () => "",
  catalogFinalize: async () => "",
};
jest.mock("@/features/analysis/monthly-rust-transport", () => ({
  getMonthlyRustTransport: () => mockTransport,
}));

const draft = {
  date: "2027-03-27",
  startTime: "21:00",
  endTime: "07:00",
  timeZone: "Europe/Berlin",
  breakMinutes: "30",
  overtimeMinutes: "511",
  specialDuty: null,
};
function response(header: string, durationMinutes: number, overtimeExceedsNet: boolean) {
  const request = JSON.parse(header);
  return {
    metadataJson: JSON.stringify({
      ...request,
      ok: true,
      engineVersion: "test",
      state: "DAY_EDITOR_PREVIEW",
      value: { durationMinutes, overtimeExceedsNet, feedback: null, gapMinutes: [] },
    }),
    planBody: null,
  };
}
beforeEach(() => {
  mockSend.mockReset();
});
describe("iOS timed draft lifecycle", () => {
  it("discards late results before display and before the save-time overtime check", async () => {
    let finish!: () => void;
    mockSend
      .mockImplementationOnce(
        (header) =>
          new Promise((resolve) => {
            finish = () => resolve(response(header, 510, true));
          }),
      )
      .mockImplementationOnce(async (header) => response(header, 530, false));
    const hook = await renderHook(useEditorRustPreview, { initialProps: draft });
    expect(mockSend).toHaveBeenCalledTimes(1);
    const original = hook.result.current!.checkOvertime();
    await hook.rerender({ ...draft, breakMinutes: "10" });
    expect(hook.result.current?.value).toBeNull();
    await act(async () => {
      finish();
      await original;
    });
    expect(await original).toBeNull();
    expect(hook.result.current?.value?.durationMinutes).toBe(530);
    expect(await hook.result.current?.checkOvertime()).toBe(false);
    expect(mockSend).toHaveBeenCalledTimes(2);
  });
  it("does not compute a substitute for unavailable native minutes and retries on save", async () => {
    mockSend
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(async (header) => response(header, 510, true));
    const hook = await renderHook(useEditorRustPreview, { initialProps: draft });
    expect(hook.result.current?.failed).toBe(true);
    expect(hook.result.current?.value).toBeNull();
    await act(async () => {
      expect(await hook.result.current!.checkOvertime()).toBe(true);
    });
    expect(hook.result.current?.value?.durationMinutes).toBe(510);
  });
});
