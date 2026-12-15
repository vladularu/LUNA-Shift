import type { WorkplaceComparison } from "@/engine/workplace-check";

const quantity = (n: number, singular: string, plural: string) =>
  n.toLocaleString("de-DE", { maximumFractionDigits: 8 }) + " " + (n === 1 ? singular : plural);
const days = (n: number) => quantity(n, "Tag", "Tage");
const nights = (n: number) => quantity(n, "Nacht", "Nächte");
const weekends = (n: number) => quantity(n, "Wochenende", "Wochenenden");
const workdays = (n: number) => quantity(n, "Arbeitstag", "Arbeitstage");
const minutes = (n: number) => {
  const value = Math.round(n);
  const hours = Math.floor(value / 60);
  return [hours ? hours + " Std." : "", value % 60 || !hours ? (value % 60) + " Min." : ""]
    .filter(Boolean)
    .join(" ");
};
const dutyScope = {
  all: "alle Dienstarten",
  regular: "reguläre Dienste",
  standby: "Bereitschaftsdienste",
  callout: "einzelne Einsätze in Rufbereitschaft",
};
const shifts = { EARLY: "Frühdienst", LATE: "Spätdienst", NIGHT: "Nachtdienst" };
const weekendBasis = "Ein Wochenende ist frei, wenn Samstag und Sonntag frei sind.";
export interface ComparisonText {
  title: string;
  target: string;
  planned: string;
  difference: string;
  explanation: string;
  basis: string[];
}
export function comparisonText(c: WorkplaceComparison): ComparisonText {
  const source = c.rule.source === "agreed" ? "vereinbart" : "bei euch üblich";
  switch (c.topic) {
    case "week": {
      const { rule, days: count } = c;
      if (rule.mode === "average") {
        const weeks = quantity(rule.weeks, "Woche", "Wochen");
        const limit = Math.floor(rule.count * rule.weeks);
        return {
          title: workdays(count) + " in " + weeks,
          target: "Ø " + days(rule.count) + " pro Woche",
          planned: days(count) + " in " + weeks,
          difference: days(count - limit) + " mehr",
          explanation:
            "Für diesen Zeitraum hast du insgesamt höchstens " + workdays(limit) + " vorgesehen.",
          basis: [
            "Du hast im Durchschnitt höchstens " + workdays(rule.count) + " pro Woche hinterlegt.",
            "LUNA zählt die Tage mit Dienstbeginn ab dem ersten angezeigten Montag. Für die Grenze zählt der gesamte Zeitraum von " +
              weeks +
              ".",
          ],
        };
      }
      const extra = count - rule.count;
      return {
        title: workdays(count) + " in einer Woche",
        target: days(rule.count) + " pro Woche",
        planned: days(count),
        difference: days(extra) + " mehr",
        explanation:
          "In dieser Woche " +
          (extra === 1 ? "ist ein Arbeitstag" : "sind " + workdays(extra)) +
          " mehr eingeplant als " +
          source +
          ".",
        basis: [
          "Du hast höchstens " + workdays(rule.count) + " pro Woche hinterlegt.",
          "LUNA zählt jeden Tag mit Dienstbeginn einmal. Die Woche beginnt am Montag und endet am Sonntag.",
        ],
      };
    }
    case "series": {
      const extra = c.days - c.rule.count;
      return {
        title: workdays(c.days) + " am Stück",
        target: "Höchstens " + days(c.rule.count),
        planned: days(c.days),
        difference: days(extra) + " mehr",
        explanation:
          "Du hast " +
          workdays(c.days) +
          " hintereinander eingeplant. Das " +
          (extra === 1 ? "ist ein Tag" : "sind " + days(extra)) +
          " mehr als " +
          source +
          ".",
        basis: [
          "Du hast höchstens " + workdays(c.rule.count) + " am Stück hinterlegt.",
          "LUNA zählt aufeinanderfolgende Tage mit Dienstbeginn auch über Wochen- und Monatsgrenzen hinweg.",
        ],
      };
    }
    case "night": {
      const off = c.rule.mode === "off";
      const limit = c.rule.mode === "limit" ? c.rule.count : 0;
      const actual = quantity(c.nights, "Nachtdienst", "Nachtdienste");
      return {
        title: actual + (c.nights > 1 ? " am Stück" : ""),
        target: off ? "Keine Nachtdienste" : "Höchstens " + nights(limit),
        planned: nights(c.nights),
        difference: nights(c.nights - limit) + " mehr",
        explanation: off
          ? "Für dich sind keine Nachtdienste vorgesehen."
          : "Die Nachtserie ist länger als " + source + ".",
        basis: [
          off
            ? "Du hast angegeben, dass du keine Nachtdienste übernehmen sollst."
            : "Du hast höchstens " + nights(limit) + " am Stück hinterlegt.",
          "LUNA zählt aufeinanderfolgende Tage mit eingetragenem Nachtdienst.",
        ],
      };
    }
    case "recovery": {
      const full = c.rule.unit === "days";
      const format = (n: number) =>
        full ? quantity(n, "voller Tag", "volle Tage") : minutes(n * 60);
      const after = "nach " + quantity(c.nights, "Nacht", "Nächten");
      const overlaps = c.free < 0;
      return {
        title: "Erholung " + after,
        target: "Mindestens " + format(c.rule.count),
        planned: overlaps ? "Dienste überschneiden sich" : format(c.free),
        difference: overlaps
          ? minutes(-c.free * 60) + " Überschneidung"
          : format(c.rule.count - c.free) + " zu wenig",
        explanation: overlaps
          ? "Der nächste Dienst beginnt vor dem Ende des Nachtdienstes."
          : "Nach dem Nachtblock bleibt weniger Zeit bis zum nächsten Dienst als " + source + ".",
        basis: [
          "Ab " +
            quantity(c.rule.nights, "Nacht", "Nächten") +
            " am Stück hast du mindestens " +
            format(c.rule.count) +
            " frei vorgesehen.",
          full
            ? "LUNA zählt nur ganze freie Kalendertage zwischen dem Ende des letzten Nachtdienstes und dem nächsten Dienst."
            : "LUNA zählt die Zeit vom Ende des letzten Nachtdienstes bis zum Beginn des nächsten Dienstes.",
        ],
      };
    }
    case "duration": {
      const pauses = c.rule.gross ? "mit Pausen" : "ohne Pausen";
      return {
        title: "Dienst länger als vorgesehen",
        target: "Höchstens " + minutes(c.rule.minutes),
        planned: minutes(c.minutes),
        difference: minutes(c.minutes - c.rule.minutes) + " mehr",
        explanation: "Der Dienst dauert " + pauses + " länger als " + source + ".",
        basis: [
          "Du hast für " +
            dutyScope[c.rule.duty] +
            " höchstens " +
            minutes(c.rule.minutes) +
            " hinterlegt.",
          c.rule.gross
            ? "LUNA zählt die Dienstzeit einschließlich der Pausen."
            : "LUNA zieht die eingetragenen Pausen von der Dienstzeit ab.",
          ...(c.rule.basis ? [c.rule.basis] : []),
        ],
      };
    }
    case "rest": {
      return {
        title: "Zu wenig Ruhezeit",
        target: "Mindestens " + minutes(c.rule.minutes),
        planned: minutes(c.minutes),
        difference: minutes(c.rule.minutes - c.minutes) + " weniger",
        explanation: "Zwischen den Diensten liegt weniger Ruhezeit als " + source + ".",
        basis: [
          "Du hast für " +
            dutyScope[c.rule.duty] +
            " mindestens " +
            minutes(c.rule.minutes) +
            " Ruhezeit hinterlegt.",
          "LUNA zählt die Zeit vom Ende des ersten Dienstes bis zum Beginn des nächsten Dienstes.",
          ...(c.rule.basis ? [c.rule.basis] : []),
          ...(c.rule.compensation ? ["Ausgleich: " + c.rule.compensation] : []),
        ],
      };
    }
    case "switch": {
      const from = shifts[c.rule.from],
        to = shifts[c.rule.to];
      return {
        title: from + " vor " + to,
        target: "Wechsel vermeiden",
        planned: from + " → " + to,
        difference: "Wechsel eingeplant",
        explanation: "Auf den " + from + " folgt ein " + to + ".",
        basis: [
          "Du hast diesen Dienstwechsel als unerwünscht hinterlegt.",
          "LUNA prüft den unmittelbar folgenden Dienst, wenn er am selben oder am nächsten Kalendertag nach Dienstende beginnt.",
        ],
      };
    }
    case "weekend": {
      const { rule } = c;
      if (rule.mode === "monthly" || rule.mode === "rolling") {
        const period =
          rule.mode === "monthly" ? "im Monat" : "in " + quantity(rule.weeks, "Woche", "Wochen");
        return {
          title: "Zu wenige freie Wochenenden",
          target: quantity(rule.count, "freies Wochenende", "freie Wochenenden") + " " + period,
          planned: "Höchstens " + weekends(c.possibleFree) + " frei",
          difference: weekends(rule.count - c.possibleFree) + " zu wenig",
          explanation:
            "Schon mit den gezeigten Diensten bleiben weniger Wochenenden frei als " + source + ".",
          basis: [
            weekendBasis,
            rule.mode === "monthly"
              ? "Der Sonntag bestimmt, zu welchem Kalendermonat das Wochenende gehört."
              : "LUNA berücksichtigt das angezeigte letzte Wochenende und die davorliegenden Wochenenden im Prüfzeitraum.",
          ],
        };
      }
      const pair = rule.mode === "alternate" && !rule.anchor;
      return {
        title: pair ? "Zwei Wochenenden hintereinander mit Dienst" : "Dienst am freien Wochenende",
        target: rule.mode === "off" ? "Alle Wochenenden frei" : "Jedes zweite Wochenende frei",
        planned: pair ? "Beide Wochenenden belegt" : "Wochenende belegt",
        difference: "1 freies Wochenende fehlt",
        explanation: pair
          ? "An beiden Wochenenden ist ein Dienst eingeplant."
          : "Dieses Wochenende sollte frei bleiben.",
        basis: [
          weekendBasis,
          rule.mode === "off"
            ? "Du hast alle Wochenenden als frei hinterlegt."
            : pair
              ? "Ohne festes Startdatum vergleicht LUNA jeweils zwei aufeinanderfolgende Wochenenden."
              : "Ab dem " +
                rule.anchor?.split("-").reverse().join(".") +
                " ist jedes zweite Wochenende als frei vorgesehen.",
        ],
      };
    }
  }
}
