import type { QuestionId, WorkplaceRule } from "@/domain/workplace-rules";
export interface Topic {
  title: string;
  question: string;
  backgroundTitle: string;
  basis: string;
  detail: string;
  sample: string;
  example: Record<string, string>;
  choices: Record<string, string>;
}
export const topics: Record<QuestionId, Topic> = {
  week: {
    title: "Arbeitstage pro Woche",
    question: "Gibt es bei euch eine Obergrenze für Arbeitstage pro Woche?",
    backgroundTitle: "Grenze oder Durchschnitt?",
    basis:
      "Eine 5-Tage-Woche sagt allein noch nichts über die Höchstzahl in jeder einzelnen Woche aus. Prüfe, ob bei euch eine feste Grenze oder ein Durchschnitt über mehrere Wochen vereinbart ist.",
    detail:
      "LUNA zählt Tage mit Dienstbeginn. Mehrere Dienste am selben Tag zählen als 1 Arbeitstag. Bist du unsicher, wähle „Weiß ich nicht“.",
    sample:
      "Über 4 Wochen gelten im Schnitt höchstens 5 Arbeitstage pro Woche. Bei 6, 4, 5 und 5 Arbeitstagen liegt der Schnitt genau bei 5 Tagen.",
    example: { mode: "average", count: "5", weeks: "4" },
    choices: {
      limit: "Feste Höchstzahl für jede Woche",
      average: "Höchstzahl im Schnitt mehrerer Wochen",
    },
  },
  series: {
    title: "Arbeitstage am Stück",
    question: "Wie viele Tage hintereinander darfst du laut Dienstplan arbeiten?",
    backgroundTitle: "Arbeitstage in Folge",
    basis:
      "LUNA zählt aufeinanderfolgende Kalendertage mit Dienstbeginn. Ein Wochen- oder Monatswechsel unterbricht die Folge nicht.",
    detail:
      "Trage die bei euch vereinbarte Grenze ein. Gibt es keine feste Vorgabe, wähle „Keine feste Regel“.",
    sample:
      "Bei euch sind höchstens 7 Arbeitstage in Folge vereinbart. Arbeitest du von Mittwoch bis Dienstag durch, muss der nächste Mittwoch frei bleiben.",
    example: { mode: "limit", count: "7" },
    choices: { limit: "Es gibt eine feste Obergrenze" },
  },
  weekend: {
    title: "Freie Wochenenden",
    question: "Wie oft hast du ein ganzes Wochenende frei?",
    backgroundTitle: "Freie Wochenenden",
    basis:
      "Ein Wochenende zählt als frei, wenn Samstag und Sonntag frei sind. Für die Monatsauswertung zählt der Sonntag.",
    detail: "2 freie Tage innerhalb von 2 Wochen ergeben nicht automatisch ein freies Wochenende.",
    sample:
      "Bei euch ist jedes 2. Wochenende frei. Endet dein Nachtdienst am Samstagmorgen, zählt dieses Wochenende als gearbeitet.",
    example: { mode: "alternate", anchor: "" },
    choices: {
      alternate: "Jedes 2. Wochenende",
      monthly: "Mindestens eine bestimmte Anzahl im Monat",
      rolling: "Eine feste Anzahl innerhalb mehrerer Wochen",
      off: "Alle Wochenenden sind frei",
    },
  },
  night: {
    title: "Nachtdienste am Stück",
    question: "Wie viele Nachtdienste darfst du hintereinander arbeiten?",
    backgroundTitle: "Nachtdienste in Folge",
    basis:
      "Die Bundesanstalt für Arbeitsschutz und Arbeitsmedizin (BAuA) empfiehlt bei klassischen Schichtsystemen, die Zahl der Nachtdienste in Folge zu begrenzen.",
    detail:
      "Trage die Grenze ein, die bei euch tatsächlich gilt. Die Empfehlung ist keine feste gesetzliche Höchstzahl.",
    sample:
      "Auf deiner Station sind höchstens 4 Nachtdienste in Folge vereinbart. Nach 4 Nächten von Montag bis Donnerstag ist die Grenze erreicht.",
    example: { mode: "limit", count: "4" },
    choices: { limit: "Es gibt eine feste Obergrenze", off: "Ich arbeite keine Nachtdienste" },
  },
  recovery: {
    title: "Erholung nach Nachtblöcken",
    question: "Wie viel freie Zeit ist nach mehreren Nachtdiensten vorgesehen?",
    backgroundTitle: "Erholung nach Nachtdiensten",
    basis:
      "Stunden zählen ab dem Ende des letzten Nachtdienstes. Ein voller freier Kalendertag beginnt dagegen um 00:00 Uhr.",
    detail:
      "Endet der Dienst am Montag um 06:00 Uhr, sind 24 Stunden am Dienstag um 06:00 Uhr vorbei. Der 1. volle freie Tag endet erst um Mitternacht.",
    sample:
      "Nach mindestens 3 Nächten sind bei euch 2 ganze Kalendertage frei. Endet der letzte Dienst am Montagmorgen, bleiben Dienstag und Mittwoch frei.",
    example: { mode: "recovery", nights: "3", count: "2", unit: "days" },
    choices: { recovery: "Erholungszeit eintragen" },
  },
  rest: {
    title: "Ruhezeit zwischen Diensten",
    question: "Welche Ruhezeit gilt zwischen deinen Diensten?",
    backgroundTitle: "Gesetzliche Ruhezeit",
    basis:
      "Zwischen Dienstende und dem nächsten Dienstbeginn gilt grundsätzlich eine ununterbrochene Ruhezeit. In Krankenhäusern und Pflegeeinrichtungen kann sie um bis zu 1 Stunde verkürzt werden.",
    detail:
      "Für jede Verkürzung muss eine andere Ruhezeit innerhalb der Frist auf mindestens 12 Stunden verlängert werden (§ 5 Abs. 1 und 2 ArbZG).",
    sample:
      "Der Spätdienst endet um 21:00 Uhr. Bis zum Frühdienst um 07:00 Uhr bleiben 10 Stunden. Als Ausgleich wird eine andere Ruhezeit innerhalb von 4 Wochen auf mindestens 12 Stunden verlängert.",
    example: {
      mode: "short",
      hours: "10",
      duty: "regular",
      basis: "§ 5 Abs. 2 ArbZG",
      compensation: "Mindestens 12 Stunden innerhalb von 4 Wochen",
    },
    choices: {
      standard: "Gesetzliche Regel · mindestens 11 Stunden",
      short: "Krankenhaus oder Pflegeeinrichtung · verkürzt auf 10 Stunden mit Ausgleich",
      rest: "Bei uns gilt eine andere Ruhezeit",
    },
  },
  switch: {
    title: "Unerwünschte Dienstwechsel",
    question: "Welche Dienstwechsel soll die Planung vermeiden?",
    backgroundTitle: "Betriebliche Planungsregel",
    basis:
      "Bei euch kann ein Wechsel vom Spät- zum Frühdienst unerwünscht sein, auch wenn genug Ruhezeit dazwischenliegt.",
    detail:
      "Wähle die Dienstfolge aus, die bei euch vermieden werden soll. LUNA prüft diese Regel zusätzlich zur Ruhezeit.",
    sample:
      "Dein Spätdienst endet um 20:00 Uhr. Bis zum Frühdienst um 07:00 Uhr liegen 11 Stunden. Eure Planung vermeidet diesen Wechsel trotzdem.",
    example: { mode: "switch", from: "LATE", to: "EARLY" },
    choices: { switch: "Einen bestimmten Wechsel vermeiden" },
  },
  duration: {
    title: "Höchstarbeitszeit",
    question: "Gilt für bestimmte Dienste eine eigene Höchstdauer?",
    backgroundTitle: "Dauer und Pausen",
    basis:
      "Für die gesetzliche Arbeitszeit zählen Ruhepausen nicht mit. Bei der betrieblichen Höchstdauer gibst du an, ob die Pausen enthalten sind.",
    detail:
      "Nach § 3 ArbZG sind bis zu 10 Stunden möglich, wenn der Durchschnitt innerhalb von 6 Kalendermonaten oder 24 Wochen höchstens 8 Stunden pro Werktag beträgt. Für Ausnahmen nach § 7 ArbZG gelten weitere Voraussetzungen.",
    sample:
      "Ein Bereitschaftsdienst von 07:00 bis 19:00 Uhr dauert einschließlich Pausen 12 Stunden. Das ist in diesem Beispiel eure betriebliche Obergrenze.",
    example: { mode: "duration", hours: "12", duty: "standby", gross: "yes" },
    choices: { duration: "Ja, für bestimmte Dienste" },
  },
};
export type Draft = Record<string, string>;
export function draftFor(rule?: WorkplaceRule): Draft {
  if (!rule) return { mode: "" };
  const draft: Draft = Object.fromEntries(
    Object.entries(rule).map(([key, value]) => [key, String(value ?? "")]),
  );
  if (rule.mode === "rest" && rule.makeup) {
    draft.makeupKnown = "yes";
    draft.makeupHours = String(rule.makeup.minutes / 60);
    draft.makeupDays = String(rule.makeup.days);
  }
  if ("minutes" in rule) draft.hours = String(rule.minutes / 60);
  if (
    rule.mode === "rest" &&
    rule.duty === "all" &&
    rule.minutes === 660 &&
    !rule.agreementConfirmed &&
    !rule.basis &&
    !rule.compensation
  )
    draft.mode = "standard";
  if (
    rule.mode === "rest" &&
    rule.minutes === 600 &&
    rule.duty === "regular" &&
    !rule.agreementConfirmed &&
    !rule.makeup &&
    ((!rule.basis && !rule.compensation) ||
      (rule.basis === topics.rest.example.basis &&
        rule.compensation === topics.rest.example.compensation))
  )
    draft.mode = "short";
  if ("gross" in rule) draft.gross = rule.gross ? "yes" : "no";
  return draft;
}
export function isAgreedShortRestDraft(d: Draft) {
  const hours = Number(d.hours?.replace(",", "."));
  return d.mode === "rest" && d.source === "agreed" && hours >= 9 && hours < 11;
}
export function ruleInput(d: Draft): unknown {
  const mode = d.mode === "standard" || d.mode === "short" ? "rest" : d.mode;
  const value = (key: string) => Number((d[key] ?? "").replace(",", "."));
  return {
    ...d,
    mode,
    count: value("count"),
    weeks: value("weeks"),
    minutes:
      d.mode === "standard" ? 660 : d.mode === "short" ? 600 : Math.round(value("hours") * 60),
    nights: value("nights"),
    onRequest: d.onRequest === "true",
    gross: d.gross === "yes",
    anchor: d.anchor?.trim() || null,
    basis: d.basis ?? "",
    compensation: d.compensation ?? "",
    agreementConfirmed: isAgreedShortRestDraft(d) ? true : undefined,
    makeup:
      isAgreedShortRestDraft(d) && d.makeupKnown === "yes"
        ? { minutes: Math.round(value("makeupHours") * 60), days: value("makeupDays") }
        : undefined,
    duty: d.mode === "standard" ? "all" : d.mode === "short" ? "regular" : d.duty,
  };
}
