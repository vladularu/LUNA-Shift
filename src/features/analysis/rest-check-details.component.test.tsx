import { LIGHT_PALETTE } from "@/theme/palette-values";
import { CheckReferenceDetailContext, checkReferenceColors } from "./check-detail-layout";
import { youthComparison } from "./youth-check-presentation";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render } from "./check-issue-route.test";
import { Share } from "react-native";
import { router } from "expo-router";
import type { ComplianceIssue, ShiftEntry } from "@/domain/types";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import { LegalCheckDetails } from "./legal-check-details";
import { RestCheckDetails, restCheckDetailModel } from "./rest-check-details";
import { ComplianceIssueContent } from "./compliance-issue-content";

jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual<{ default: object }>("react-native-safe-area-context/jest/mock").default,
);

const shift = (
  id: string,
  date: string,
  title: string,
  startTime: string,
  endTime: string,
): ShiftEntry => ({
  kind: "SHIFT",
  id,
  date,
  title,
  startTime,
  endTime,
  type: "DAY",
  templateId: null,
  breakMinutes: 30,
  color: id === "late" ? "#8E5AA9" : "#E8A300",
  symbol: id === "late" ? "L" : "E",
  note: null,
  overtimeMinutes: 0,
  holidayPremiumMode: "WITH_TIME_OFF",
  revision: 1,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  deletedAt: null,
});
const duties = [
  shift("late", "2026-11-11", "Spätdienst", "13:18", "21:30"),
  shift("early", "2026-11-12", "Frühdienst", "06:00", "14:12"),
];
const issue: ComplianceIssue = {
  id: "rest",
  kind: "LEGAL",
  severity: "critical",
  rule: "ARBZG_5_REST_10H",
  title: "Ruhezeit unter 10 Stunden",
  description: "Zwischen den Diensten liegen 8:30 h Ruhezeit.",
  date: "2026-11-12",
  relatedShiftIds: ["late", "early"],
  facts: { rule: "ARBZG_5_REST_10H", restMinutes: 510, minimumRestMinutes: 600 },
};
const model = () => restCheckDetailModel(issue, duties, "Europe/Berlin", bundledRuleResolver)!;

afterEach(() => {
  jest.restoreAllMocks();
});

describe("structured rest-check details", () => {
  it("opens a critical finding when iOS Intl omits its calendar without falling into the app error screen", async () => {
    const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
    jest.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      const options = { ...resolvedOptions.call(this) };
      Reflect.deleteProperty(options, "calendar");
      return options;
    });
    const screen = await render(
      <ComplianceIssueContent issue={issue} shifts={duties} timeZone="Europe/Berlin" />,
    );
    await fireEvent.press(screen.getByRole("button", { name: /Details ansehen:/ }));
    expect(screen.getByTestId("rest-check-details")).toBeTruthy();
    const title = screen.getByTestId("check-reference-heading");
    expect(title).toBeVisible();
    expect(screen.getByRole("header", { name: "Kurze Ruhezeit" })).toBeVisible();
    expect(screen.getByText("Gesetz")).toBeVisible();
    expect(screen.getByText("11.–12. November 2026")).toBeTruthy();
    expect(screen.queryByTestId("analysis-detail-summary")).toBeNull();
    expect(screen.getByTestId("rest-check-timeline-card")).toHaveStyle({
      backgroundColor: "#ffffff",
      borderColor: "#e1e7e6",
      borderLeftColor: "#c66b5d",
      borderLeftWidth: 3,
      borderRadius: 24,
    });
    expect(screen.getByRole("button", { name: "Prüfgrundlage", expanded: false })).toBeVisible();
    await fireEvent.press(screen.getByRole("button", { name: "Zurück" }));
    await waitFor(() => expect(screen.queryByTestId("rest-check-details")).toBeNull());
  });
  it("keeps check details read-only and closes without starting editors or sharing", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    const screen = await render(
      <ComplianceIssueContent issue={issue} shifts={duties} timeZone="Europe/Berlin" />,
    );
    await fireEvent.press(screen.getByRole("button", { name: /Details ansehen:/ }));
    expect(screen.getByTestId("rest-check-details")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /bearbeiten|kopieren|teilen|Weitere Aktionen/i }),
    ).toBeNull();
    expect(screen.getByTestId("rest-check-duties-2026-11-11")).toBeTruthy();
    expect(screen.getByTestId("rest-check-duties-2026-11-12")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Zurück" }));
    await waitFor(() => expect(screen.queryByTestId("rest-check-details")).toBeNull());
    expect(router.push).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/check-issue",
        params: { session: expect.any(String) },
      }),
    );
    expect(share).not.toHaveBeenCalled();
  });
  it("shows both actual endpoints and the gap, dates and times without an edit shortcut", async () => {
    const screen = await render(<RestCheckDetails model={model()} />);
    expect(screen.getByTestId("rest-check-duties-2026-11-11")).toBeTruthy();
    expect(screen.getByTestId("rest-check-duties-2026-11-12")).toBeTruthy();
    expect(screen.getByText("21:30")).toBeTruthy();
    expect(screen.getByTestId("check-shift-late").props.accessibilityLabel).toContain(
      "13:18 bis 21:30",
    );
    expect(screen.getByText("06:00")).toBeTruthy();
    expect(screen.getByTestId("check-shift-early").props.accessibilityLabel).toContain(
      "06:00 bis 14:12",
    );
    expect(screen.getByTestId("rest-check-duties-gap")).toHaveProp(
      "accessibilityLabel",
      "Erfasste Ruhezeit, 8 h 30 min",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Prüfgrundlage", expanded: false }));
    expect(screen.getByText("11:00 h")).toBeTruthy();
    expect(screen.getByText("10:00 h")).toBeTruthy();
    expect(screen.getByText("1:30 h unter der verkürzten Ruhezeit.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "So prüft LUNA", expanded: false }));
    expect(screen.getByText("Betriebliche Ausnahmen sind nicht geprüft.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /bearbeiten|kopieren|teilen/i })).toBeNull();
  });

  it("uses the finding's threshold instead of a fixed ten-hour UI limit", () => {
    const changed = restCheckDetailModel(
      { ...issue, facts: { rule: "ARBZG_5_REST_10H", restMinutes: 510, minimumRestMinutes: 540 } },
      duties,
      "Europe/Berlin",
      bundledRuleResolver,
    )!;
    expect(changed.minimumMinutes).toBe(540);
    expect(changed.differenceMinutes).toBe(30);
  });

  it("does not invent a regular-rule value without an available catalog", () => {
    expect(restCheckDetailModel(issue, duties, "Europe/Berlin")?.regularMinutes).toBeNull();
  });

  it("refuses to present stale, missing, overlapping or unsupported evidence as a precise case", () => {
    expect(restCheckDetailModel(issue, duties.slice(0, 1), "Europe/Berlin")).toBeNull();
    expect(
      restCheckDetailModel(
        issue,
        [duties[0], { ...duties[1], startTime: "07:00" }],
        "Europe/Berlin",
      ),
    ).toBeNull();
    expect(
      restCheckDetailModel(
        issue,
        [duties[0], { ...duties[1], date: duties[0].date }],
        "Europe/Berlin",
      ),
    ).toBeNull();
    expect(
      restCheckDetailModel({ ...issue, facts: undefined }, duties, "Europe/Berlin"),
    ).toBeNull();
    expect(
      restCheckDetailModel({ ...issue, kind: "PLANNING" }, duties, "Europe/Berlin"),
    ).toBeNull();
  });

  it("keeps the existing missing-data explanation when the precise view cannot be established", async () => {
    const screen = await render(
      <LegalCheckDetails
        issue={issue}
        title={issue.title}
        missing
        shifts={duties.slice(0, 1)}
        timeZone="Europe/Berlin"
      />,
    );
    expect(screen.queryByTestId("rest-check-details")).toBeNull();
    expect(screen.getByText("Einige zugehörige Dienste sind nicht mehr verfügbar.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /bearbeiten/ })).toBeNull();
  });
});

describe("Jugendarbeitsschutz im Dienstplan-Check", () => {
  const zone = "Europe/Berlin";
  const details = (finding: ComplianceIssue, shifts: ShiftEntry[]) =>
    render(
      <CheckReferenceDetailContext.Provider value={checkReferenceColors(LIGHT_PALETTE)}>
        <LegalCheckDetails
          issue={finding}
          title={finding.title}
          missing={false}
          shifts={shifts}
          timeZone={zone}
        />
      </CheckReferenceDetailContext.Provider>,
    );
  it("uses the youth rest standard and independent method and source cards", async () => {
    const shifts = [
      shift("late", "2026-12-08", "Spät", "12:00", "20:00"),
      shift("early", "2026-12-09", "Früh", "07:00", "15:00"),
    ];
    const finding: ComplianceIssue = {
      ...issue,
      date: shifts[1].date,
      rule: "JARBSCHG_13_REST",
      facts: { rule: "JARBSCHG_13_REST", restMinutes: 660, minimumRestMinutes: 720 },
    };
    const screen = await details(finding, shifts);
    expect(screen.getByText("Gesetz · Jugendarbeitsschutz")).toBeTruthy();
    expect(screen.getByText("12 Stunden wären um 08:00 Uhr erreicht.")).toBeTruthy();
    expect(screen.getByText("1 Std. weniger")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "So prüft LUNA", expanded: false }));
    expect(screen.getByText(/LUNA misst/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Prüfgrundlage", expanded: false }));
    expect(screen.getByRole("link", { name: /§ 13 JArbSchG/ })).toBeTruthy();
    expect(screen.queryByText(/ArbZG|Verkürzt/)).toBeNull();
    expect(
      restCheckDetailModel(
        {
          ...finding,
          facts: { rule: "JARBSCHG_13_REST", restMinutes: 650, minimumRestMinutes: 720 },
        },
        shifts,
        zone,
      ),
    ).toBeNull();
  });
  const week = Array.from({ length: 6 }, (_, i) =>
    shift("id" + i, "2026-12-" + String(7 + i).padStart(2, "0"), "Tag", "08:00", "15:00"),
  );
  const finding: ComplianceIssue = {
    ...issue,
    rule: "JARBSCHG_15_FIVE_DAYS",
    facts: undefined,
    date: week[5].date,
    relatedShiftIds: week.map((d) => d.id),
  };
  it("shows a seven-day strip with an implicit free Sunday", async () => {
    const screen = await details(finding, week);
    expect(screen.getByText("6 Arbeitstage in einer Woche")).toBeTruthy();
    expect(screen.getByText("1 Tag mehr")).toBeTruthy();
    expect(screen.getByText("Du bist von Montag bis Samstag eingeteilt.")).toBeTruthy();
    expect(screen.getByTestId("youth-week-2026-12-13")).toBeTruthy();
    expect(screen.queryByText(/kein Dienst|ohne Dienst|Kalendertag/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Prüfgrundlage", expanded: false }));
    expect(screen.getByRole("link", { name: /§ 15 JArbSchG/ })).toBeTruthy();
  });
  it("counts work past midnight but never invents missing shifts", () => {
    expect(youthComparison(finding, week.slice(1), zone)).toBeUndefined();
    const night = [...week.slice(0, 5), { ...week[5], startTime: "20:00", endTime: "06:00" }];
    expect(youthComparison(finding, night, zone)?.rows[2]).toEqual(["Abweichung", "2 Tage mehr"]);
    expect(youthComparison({ ...finding, rule: "JARBSCHG_8_WEEK" }, night, zone)?.rows[1][1]).toBe(
      "42 Std.",
    );
  });
});
