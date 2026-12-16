import { quantityText } from "@/ui/quantity-text";
import { Temporal } from "@js-temporal/polyfill";
import type { ComparisonRows } from "./check-comparison-rows";
import { checkPeriodLabel } from "./check-period-label";
import type { TariffComplianceEvidence } from "@/domain/tariff-compliance";
import {
  TARIFF_SCOPE_SOURCE,
  TARIFF_TIME_POLICIES,
  TARIFF_WEEKLY_CHECK_ASSUMPTION,
} from "@/domain/tariff-time-policy";

export interface TariffCheckPresentation {
  readonly title: string;
  readonly comparison?: { rows: ComparisonRows; detail: string; preview: string };
  readonly summary: string;
  readonly limitation: string;
  readonly status: "observation" | "planned" | "unavailable" | "deviation";
  readonly constraints: readonly string[];
  readonly originalRequirements: readonly string[];
  readonly originalDescription?: string;
}

const regularWork = "Die Wochenprüfung berücksichtigt alle zugehörigen Dienste.";
const scope =
  "Ob die Regel für dich gilt, lässt sich aus deinen gespeicherten Tarifangaben nicht sicher erkennen.";
const fortnight =
  "Verglichen werden die gezeigten 2 Wochen. Ein abweichender betrieblicher Bezugszeitraum kann die Einordnung ändern.";
const regularSundays =
  "In deinem Arbeitsmodell ist Sonn- und Feiertagsarbeit noch nicht hinterlegt.";
const mixed = "Innerhalb des Zeitraums ändert sich die Tarifzuordnung oder eine Prüfgrundlage.";
const insufficient = "Die vorhandenen Angaben reichen für diese Tarifprüfung nicht aus.";
const coverageRequirement =
  "Die Tarifregeln sind für diesen Zeitraum noch nicht in dieser Prüffassung geprüft.";
const translations = new Map<string, readonly string[]>([
  [TARIFF_WEEKLY_CHECK_ASSUMPTION, []],
  [coverageRequirement, ["Für diesen Zeitraum sind die Tarifregeln in LUNA noch nicht geprüft."]],
  [
    "Wähle eine eindeutige Tarifgrundlage für diesen Zeitraum.",
    ["Die Tarifzuordnung für diesen Zeitraum ist widersprüchlich."],
  ],
  [
    "Die Arbeitszeit-Tarifgrundlage wird noch geladen.",
    ["Die Tarifdaten für diesen Zeitraum werden noch geladen."],
  ],
  [
    "Die Arbeitszeit-Tarifgrundlage konnte nicht geladen werden. Bitte prüfe die Arbeitszeitdaten.",
    ["Die Tarifdaten für diesen Zeitraum konnten nicht geladen werden."],
  ],
  [
    "Für die bereitgestellten Arbeitszeitdaten ist kein Tarifzeitraum verfügbar.",
    ["Die gespeicherten Tarifdaten decken diesen Zeitraum nicht ab."],
  ],
  [
    "Die erfassten Dienste liegen außerhalb des hinterlegten Beschäftigungszeitraums.",
    ["Die Dienste liegen außerhalb des gespeicherten Beschäftigungszeitraums."],
  ],
  [
    "Die vorhandenen Arbeitszeit-Tarifzeiträume decken dieses Datum nicht ab.",
    ["Die gespeicherten Tarifzeiträume decken diesen Zeitraum nicht ab."],
  ],
  [
    "Mehrere Arbeitszeit-Tarifzeiträume gelten zugleich. Die Zuordnung ist zu klären.",
    ["Mehrere Tarifzeiträume überschneiden sich hier."],
  ],
  ["Die Tarifzuordnung ist für diesen Zeitraum nicht hinreichend bestimmt.", [insufficient]],
  [
    "Der Beschäftigtentarif des Ausbildenden ist noch zu bestätigen.",
    ["Der Beschäftigtentarif des ausbildenden Betriebs ist nicht bekannt."],
  ],
  [
    "Der Geltungsbereich wurde in den Arbeitszeitdaten ausgeschlossen; die Tarifzuordnung ist zu klären.",
    ["Diese Tarifregel ist in den Arbeitszeitdaten für deinen Bereich ausgeschlossen."],
  ],
  [
    "Alter, Schulzeiten und der Beschäftigtentarif des Ausbildenden sind für die Ausbildungsprüfung zu bestätigen.",
    [
      "Bei Auszubildenden hängt die Anwendung zusätzlich von Alter, Schulzeiten und dem Beschäftigtentarif des Betriebs ab.",
    ],
  ],
  [
    "Die Zuordnung zum Krankenpflegedienst im Justizvollzug und der abschließende ÄTV-25-Abgleich bleiben zu prüfen.",
    [
      "Diese TV-H-Sonderregel betrifft den Krankenpflegedienst des Justizvollzugs.",
      "Der Abgleich späterer Tarifänderungen ist noch nicht abgeschlossen.",
    ],
  ],
  [
    "Die Zuordnung des tariflichen Zweiwochen-Bezugszeitraums ist zu bestätigen; dieses Fenster ist ein Beobachtungszeitraum.",
    [fortnight],
  ],
  [
    "Prüfe, ob regelmäßig Sonn- und Feiertagsarbeit im Sinne der Tarifregel geleistet wird. Die Zulässigkeit von Sonntagsarbeit allein bestätigt diese Regelmäßigkeit nicht.",
    [regularSundays],
  ],
  ["Leere Kalendertage sind kein Nachweis tatsächlich arbeitsfreier Tage.", []],
  ["Der persönliche Geltungsbereich dieser Tarifregel ist zu bestätigen.", [scope]],
  ["Der persönliche Geltungsbereich der gewählten Tarifregel ist zu bestätigen.", [scope]],
  ["Ein Tarifwechsel innerhalb des Beobachtungszeitraums muss gesondert geprüft werden.", [mixed]],
  [
    "Innerhalb dieser Woche ändert sich die Tarifzuordnung oder eine Prüfgrundlage. Die Teilzeiträume sind getrennt zu beurteilen.",
    [mixed],
  ],
  [
    "Prüfe, welche erfassten Tätigkeiten regelmäßige Arbeitszeit und welche zusätzliche Arbeit sind.",
    [regularWork],
  ],
  [
    "Bestätige den Zeitraum für den Fünftagedurchschnitt und die notwendigen betrieblichen Gründe für eine Sechstagewoche.",
    [
      "Für den Schnitt von 5 Arbeitstagen zählt auch der betriebliche Ausgleichszeitraum.",
      "Betriebliche Gründe für einen 6. Arbeitstag sind nicht automatisch belegt.",
    ],
  ],
  [
    "Die notwendigen betrieblichen oder dienstlichen Gründe für einen sechsten Tag sind zu prüfen.",
    ["Betriebliche Gründe für einen 6. Arbeitstag sind nicht automatisch belegt."],
  ],
  [
    "Die dringenden betrieblichen oder dienstlichen Gründe für einen sechsten Tag sind zu prüfen.",
    ["Dringende betriebliche Gründe für einen 6. Arbeitstag sind nicht automatisch belegt."],
  ],
]);
const unavailableCauses = new Set([
  coverageRequirement,
  "Wähle eine eindeutige Tarifgrundlage für diesen Zeitraum.",
  "Die Arbeitszeit-Tarifgrundlage wird noch geladen.",
  "Die Arbeitszeit-Tarifgrundlage konnte nicht geladen werden. Bitte prüfe die Arbeitszeitdaten.",
  "Für die bereitgestellten Arbeitszeitdaten ist kein Tarifzeitraum verfügbar.",
  "Die erfassten Dienste liegen außerhalb des hinterlegten Beschäftigungszeitraums.",
  "Die vorhandenen Arbeitszeit-Tarifzeiträume decken dieses Datum nicht ab.",
  "Mehrere Arbeitszeit-Tarifzeiträume gelten zugleich. Die Zuordnung ist zu klären.",
  "Die Tarifzuordnung ist für diesen Zeitraum nicht hinreichend bestimmt.",
  "Der Beschäftigtentarif des Ausbildenden ist noch zu bestätigen.",
  "Der Geltungsbereich wurde in den Arbeitszeitdaten ausgeschlossen; die Tarifzuordnung ist zu klären.",
]);

/** UI wording only: preserve every rule, raw status, source and recorded value. */
export function tariffCheckPresentation(
  evidence: TariffComplianceEvidence,
  title: string,
  description: string,
): TariffCheckPresentation {
  const sunday = evidence.ruleId === "TARIFF_FREE_SUNDAY";
  const week = evidence.ruleId === "TARIFF_WEEK_DAYS";
  const freeDays = evidence.ruleId === "TARIFF_FREE_DAYS";
  const unavailable =
    evidence.status === "UNAVAILABLE" ||
    evidence.ruleId === "TARIFF_SCOPE" ||
    evidence.source.url === TARIFF_SCOPE_SOURCE.url;
  const planned = evidence.status === "PENDING";
  const count =
    Number.isSafeInteger(evidence.count) &&
    evidence.count! > 0 &&
    evidence.count! <= (week ? 7 : 14)
      ? evidence.count
      : undefined;
  const constraints = [
    ...new Set([
      ...evidence.requirements.flatMap((requirement) => translations.get(requirement) ?? []),
    ]),
  ].filter(
    (constraint) =>
      // Show only conditions relevant to this finding. Selected tariffs are the
      // working basis; genuine scope gaps have their own unavailable result.
      (unavailable || constraint !== scope) &&
      !(!unavailable && (sunday || freeDays) && constraint === fortnight) &&
      !(week && constraint === regularWork),
  );
  const originalRequirements = evidence.requirements.filter(
    (requirement) => !translations.has(requirement),
  );
  const generated = [
    "An beiden Sonntagen des Beobachtungszeitraums sind Tätigkeiten erfasst. Prüfe die tarifliche Sollvorgabe zur Lage eines freien Tages am Sonntag.",
    count + " Tage mit Dienstbeginn in einer Kalenderwoche. " + TARIFF_WEEKLY_CHECK_ASSUMPTION,
    "Im Beobachtungszeitraum lassen die erfassten Tätigkeiten keinen möglichen zusammenhängenden Zweitageblock übrig. " +
      evidence.ruleText,
    "Im Beobachtungszeitraum liegen Tätigkeiten an " +
      count +
      " von 14 Kalendertagen. " +
      evidence.ruleText,
    evidence.ruleText,
  ];
  const originalDescription =
    description.trim() && (unavailable || !generated.includes(description.trim()))
      ? description
      : undefined;
  if (unavailable)
    return {
      title: "Tarifprüfung eingeschränkt",
      summary:
        translations.get(
          evidence.requirements.find((requirement) => unavailableCauses.has(requirement)) ?? "",
        )?.[0] ?? insufficient,
      limitation: "Gesetzliche Prüfungen bleiben davon unabhängig.",
      status: "unavailable",
      constraints,
      originalRequirements,
      originalDescription,
    };
  const comparison = tariffComparison(evidence);
  const shortTitle =
    sunday && count === 2
      ? comparison
        ? "Dienst an beiden Sonntagen"
        : "2 Sonntage hintereinander mit Dienst"
      : week && count
        ? comparison
          ? "7 Diensttage in einer Woche"
          : `${count} Diensttage in einer Kalenderwoche`
        : freeDays && count
          ? `${count} Tage mit Dienst in 2 Wochen`
          : title.trim() || "Tarifhinweis";
  const averageFive = evidence.source.url === TARIFF_TIME_POLICIES.TVUK.source.url;
  const summary = sunday
    ? (constraints.includes(regularSundays)
        ? "Bei regelmäßiger Sonn- und Feiertagsarbeit sind in 2 Wochen 2 freie Tage vorgesehen. "
        : "In 2 Wochen sind 2 freie Tage vorgesehen. ") +
      "Davon soll 1 Tag auf einen Sonntag fallen."
    : week
      ? `Der Tarif sieht ${averageFive ? "durchschnittlich " : ""}5 Arbeitstage vor, bei betrieblichen Gründen auch 6 Arbeitstage.`
      : freeDays
        ? `Bei regelmäßiger Sonn- und Feiertagsarbeit sind in 2 Wochen 2 ${averageFive ? "zusammenhängende " : ""}freie Tage vorgesehen.`
        : "Für diesen Zeitraum ist ein Tarifhinweis hinterlegt.";
  const limitation =
    sunday || freeDays
      ? fortnight
      : week
        ? quantityText(TARIFF_WEEKLY_CHECK_ASSUMPTION)
        : "Für eine genauere Aussage reichen die verfügbaren Tarifangaben nicht aus.";
  return {
    title: shortTitle,
    comparison,
    summary,
    limitation,
    status: planned ? "planned" : evidence.status === "DEVIATION" ? "deviation" : "observation",
    constraints,
    originalRequirements,
    originalDescription,
  };
}

export function tariffCheckCalendar(evidence: TariffComplianceEvidence) {
  const recorded = [...new Set(evidence.recordedDates ?? [])].sort();
  const sunday = evidence.ruleId === "TARIFF_FREE_SUNDAY";
  let dates: string[];
  try {
    const from = Temporal.PlainDate.from(evidence.period.from),
      until = Temporal.PlainDate.from(evidence.period.until);
    if (!recorded.length || recorded.length !== evidence.count) return null;
    if (
      recorded.some(
        (date) =>
          date < from.toString() ||
          date > until.toString() ||
          Temporal.PlainDate.from(date).toString() !== date,
      )
    )
      return null;
    if (sunday) {
      if (
        recorded.length !== 2 ||
        recorded.some((date) => Temporal.PlainDate.from(date).dayOfWeek !== 7)
      )
        return null;
      dates = recorded;
    } else {
      const count = until.since(from).days + 1;
      if (from.dayOfWeek !== 1 || ![7, 14].includes(count)) return null;
      dates = Array.from({ length: count }, (_, offset) => from.add({ days: offset }).toString());
    }
  } catch {
    return null;
  }
  return { recorded, sunday, dates };
}

export function tariffDayLabel(date: string) {
  return checkPeriodLabel(date, date).replace(/ [0-9]{4}$/, "");
}

function tariffComparison(e: TariffComplianceEvidence): TariffCheckPresentation["comparison"] {
  const calendar = tariffCheckCalendar(e);
  if (!calendar) return;
  const { recorded, dates } = calendar;
  if (calendar.sunday) {
    const [first, second] = recorded;
    const start = Temporal.PlainDate.from(e.period.from);
    if (
      start.dayOfWeek !== 1 ||
      start.add({ days: 6 }).toString() !== first ||
      start.add({ days: 13 }).toString() !== second ||
      second !== e.period.until
    )
      return;
    const label =
      first.slice(0, 7) === second.slice(0, 7)
        ? Temporal.PlainDate.from(first).day + "."
        : first.slice(0, 4) === second.slice(0, 4)
          ? tariffDayLabel(first)
          : checkPeriodLabel(first, first);
    return {
      rows: [
        ["Tarifliches Ziel", "1 freier Sonntag"],
        ["Eingeplant", "Beide mit Dienst"],
        ["Freie Sonntage", "0 von 2"],
      ],
      preview:
        label +
        " und " +
        (first.slice(0, 4) === second.slice(0, 4)
          ? tariffDayLabel(second)
          : checkPeriodLabel(second, second)),
      detail: "An beiden Sonntagen bist du im Dienst.",
    };
  }
  const tvuk = e.source.url === TARIFF_TIME_POLICIES.TVUK.source.url;
  if (
    e.ruleId === "TARIFF_WEEK_DAYS" &&
    dates.length === 7 &&
    recorded.length === 7 &&
    e.limit === 6
  ) {
    return {
      rows: [
        ["Prüfmaßstab", "6 Tage"],
        ["Eingeplant", "7 Tage"],
        ["Abweichung", "1 Tag mehr"],
      ],
      detail: "Du bist an allen 7 Tagen dieser Woche eingeteilt.",
      preview: "Prüfmaßstab 6 Tage · 1 Tag mehr",
    };
  }
  if (e.ruleId === "TARIFF_FREE_DAYS" && dates.length === 14) {
    const empty = dates.length - recorded.length;
    const consecutive = dates.some(
      (date, i) => i > 0 && !recorded.includes(date) && !recorded.includes(dates[i - 1]),
    );
    if (empty >= 2 && (!tvuk || consecutive)) return;
    return {
      rows: [
        ["Tarifliches Ziel", tvuk ? "2 freie Tage am Stück" : "2 freie Tage"],
        ["Mit Dienst", recorded.length + " von 14 Tagen"],
        ["Freie Tage", String(empty)],
      ],
      detail:
        tvuk && empty >= 2
          ? "Deine freien Tage liegen nicht direkt hintereinander."
          : empty
            ? "In diesen 2 Wochen hast du nur 1 freien Tag."
            : "Du bist an allen 14 Tagen eingeteilt.",
      preview: tvuk
        ? "Keine 2 Tage am Stück ohne Dienst"
        : empty === 0
          ? "An allen 14 Tagen ist Dienst eingetragen"
          : "Nur 1 freier Tag",
    };
  }
}
