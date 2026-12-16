import { describe, expect, it, jest } from "@jest/globals";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import type { ShiftEntry } from "@/domain/types";
import type { RuleSet, WorkplaceData } from "@/domain/workplace-rules";
import { NativeRouteHost } from "@/features/analysis/check-issue-route.test";
import { CheckListCard } from "@/features/analysis/dashboard-cards";
import { WorkplaceCheckSummary } from "./check-summary";
import { WorkplacePanel } from "./panel";
import { WorkplaceDatabase, WorkplaceDataContext } from "./store";
let mockEntries: ShiftEntry[] = [];
jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftEntries: () => ({ entries: mockEntries }),
  usePflegeShiftProfile: () => ({ profile: { timeZone: "Europe/Berlin" } }),
}));
function setup(seed?: WorkplaceData, written?: (saved: WorkplaceData) => void) {
  let row: { value: string } | null = seed ? { value: JSON.stringify(seed) } : null;
  const db = {
    getFirstAsync: async () => row,
    execAsync: async () => {},
    runAsync: async (_sql: string, _key: string, value: string) => {
      row = { value };
      written?.(JSON.parse(value));
    },
  } as unknown as SQLiteDatabase;
  return function renderPanel(period?: string) {
    return (
      <WorkplaceDatabase.Provider value={db}>
        <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
          <NativeRouteHost>
            {period && seed && (
              <WorkplaceDataContext.Provider value={seed}>
                <WorkplaceCheckSummary period={period}>
                  {(count) => (
                    <CheckListCard
                      workplaceCount={count}
                      counts={{ criticalCount: 0, warningCount: 0, infoCount: 0 }}
                      showPlanning={false}
                      onPress={() => {}}
                    />
                  )}
                </WorkplaceCheckSummary>
              </WorkplaceDataContext.Provider>
            )}
            <WorkplacePanel period={period} />
          </NativeRouteHost>
        </SafeAreaInsetsContext.Provider>
      </WorkplaceDatabase.Provider>
    );
  };
}

describe("Identische Überschriften in Liste und Betriebsregel", () => {
  const agreed = { source: "agreed", onRequest: false } as const;
  const cases: [string, RuleSet][] = [
    ["7 Arbeitstage in einer Woche", { week: { ...agreed, mode: "limit", count: 6 } }],
    ["7 Arbeitstage am Stück", { series: { ...agreed, mode: "limit", count: 6 } }],
    ["Dienst am freien Wochenende", { weekend: { ...agreed, mode: "off" } }],
    ["2 Nachtdienste am Stück", { night: { ...agreed, mode: "limit", count: 1 } }],
    [
      "Erholung nach 2 Nächten",
      { recovery: { ...agreed, mode: "recovery", count: 48, unit: "hours", nights: 2 } },
    ],
    [
      "Zu wenig Ruhezeit",
      { rest: { ...agreed, mode: "rest", minutes: 600, duty: "all", basis: "", compensation: "" } },
    ],
    [
      "Spätdienst vor Frühdienst",
      { switch: { ...agreed, mode: "switch", from: "LATE", to: "EARLY" } },
    ],
    [
      "Dienst länger als vorgesehen",
      {
        duration: {
          ...agreed,
          mode: "duration",
          gross: true,
          minutes: 600,
          duty: "all",
          basis: "",
        },
      },
    ],
  ];
  it.each(cases)("%s", async (title, rules) => {
    mockEntries = [
      ["NIGHT", "21:00", "07:30"],
      ["NIGHT", "21:00", "07:00"],
      ["LATE", "18:00", "21:30"],
      ["EARLY", "07:00", "15:00"],
      ["DAY", "08:00", "16:00"],
      ["DAY", "08:00", "16:00"],
      ["DAY", "08:00", "16:00"],
    ].map(
      ([type, startTime, endTime], i) =>
        ({
          kind: "SHIFT",
          id: String(i),
          date: "2026-12-" + (21 + i),
          type,
          title: "Dienst",
          startTime,
          endTime,
          breakMinutes: 30,
          revision: 1,
          deletedAt: null,
          symbol: "sun",
          color: "#336699",
        }) as ShiftEntry,
    );
    try {
      const panel = setup({
        handled: true,
        exceptions: [],
        history: [{ from: "2026-01-01", rules }],
      });
      const screen = await render(panel("2026-12"));
      const row = await screen.findByLabelText("Details ansehen: " + title);
      expect(within(row).getByText(title)).toBeVisible();
      if (rules.week) expect(row.props.accessibilityValue.text).toBe("21.12.–27.12.2026");
      await fireEvent.press(row);
      expect(
        within(await screen.findByTestId("check-issue-scroll")).getByText(title),
      ).toBeVisible();
      await screen.unmount();
    } finally {
      mockEntries = [];
    }
  });
});

describe("Betriebsregeln beim ersten Dienstplan-Check", () => {
  it("uses a previously saved nine-hour agreement without another confirmation", async () => {
    const panel = setup({
      handled: true,
      exceptions: [],
      history: [
        {
          from: "0001-01-01",
          rules: {
            rest: {
              mode: "rest",
              source: "agreed",
              onRequest: false,
              minutes: 540,
              duty: "regular",
              basis: "",
              compensation: "",
            },
          },
        },
      ],
    });
    const s = await render(panel());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    expect(await s.findByText("Mindestens 9 Stunden · Ausgleich offen")).toBeVisible();
    await fireEvent.press(s.getByText("Ruhezeit zwischen Diensten"));
    expect(s.queryByText(/Erlaubt eure Betriebs- oder Dienstvereinbarung/)).toBeNull();
    await fireEvent.press(s.getByText("Angaben & Ausgleich"));
    expect(s.getByText("Kennst du die Regel zum Ausgleich?")).toBeVisible();
    expect(s.getByText("Wo ist das vereinbart? (falls bekannt)")).toBeVisible();
    expect(s.queryByText("So wird die kürzere Ruhezeit ausgeglichen (falls bekannt)")).toBeNull();
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Änderung speichern"));
    expect(await s.findByText("Mindestens 9 Stunden · Ausgleich offen")).toBeVisible();
    await fireEvent.press(s.getByText("Ruhezeit zwischen Diensten"));
    await fireEvent.press(s.getByText("Verbindlichkeit"));
    expect(s.getByRole("radio", { name: "Verbindlich vereinbart", checked: true })).toBeTruthy();
  });
  it("opens an ordinary weekend finding from either check and returns to the list", async () => {
    mockEntries = ["2026-11-14", "2026-11-21"].map(
      (date) =>
        ({
          kind: "SHIFT",
          id: date,
          date,
          title: "Frühdienst",
          type: "EARLY",
          color: "#336699",
          symbol: "sun",
          startTime: "06:00",
          endTime: "14:00",
          breakMinutes: 30,
          revision: 1,
          deletedAt: null,
        }) as ShiftEntry,
    );
    try {
      const panel = setup({
        handled: true,
        exceptions: [],
        history: [
          {
            from: "2026-01-01",
            rules: {
              weekend: { mode: "alternate", anchor: null, onRequest: false, source: "agreed" },
            },
          },
        ],
      });
      for (const period of ["2026-11", "2026"]) {
        const s = await render(panel(period));
        expect(await s.findByLabelText("Betriebsregeln: 1 Hinweis")).toBeTruthy();
        expect(s.getByLabelText("Dienstplan-Check, 1 Meldung")).toBeTruthy();
        await fireEvent.press(await s.findByText("2 Wochenenden hintereinander mit Dienst"));
        expect(await s.findByText("Einordnung")).toBeVisible();
        expect(s.getByTestId("check-weekend-2026-11-14")).toBeVisible();
        expect(s.getByTestId("check-weekend-2026-11-21")).toBeVisible();
        expect(s.getAllByText("06:00–14:00")).toHaveLength(2);
        await fireEvent.press(s.getByText("Prüfgrundlage"));
        expect(s.getByText("Vereinbart")).toBeVisible();
        expect(s.getByText("Jedes 2. Wochenende frei")).toBeVisible();
        expect(s.getByText("Beide Wochenenden belegt")).toBeVisible();
        expect(s.getByText("1 freies Wochenende fehlt")).toBeVisible();
        expect(s.getByText(/Ohne festes Startdatum/)).toBeVisible();
        expect(s.queryByText(/BT-K|TVöD/)).toBeNull();
        await fireEvent.press(s.getByRole("button", { name: "Zurück" }));
        expect(s.queryByTestId("check-issue-scroll")).toBeNull();
        await s.unmount();
      }
    } finally {
      mockEntries = [];
    }
  });
  it("persists Aus, keeps editing available and reapplies saved rules after Ein", async () => {
    mockEntries = ["2026-11-14", "2026-11-21"].map(
      (date) =>
        ({
          kind: "SHIFT",
          id: date,
          date,
          title: "Frühdienst",
          type: "EARLY",
          color: "#336699",
          symbol: "sun",
          startTime: "06:00",
          endTime: "14:00",
          breakMinutes: 30,
          revision: 1,
          deletedAt: null,
        }) as ShiftEntry,
    );
    try {
      const panel = setup({
        handled: true,
        exceptions: [],
        history: [
          {
            from: "2026-01-01",
            rules: {
              weekend: { mode: "alternate", anchor: null, onRequest: false, source: "agreed" },
            },
          },
        ],
      });
      const label = "Betriebliche Regeln anwenden";
      const first = await render(panel());
      expect((await first.findByLabelText(label)).props.accessibilityState.checked).toBe(true);
      await fireEvent(first.getByLabelText(label), "valueChange", false);
      expect(first.getByLabelText(label).props.accessibilityState.checked).toBe(false);
      await first.unmount();

      const second = await render(panel());
      expect((await second.findByLabelText(label)).props.accessibilityState.checked).toBe(false);
      await fireEvent.press(second.getByText("Regeln bearbeiten"));
      expect(await second.findByText("Deine Betriebsregeln")).toBeVisible();
      expect(second.getByText(/Jedes 2\. Wochenende/)).toBeVisible();
      await second.unmount();

      const check = await render(panel("2026-11"));
      expect(check.queryByText("2 Wochenenden hintereinander mit Dienst")).toBeNull();
      await check.rerender(panel());
      await fireEvent(await check.findByLabelText(label), "valueChange", true);
      expect(check.getByLabelText(label).props.accessibilityState.checked).toBe(true);
      await check.rerender(panel("2026-11"));
      expect(await check.findByText("2 Wochenenden hintereinander mit Dienst")).toBeVisible();
    } finally {
      mockEntries = [];
    }
  });
  it("adjusts a weekly limit in whole days and disables the buttons at the bounds", async () => {
    const s = await render(setup()());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    await fireEvent.press(s.getByText("Arbeitstage pro Woche"));
    expect(s.getByText("Gibt es eine Obergrenze für Arbeitstage pro Woche?")).toBeVisible();
    expect(s.getByText("Zähle die Tage von Montag bis Sonntag.")).toBeVisible();
    await fireEvent.press(s.getByText("Feste Grenze pro Woche"));
    await fireEvent.press(s.getByText("Weiter"));
    expect(s.getByText("Wie viele Tage pro Woche?")).toBeVisible();
    expect(s.getByText("Fest vereinbart")).toBeVisible();
    expect(s.queryByText("Weitere Angaben")).toBeNull();
    await fireEvent.press(s.getByText("Verbindlichkeit"));
    await fireEvent.press(s.getByText("So planen wir üblicherweise"));
    await act(async () => {
      fireGestureHandler(getByGestureTestId("selection-sheet-header-drag"), [
        { state: State.BEGAN, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: 105, velocityY: 0 },
        { state: State.END, translationY: 105, velocityY: 0 },
      ]);
    });
    expect(await s.findByText("Fest vereinbart")).toBeVisible();
    expect(s.queryByTestId("dropdown-modal-content")).toBeNull();
    await fireEvent.press(s.getByLabelText("Anzahl erhöhen"));
    expect(s.getByDisplayValue("1")).toBeVisible();
    expect(s.getByLabelText("Anzahl verringern")).toBeDisabled();
    await fireEvent.changeText(s.getByLabelText("Anzahl Tage"), "6");
    await fireEvent.press(s.getByLabelText("Anzahl erhöhen"));
    expect(s.getByDisplayValue("7")).toBeVisible();
    expect(s.getByLabelText("Anzahl erhöhen")).toBeDisabled();
    await fireEvent.press(s.getByLabelText("Anzahl verringern"));
    expect(s.getByDisplayValue("6")).toBeVisible();
  });
  it("skips once and can later edit a single rule under Mehr", async () => {
    const panel = setup(),
      first = await render(panel("2026-11"));
    expect(await first.findByText("Wie plant ihr eure Dienste?")).toBeVisible();
    await fireEvent.press(first.getByText("Fragen starten"));
    await fireEvent.press(first.getByText("Später"));
    await fireEvent.press(first.getByText("Später fortsetzen"));
    await waitFor(() => expect(first.queryByText("Fragen starten")).toBeNull());
    await first.unmount();
    const s = await render(panel("2026"));
    await s.rerender(panel());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    for (const group of ["Dienstplanung", "Nachtarbeit", "Arbeits- und Ruhezeit"])
      expect(s.getByText(group)).toBeVisible();
    await fireEvent.press(s.getByText("Arbeitstage pro Woche"));
    await fireEvent.press(s.getByText("Pflegebeispiel"));
    await fireEvent.press(await s.findByText("Beispiel als eigene Regel übernehmen"));
    await fireEvent.press(s.getByText("Verbindlichkeit"));
    await fireEvent.press(s.getByText("Verbindlich vereinbart"));
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Änderung speichern"));
    expect(await s.findByText("Ø 5 Tage über 4 Wochen")).toBeVisible();
    await fireEvent.press(s.getByText("Arbeitstage pro Woche"));
    expect(s.getByText(/Einzelne Wochen können mehr Arbeitstage haben/)).toBeVisible();
    await fireEvent.press(s.getByText("Angaben"));
    expect(s.getByText("Höchstens so viele Arbeitstage pro Woche im Schnitt")).toBeVisible();
    expect(s.getByDisplayValue("5")).toBeVisible();
    expect(s.getByDisplayValue("4")).toBeVisible();
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByLabelText("Zurück"));
    expect(s.getAllByText("Noch offen")).toHaveLength(7);
  });
  it("offers short rest as an ordinary answer and requires no legal details", async () => {
    const s = await render(setup()());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    await fireEvent.press(s.getByText("Ruhezeit zwischen Diensten"));
    await fireEvent.press(s.getByText("10 Stunden mit Ausgleich in der Pflege"));
    await fireEvent.press(s.getByText("Weiter"));
    expect(s.queryByText("Wo ist das vereinbart? (falls bekannt)")).toBeNull();
    await fireEvent.press(s.getByText("Verbindlichkeit"));
    await fireEvent.press(s.getByText("So planen wir üblicherweise"));
    await fireEvent.press(s.getByText("Fertig"));
    const allDates = { name: "Gesamter Zeitraum", checked: true };
    await fireEvent.press(s.getByText("Gültigkeit"));
    expect(s.getByRole("radio", allDates)).toBeTruthy();
    expect(s.queryByLabelText("Gültig ab")).toBeNull();
    await fireEvent.press(s.getByText("Fertig"));
    expect(s.queryByText("Weitere Angaben")).toBeNull();
    await fireEvent.press(s.getByText("Änderung speichern"));
    expect(await s.findByText("Mindestens 10 Stunden")).toBeVisible();
    await fireEvent.press(s.getByText("Ruhezeit zwischen Diensten"));
    await fireEvent.press(s.getByText("Gültigkeit"));
    expect(s.getByRole("radio", allDates)).toBeTruthy();
    await fireEvent.press(s.getByText("Fertig"));

    expect(s.getByText("Übliche Planung")).toBeVisible();
  });
  it("keeps existing exceptions, the selected source and hidden rule metadata when editing a limit", async () => {
    const seed: WorkplaceData = {
      handled: true,
      exceptions: ["saved"],
      history: [
        {
          from: "0001-01-01",
          rules: {
            week: { mode: "limit", source: "usual", count: 5, onRequest: true },
            rest: {
              mode: "rest",
              source: "agreed",
              minutes: 540,
              duty: "regular",
              basis: "Vereinbarung",
              compensation: "Alt",
              onRequest: true,
              makeup: { minutes: 720, days: 20 },
              agreementConfirmed: true,
            },
          },
        },
      ],
    };
    const saved = jest.fn();
    const s = await render(setup(seed, saved)());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    expect(s.queryByText(/Tippe auf eine Regel/)).toBeNull();
    expect(s.getByTestId("back-footer-surface")).toBeTruthy();
    await fireEvent.press(s.getByText("Arbeitstage pro Woche"));
    expect(s.getByText("Übliche Planung")).toBeVisible();
    expect(s.queryByText("Weitere Angaben")).toBeNull();
    await fireEvent.press(s.getByLabelText("Anzahl erhöhen"));
    await fireEvent.press(s.getByText("Änderung speichern"));
    await fireEvent.press(s.getByText("Zeiträume ersetzen"));
    expect(await s.findByText("Deine Betriebsregeln")).toBeVisible();
    expect(saved).toHaveBeenLastCalledWith({
      ...seed,
      history: [
        {
          from: "0001-01-01",
          rules: {
            ...seed.history[0]!.rules,
            week: { mode: "limit", source: "usual", count: 6, onRequest: true },
          },
        },
      ],
    });
  });
  it("requires a deliberate choice for a new custom short rest", async () => {
    const s = await render(setup()());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    await fireEvent.press(s.getByText("Ruhezeit zwischen Diensten"));
    await fireEvent.press(s.getByText("Eine andere Ruhezeit"));
    await fireEvent.press(s.getByText("Weiter"));
    await fireEvent.press(s.getByText("Angaben"));
    await fireEvent.changeText(s.getByLabelText("Mindestruhezeit in Stunden"), "11");
    await fireEvent.changeText(s.getByLabelText("Mindestruhezeit in Stunden"), "9");
    await fireEvent.press(s.getByText("Fertig"));
    expect(s.getByText("Auswählen")).toBeVisible();
    await fireEvent.press(s.getByText("Änderung speichern"));
    expect(s.getByText("Wähle die Verbindlichkeit der Regel aus.")).toBeVisible();
    await fireEvent.press(s.getByText("Verbindlichkeit"));
    await fireEvent.press(s.getByText("Verbindlich vereinbart"));
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Angaben & Ausgleich"));
    expect(s.getByText("Kennst du die Regel zum Ausgleich?")).toBeVisible();
  });
  it("keeps dated rules in date mode when editing a history with multiple periods", async () => {
    const s = await render(
      setup({
        handled: true,
        exceptions: [],
        history: [
          {
            from: "0001-01-01",
            rules: { week: { mode: "limit", count: 5, source: "agreed", onRequest: false } },
          },
          {
            from: "2099-02-03",
            rules: { week: { mode: "limit", count: 4, source: "agreed", onRequest: false } },
          },
        ],
      })(),
    );
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    await fireEvent.press(s.getAllByText("Arbeitstage pro Woche")[0]);
    await fireEvent.press(s.getByText("Gültigkeit"));
    expect(s.getByRole("radio", { name: "Ab einem Datum", checked: true })).toBeTruthy();
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Änderung speichern"));
    expect(await s.findByText("Ab 03.02.2099")).toBeVisible();
    await fireEvent.press(s.getAllByText("Arbeitstage pro Woche")[1]);
    await fireEvent.press(s.getByText("Gültigkeit"));
    expect(s.getByRole("radio", { name: "Ab einem Datum", checked: true })).toBeTruthy();
    expect(s.getByLabelText("Gültig ab")).toBeTruthy();
    await fireEvent.press(s.getByText("Gesamter Zeitraum"));
    await fireEvent.press(s.getByLabelText("Schließen"));
    expect(await s.findByText("Ab 03.02.2099")).toBeVisible();
    await fireEvent.press(s.getByText("Gültigkeit"));
    await fireEvent.press(s.getByText("Gesamter Zeitraum"));
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Änderung speichern"));
    expect(s.getByText("Alle Zeiträume ersetzen?")).toBeVisible();
    await fireEvent.press(s.getByText("Abbrechen"));
    await fireEvent.press(s.getByText("Änderung speichern"));
    await fireEvent.press(s.getByText("Zeiträume ersetzen"));
    expect(await s.findByText(/Höchstens 4 Tage/)).toBeVisible();
    expect(s.queryByText("Ab 03.02.2099")).toBeNull();
  });
  it("shows six topics, bypasses recovery for non-night workers and completes into the check", async () => {
    const panel = setup(),
      s = await render(panel("2026-11"));
    await fireEvent.press(await s.findByText("Fragen starten"));
    for (const option of ["Weiß ich nicht", "Keine feste Regel", "Weiß ich nicht"]) {
      await fireEvent.press(s.getByText(option));
      await fireEvent.press(s.getByText("Weiter"));
    }
    await fireEvent.press(s.getByText("Ich arbeite keine Nachtdienste"));
    await fireEvent.press(s.getByText("Weiter"));
    await fireEvent.press(s.getByText("Verbindlichkeit"));
    await fireEvent.press(s.getByText("So planen wir üblicherweise"));
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Übernehmen"));
    expect(await s.findByText("Thema 5 von 6 · Frage 1 von 2")).toBeVisible();
    for (const option of ["Keine betriebliche Sonderregel", "Weiß ich nicht"]) {
      await fireEvent.press(s.getByText(option));
      await fireEvent.press(s.getByText("Weiter"));
    }
    await fireEvent.press(s.getByText("Weiß ich nicht"));
    await fireEvent.press(s.getByText("Zum Dienstplan-Check"));
    await waitFor(() => expect(s.queryByText("Fragen starten")).toBeNull());
    expect(s.queryByText("Deine Betriebsregeln")).toBeNull();
  });
});
describe("Hintergrund der Betriebsregeln", () => {
  it("unterscheidet die aktuelle Nachtgrenze von der Empfehlung und speichert nichts", async () => {
    const written = jest.fn();
    const panel = setup(
      {
        handled: true,
        exceptions: [],
        history: [
          {
            from: "0001-01-01",
            rules: { night: { mode: "limit", count: 4, source: "agreed", onRequest: false } },
          },
        ],
      },
      written,
    );
    const s = await render(panel());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    await fireEvent.press(await s.findByText("Nachtdienste am Stück"));
    await fireEvent.press(s.getByText("Hintergrund"));
    expect(await s.findByText("Nachtdienste in Folge")).toBeVisible();
    expect(s.getByText("max. 3 Nächte")).toBeVisible();
    expect(s.getByText("max. 4 Nächte")).toBeVisible();
    expect(s.getByText("1 Nacht darüber")).toBeVisible();
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.changeText(s.getByLabelText("Anzahl Nächte"), "2");
    await fireEvent.press(s.getByText("Hintergrund"));
    expect(await s.findByText("1 Nacht darunter")).toBeVisible();
    await fireEvent.press(s.getByText("Fertig"));
    expect(s.getByDisplayValue("2")).toBeVisible();
    await fireEvent.changeText(s.getByLabelText("Anzahl Nächte"), "3");
    await fireEvent.press(s.getByText("Hintergrund"));
    expect(await s.findByText("Entspricht der Empfehlung")).toBeVisible();
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.changeText(s.getByLabelText("Anzahl Nächte"), "");
    await fireEvent.press(s.getByText("Hintergrund"));
    expect(await s.findByText("max. 3 Nächte")).toBeVisible();
    expect(s.queryByText("Deine Einstellung")).toBeNull();
    expect(written).not.toHaveBeenCalled();
  });
  it("erklärt die gesetzliche Ruhezeit und den Ausgleich getrennt vom Pflegebeispiel", async () => {
    const s = await render(setup({ handled: true, exceptions: [], history: [] })());
    await fireEvent.press(await s.findByText("Regeln bearbeiten"));
    await fireEvent.press(await s.findByText("Ruhezeit zwischen Diensten"));
    await fireEvent.press(s.getByText("Hintergrund"));
    expect(await s.findByText("Gesetzliche Ruhezeit")).toBeVisible();
    for (const value of [
      "mind. 11 Stunden",
      "mind. 10 Stunden",
      "mind. 12 Stunden",
      "1 Kalendermonat oder 4 Wochen",
    ])
      expect(s.getByText(value)).toBeVisible();
    await fireEvent.press(s.getByText("Fertig"));
    await fireEvent.press(s.getByText("Pflegebeispiel"));
    expect(await s.findByText(/21:00 Uhr.*07:00 Uhr.*10 Stunden/)).toBeVisible();
  });
});
