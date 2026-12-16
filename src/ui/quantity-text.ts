// Only for generated German explanations, including messages from older iOS builds.
// Never apply to user input, source quotations, saved data or calculation keys.
const numbers: Readonly<Record<string, number>> = {
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwölf: 12,
  dreizehn: 13,
  vierzehn: 14,
  fünfzehn: 15,
  sechzehn: 16,
  siebzehn: 17,
  achtzehn: 18,
  neunzehn: 19,
  zwanzig: 20,
  einundzwanzig: 21,
  vierundzwanzig: 24,
  achtundzwanzig: 28,
  dreißig: 30,
  vierzig: 40,
  fünfzig: 50,
  sechzig: 60,
  siebzig: 70,
  achtzig: 80,
  neunzig: 90,
};
const units = new RegExp(
  String.raw`\b(?:${Object.keys(numbers).join("|")})\b(?=\s+(?:(?:oder mehr|freie[nr]?|arbeitsfreie[nr]?|ganze[nr]?|volle[nr]?|weitere[nr]?|aufeinanderfolgende[nr]?|zusammenhängende[nr]?|vollständig freie[nr]?|arbeitszeitrelevante[nr]?)\s+)?(?:Sekunden|Minuten|Stunden|(?:Arbeits|Kalender|Werk|Dienst|Sonn|Feier)?Tagen?|Wochen(?:enden)?|(?:Kalender)?Monaten?|Jahren?|Diensten?|Nachtdiensten?|Nächten?|Einträge|Prozent|Euro|Zeichen|Seiten|Fragen|Schichten|Nachtschichten)\b)`,
  "gi",
);

export function quantityText(text: string): string {
  return text
    .replace(/\b([Ee])ine Stunde(?= (?:mehr|weniger|länger|kürzer|früher|später)\b)/g, "1 Stunde")
    .replace(/\b([Ee])ine[nm]? (freien Tag|Tag|Sonntag)(?= (?:mehr|weniger|frei)\b)/g, "1 $2")
    .replace(/\bsechsten Arbeitstag\b/g, "6. Arbeitstag")
    .replace(units, (word) => String(numbers[word.toLowerCase()]))
    .replace(/\b([Jj]edes) zweite Wochenende\b/g, "$1 2. Wochenende")
    .replace(/\b([Ii]nnerhalb) eines Kalendermonats\b/g, "$1 von 1 Kalendermonat")
    .replace(/\b([Ii]nnerhalb) eines Monats\b/g, "$1 von 1 Monat")
    .replace(/\b([Nn]ach) einem Monat\b/g, "$1 1 Monat")
    .replace(/\b([Uu]m|[Bb]is zu|[Mm]indestens|[Hh]öchstens) eine Stunde\b/g, "$1 1 Stunde");
}
