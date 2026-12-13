import { render } from "@testing-library/react-native";
import { SickOutageTemplateProvider } from "./sick-outage-badge";
import { describe, expect, it, jest } from "@jest/globals";
import type { ShiftEntry, ShiftTemplate } from "@/domain/types";
import { asSickOutage } from "@/domain/sick-outage";
import { calendarEntryLabel } from "./calendar-display";
import { PrototypeEntryContent } from "./prototype-entry-content";
import {
  accessibleChipBackgroundColor,
  calendarChipPalette,
  colorContrastRatio,
} from "@/theme/color-contrast";
import { ShiftSymbol } from "@/ui/shift-symbol";

jest.mock("@/ui/shift-symbol", () => ({ ShiftSymbol: jest.fn(() => null) }));
const shift: ShiftEntry = {
  kind: "SHIFT",
  id: "real",
  date: "2026-09-09",
  templateId: null,
  title: "Früh",
  type: "EARLY",
  startTime: "07:00",
  endTime: "15:00",
  breakMinutes: 30,
  color: "#348765",
  symbol: "sunrise",
  note: null,
  overtimeMinutes: 0,
  holidayPremiumMode: "WITH_TIME_OFF",
  revision: 1,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  deletedAt: null,
};
const sickTemplate: ShiftTemplate = {
  ...shift,
  id: "sick",
  name: "Ausfall",
  type: "SICK",
  color: "#347ED1",
  symbol: "cross",
  allDay: true,
  startTime: null,
  endTime: null,
  breakMinutes: 0,
  sortOrder: 1,
};
describe("prototype real shift content", () => {
  it.each(["FULL", "SHORT", "SYMBOL"] as const)(
    "uses the sick template in %s and restores the original label after recovery",
    async (labelMode) => {
      const outage = { ...shift, ...asSickOutage(shift) };
      const content = (entry: ShiftEntry) => (
        <SickOutageTemplateProvider templates={[sickTemplate]}>
          <PrototypeEntryContent
            entry={entry}
            display={{ labelMode, showShiftTimes: false, showShiftDuration: true }}
            timeZone="Europe/Berlin"
          />
        </SickOutageTemplateProvider>
      );
      const screen = await render(content(outage));
      expect(calendarEntryLabel(outage)).toBe("Früh, Krankheitsausfall");
      if (labelMode === "SYMBOL") {
        expect(screen.getByTestId("calendar-sick-outage-badge")).toHaveStyle({
          backgroundColor: accessibleChipBackgroundColor(sickTemplate.color),
        });
        expect(jest.mocked(ShiftSymbol).mock.lastCall?.[0].value).toBe("cross");
        expect(screen.queryByText(/Krank|Ausfall|7:30 h/)).toBeNull();
      } else {
        expect(screen.getByText(labelMode === "FULL" ? "Ausfall" : "A").parent).toHaveStyle({
          backgroundColor: sickTemplate.color,
        });
        expect(screen.getByText("7:30 h")).toBeTruthy();
      }
      await screen.rerender(content(shift));
      expect(screen.queryByTestId("calendar-sick-outage-badge")).toBeNull();
      if (labelMode === "SYMBOL") expect(screen.getByTestId("calendar-symbol-badge")).toBeTruthy();
      else expect(screen.getByText(labelMode === "FULL" ? "Früh" : "F")).toBeTruthy();
    },
  );
  it("updates a memoized outage after template edits, deletion and fallback in pastel mode", async () => {
    const content = (
      <PrototypeEntryContent
        entry={{ ...shift, ...asSickOutage(shift) }}
        display={{
          labelMode: "FULL",
          showShiftTimes: true,
          showShiftDuration: false,
          pastelColors: true,
        }}
        timeZone="Europe/Berlin"
      />
    );
    const renderTemplate = (template: ShiftTemplate) => (
      <SickOutageTemplateProvider templates={[template]}>{content}</SickOutageTemplateProvider>
    );
    const screen = await render(renderTemplate(sickTemplate));
    expect(screen.getByText("Ausfall").parent).toHaveStyle({ backgroundColor: "#D9E8FA" });
    const detail = screen.getByText("07:00").props.style;
    await screen.rerender(renderTemplate({ ...sickTemplate, name: "AU", color: "#59CA50" }));
    expect(screen.getByText("AU").parent).toHaveStyle({ backgroundColor: "#DDF4D9" });
    expect(screen.getByText("07:00").props.style).toEqual(detail);
    await screen.rerender(renderTemplate({ ...sickTemplate, deletedAt: shift.createdAt }));
    expect(screen.getByText("Krank")).toBeTruthy();
    expect(screen.getByText("07:00").props.style).toEqual(detail);
  });
  it.each([false, true])(
    "follows later preset and custom edits in pastel mode, dark=%s",
    async (dark) => {
      const scheme = jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(dark ? "dark" : "light");
      const display = {
        labelMode: "FULL",
        showShiftTimes: true,
        showShiftDuration: false,
        pastelColors: true,
      } as const;
      const content = (color: string, pastelColors = true) => (
        <PrototypeEntryContent
          entry={Object.freeze({ ...shift, color })}
          display={{ ...display, pastelColors }}
          timeZone="Europe/Berlin"
        />
      );
      const screen = await render(content("#59CA50"));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#DDF4D9" });
      expect(screen.getByText("Früh")).toHaveStyle({ color: "#171719" });
      await screen.rerender(content("#4FCB68"));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#DDF4E2" });
      await screen.rerender(content("#F05C68"));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#F9DDE0" });
      await screen.rerender(content("#e74c55"));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#F8D8DA" });
      await screen.rerender(content("#123456"));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#E1E6EA" });
      expect(screen.getByText("Früh")).toHaveStyle({ color: "#171719" });
      await screen.rerender(content("#F1EECE"));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#F4F1D7" });
      expect(screen.getByText("Früh")).toHaveStyle({ color: "#171719" });
      await screen.rerender(content("#FFFFFF"));
      expect(screen.getByText("Früh")).toHaveStyle({ color: "#171719" });
      await screen.rerender(content("#123456", false));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#123456" });
      expect(screen.getByText("Früh")).toHaveStyle({ color: "#FFFFFF" });
      await screen.rerender(content("#E74C55", false));
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: "#E74C55" });
      scheme.mockRestore();
    },
  );

  it("uses a compact separate dot and the full appointment title for width-based truncation", async () => {
    const screen = await render(
      <PrototypeEntryContent
        entry={{
          ...shift,
          kind: "APPOINTMENT",
          allDay: false,
          title: "Ohne Titel",
          recurrence: null,
        }}
        display={{ labelMode: "FULL", showShiftTimes: true, showShiftDuration: false }}
        timeZone="Europe/Berlin"
      />,
    );
    const title = screen.getByText("Ohne Titel");
    expect(title).toHaveProp("numberOfLines", 1);
    expect(title).toHaveProp("ellipsizeMode", "tail");
    expect(title).toHaveStyle({ flex: 1, minWidth: 0, fontSize: 12, fontWeight: "500" });
    expect(title.parent).toHaveStyle({ height: 17 });
    expect(title.parent?.children).toHaveLength(2);
    expect(screen.queryByText("07:00")).toBeNull();
  });

  it.each([
    ["#59CA50", false],
    ["#FFA338", false],
    ["#59CA50", true],
    ["#FFA338", true],
  ] as [string, boolean][])(
    "keeps %s with white title and reference time contrast in dark=%s",
    async (color, dark) => {
      const scheme = jest
        .spyOn(jest.requireActual<typeof import("react-native")>("react-native"), "useColorScheme")
        .mockReturnValue(dark ? "dark" : "light");
      const screen = await render(
        <PrototypeEntryContent
          entry={{ ...shift, color }}
          display={{ labelMode: "FULL", showShiftTimes: true, showShiftDuration: false }}
          timeZone="Europe/Berlin"
        />,
      );
      expect(screen.getByText("Früh")).toHaveStyle({ color: "#FFFFFF" });
      expect(screen.getByText("07:00")).toHaveStyle({
        color: dark ? "#FFFFFF" : "#171719",
        backgroundColor: calendarChipPalette(color, dark).detail,
      });
      expect(screen.getByText("Früh").parent).toHaveStyle({ backgroundColor: color });
      expect(screen.getByText("Früh").parent?.parent).toHaveStyle({ borderRadius: 2 });
      scheme.mockRestore();
    },
  );
  it("honors title, time and duration options without entrance animations", async () => {
    const screen = await render(
      <PrototypeEntryContent
        entry={shift}
        display={{ labelMode: "FULL", showShiftTimes: true, showShiftDuration: false }}
        timeZone="Europe/Berlin"
      />,
    );
    expect(screen.getByText("Früh")).toBeTruthy();
    expect(screen.getByText("07:00")).toBeTruthy();
    await screen.rerender(
      <PrototypeEntryContent
        entry={shift}
        display={{ labelMode: "SHORT", showShiftTimes: false, showShiftDuration: false }}
        timeZone="Europe/Berlin"
      />,
    );
    expect(screen.getByText("F")).toBeTruthy();
    expect(screen.queryByText("07:00")).toBeNull();
    await screen.rerender(
      <PrototypeEntryContent
        entry={{ ...shift, color: "#F2A93B" }}
        display={{ labelMode: "SYMBOL", showShiftTimes: true, showShiftDuration: true }}
        timeZone="Europe/Berlin"
      />,
    );
    expect(screen.queryByText("F")).toBeNull();
    expect(screen.queryByText(/07:00|7:30/)).toBeNull();
    const backgroundColor = accessibleChipBackgroundColor("#F2A93B");
    expect(screen.getByTestId("calendar-symbol-badge")).toHaveStyle({
      width: 26,
      height: 26,
      backgroundColor,
    });
    expect(jest.mocked(ShiftSymbol).mock.lastCall?.[0]).toMatchObject({
      color: "#FFFFFF",
      size: 21,
    });
    expect(colorContrastRatio("#FFFFFF", backgroundColor)).toBeGreaterThanOrEqual(4.5);
  });
  it("shows GT instead of a time for all-day shifts", async () => {
    const screen = await render(
      <PrototypeEntryContent
        entry={{ ...shift, allDay: true, startTime: null, endTime: null }}
        display={{ labelMode: "FULL", showShiftTimes: true, showShiftDuration: true }}
        timeZone="Europe/Berlin"
      />,
    );
    expect(screen.getByText("Früh")).toBeTruthy();
    expect(screen.getByText("GT")).toBeTruthy();
    expect(screen.queryByTestId("calendar-sick-outage-badge")).toBeNull();
    expect(screen.queryByText(/07:00|7:30/)).toBeNull();
  });
});
