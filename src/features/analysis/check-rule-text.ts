import type { ComplianceIssue } from "@/domain/types";
import { validComplianceIssueFacts } from "@/domain/compliance-issue-facts";
import { durationComparison } from "./youth-check-presentation";

type Explanation = readonly [rule: string, method: string];
const hours: Explanation = [
  "Die werktägliche Arbeitszeit beträgt regulär höchstens acht Stunden. Bis zu zehn Stunden sind mit entsprechendem Ausgleich möglich.",
  "LUNA vergleicht die erfasste Arbeitszeit nach Abzug der Pausen mit dem Prüfmaßstab.",
];
const pauses: Explanation = [
  "Bei mehr als sechs Stunden Arbeit sind regulär 30 Minuten Pause nötig, bei mehr als neun Stunden 45 Minuten. Einzelne Pausen müssen mindestens 15 Minuten dauern.",
  "LUNA vergleicht die eingetragenen Pausen mit der Arbeitszeit. Eine Unterbrechung zwischen zwei Diensten ist nicht automatisch eine Ruhepause.",
];
const rest: Explanation = [
  "Nach der Arbeit sind regulär elf Stunden ununterbrochene Ruhezeit vorgesehen. Eine Verkürzung ist nur unter bestimmten Voraussetzungen möglich.",
  "LUNA vergleicht das Ende des vorherigen Dienstes mit dem Beginn des nächsten Dienstes.",
];
const replacement: Explanation = [
  "Für Arbeit am Sonntag oder an einem Feiertag, der auf einen Werktag fällt, ist ein Ersatzruhetag vorgesehen.",
  "LUNA sucht im jeweiligen Ausgleichszeitraum nach einem geeigneten Ruhetag.",
];
const gaps: Explanation = [
  "Für eine verlässliche Einordnung müssen Beginn, Ende und Pausen der Dienste zusammenpassen.",
  "LUNA vergleicht die Zeitangaben der betroffenen Einträge.",
];
const youthWeek =
  "LUNA zählt jeden Tag mit Arbeitszeit von Montag bis Sonntag. Ein Nachtdienst kann für zwei Tage zählen.";
const school: Explanation = [
  "Berufsschule und Prüfungen können auf die Arbeitszeit angerechnet werden.",
  "LUNA berücksichtigt die hinterlegten Ausbildungsangaben. Aus einer Dienstbezeichnung allein lässt sich die Anrechnung nicht bestimmen.",
];
const youthRest: Explanation = [
  "Jugendliche brauchen zwischen zwei Arbeitstagen mindestens 12 Stunden ununterbrochene Freizeit.",
  rest[1],
];
const five: Explanation = [
  "Jugendliche dürfen regulär an höchstens fünf Tagen pro Woche arbeiten. Die beiden freien Tage sollen möglichst aufeinanderfolgen.",
  youthWeek,
];
const weekend: Explanation = [
  "Für Wochenenddienste brauchen Jugendliche eine gesetzliche Ausnahme und einen berufsschulfreien Ausgleichstag in derselben Woche.",
  "LUNA prüft, auf welche Wochentage die Arbeitszeit fällt. Ob die Ausnahme für deinen Betrieb gilt, ist gesondert zu klären.",
];
const holiday: Explanation = [
  "Für Jugendliche gelten an Feiertagen besondere Beschäftigungsverbote und Ausgleichsregeln.",
  "LUNA gleicht den Dienst mit dem Feiertagskalender für den hinterlegten Arbeitsort ab.",
];
const rules: Readonly<Record<string, Explanation>> = {
  ARBZG_3_MAX_10H: hours,
  ARBZG_3_OVER_8H: hours,
  ARBZG_4_BREAK: pauses,
  ARBZG_4_INTERRUPTION: pauses,
  ARBZG_4_CONTINUOUS: [
    "Regulär darfst du höchstens sechs Stunden ohne Ruhepause arbeiten.",
    "LUNA prüft, wie lange du am Stück arbeitest. Für eine genaue Einordnung ist die Lage der Pausen entscheidend.",
  ],
  ARBZG_5_REST_10H: rest,
  ARBZG_5_REST_11H: rest,
  ARBZG_6_NIGHT_AVERAGE: [
    "Für Nachtarbeit gelten besondere Ausgleichszeiträume.",
    "LUNA berücksichtigt die erfassten Arbeitszeiten im geprüften Zeitraum.",
  ],
  ARBZG_10_ELIGIBILITY: [
    "Arbeit an Sonn- und Feiertagen setzt eine zulässige Ausnahme voraus.",
    "LUNA vergleicht die Dienstzeiten mit den Sonn- und Feiertagen und den Angaben zum Arbeitsbereich.",
  ],
  ARBZG_11_SUNDAY_REST: replacement,
  ARBZG_11_HOLIDAY_REST: replacement,
  ARBZG_11_REST_CONNECTION: [
    "Der Ruhetag soll sich grundsätzlich direkt an eine Ruhezeit anschließen oder ihr vorausgehen.",
    "LUNA betrachtet die Dienste vor und nach dem Ruhetag.",
  ],
  ARBZG_11_FREE_SUNDAYS: [
    "Im Kalenderjahr müssen grundsätzlich mindestens 15 Sonntage frei bleiben.",
    "LUNA zählt die freien Sonntage im Kalenderjahr.",
  ],
  DATA_DUPLICATE: gaps,
  SHIFT_OVERLAP: gaps,
  TIME_PLAUSIBILITY: gaps,
  JARBSCHG_8_DAILY: [
    "Jugendliche dürfen regulär höchstens acht Stunden am Tag arbeiten.",
    "LUNA zählt die Arbeitszeit pro Kalendertag. Bei einem Dienst über Mitternacht wird die gesamte Pause vorsorglich an beiden Tagen abgezogen.",
  ],
  JARBSCHG_8_WEEK: [
    "Jugendliche dürfen regulär höchstens 40 Stunden in einer Woche arbeiten.",
    "LUNA summiert die Arbeitszeit von Montag bis Sonntag und zieht Pausen ab. Überschneidungen zählen nur einmal.",
  ],
  JARBSCHG_11_BREAK_DURATION: [
    "Bei mehr als 4½ Stunden Arbeit sind mindestens 30 Minuten Pause nötig, bei mehr als sechs Stunden mindestens 60 Minuten.",
    pauses[1],
  ],
  JARBSCHG_11_BREAK_PLACEMENT: [
    "Jugendliche dürfen höchstens 4½ Stunden am Stück arbeiten. Jede Ruhepause muss mindestens 15 Minuten dauern.",
    "LUNA kennt nur die Gesamtdauer der eingetragenen Pausen. Ihre genaue Lage lässt sich damit nicht prüfen.",
  ],
  JARBSCHG_12_SPAN: [
    "Die Schichtzeit darf für Jugendliche regulär höchstens zehn Stunden betragen.",
    "LUNA misst vom ersten Dienstbeginn bis zum letzten Dienstende aller Dienste mit demselben Startdatum.",
  ],
  JARBSCHG_13_REST: youthRest,
  JARBSCHG_15_FIVE_DAYS: five,
  JARBSCHG_14_NIGHT: [
    "Jugendliche dürfen regulär zwischen 6 und 20 Uhr arbeiten.",
    "LUNA vergleicht Beginn und Ende des Dienstes mit diesem Zeitfenster. Ausnahmen hängen unter anderem von Alter, Betrieb und Schulbeginn ab.",
  ],
  JARBSCHG_16_17_WEEKEND: weekend,
  JARBSCHG_17_FREE_SUNDAYS: [
    "Mindestens zwei Sonntage im Monat müssen für Jugendliche frei bleiben.",
    "LUNA zählt die Sonntage im Kalendermonat, an denen du arbeitest. Auch ein Nachtdienst kann in einen Sonntag hineinreichen.",
  ],
  JARBSCHG_18_PROTECTED: [
    "An bestimmten Feiertagen gilt der Schutz auch im Krankenhaus. An Heiligabend und Silvester beginnt er nach 14 Uhr.",
    "LUNA vergleicht die Arbeitszeit mit den besonders geschützten Tagen und Uhrzeiten.",
  ],
  JARBSCHG_18_HOLIDAY: holiday,
  JARBSCHG_HOLIDAY_LOCATION: holiday,
  JARBSCHG_SCHOOL_SCOPE: school,
  "§ 13 JArbSchG": youthRest,
  "§ 15 JArbSchG": five,
  "§ 15 BBiG": school,
  "§§ 18, 63 PflBG": school,
};

export function checkRuleText(issue: ComplianceIssue) {
  const youth = issue.rule.startsWith("JARBSCHG_") || issue.rule.endsWith("JArbSchG");
  const [basis, method] = Object.hasOwn(rules, issue.rule)
    ? rules[issue.rule]
    : youth
      ? /§§? (9|10)\b/.test(issue.rule)
        ? school
        : [
            "Welche Schutzregeln gelten, hängt von Alter, Ausbildung und Art der Tätigkeit ab.",
            "LUNA berücksichtigt die Angaben zur Ausbildung und die erfassten Zeiten. Fehlende Angaben können die Prüfung einschränken.",
          ]
      : [
          "Für die Einordnung sind die hinterlegten Arbeitszeitregeln maßgeblich.",
          "LUNA berücksichtigt die erfassten Zeiten und die Angaben zum Arbeitsverhältnis.",
        ];
  return { basis, method, youth };
}
export function legalComparison(issue: ComplianceIssue) {
  const facts = validComplianceIssueFacts(issue.facts, issue.rule);
  switch (facts?.rule) {
    case "ARBZG_3_MAX_10H":
      return durationComparison(facts.maximumMinutes, facts.netMinutes);
    case "ARBZG_3_OVER_8H":
      return durationComparison(480, facts.netMinutes);
    case "ARBZG_4_BREAK":
      return durationComparison(facts.requiredBreakMinutes, facts.recordedBreakMinutes, true);
    case "ARBZG_5_REST_11H":
      return durationComparison(660, facts.restMinutes, true);
  }
}
