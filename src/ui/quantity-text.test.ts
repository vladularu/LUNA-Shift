import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { quantityText } from "./quantity-text";

describe("LUNA · Mengen als Ziffern", () => {
  it.each([
    ["Sieben oder mehr Arbeitstage in Folge", "7 oder mehr Arbeitstage in Folge"],
    ["Unter elf Stunden Ruhezeit", "Unter 11 Stunden Ruhezeit"],
    ["Sechs Stunden ohne Pause", "6 Stunden ohne Pause"],
    ["Nach sechs Wochen Krankheit", "Nach 6 Wochen Krankheit"],
    ["zwei freie Tage innerhalb von zwei Wochen", "2 freie Tage innerhalb von 2 Wochen"],
    ["Jedes zweite Wochenende", "Jedes 2. Wochenende"],
    [
      "innerhalb eines Kalendermonats oder vier Wochen",
      "innerhalb von 1 Kalendermonat oder 4 Wochen",
    ],
    [
      "Eine andere Ruhezeit. Ein Konto. Heilige Drei Könige.",
      "Eine andere Ruhezeit. Ein Konto. Heilige Drei Könige.",
    ],
    [
      "Einsätze am Dienstag, 07:00–15:30 Uhr · 10 % · 1.250,00 €",
      "Einsätze am Dienstag, 07:00–15:30 Uhr · 10 % · 1.250,00 €",
    ],
  ])("%s", (input, output) => {
    expect(quantityText(input)).toBe(output);
    expect(quantityText(output)).toBe(output);
  });
  it("verwendet Ziffern für konkrete Mengen in neuen Oberflächentexten", () => {
    const warnings: string[] = [];
    for (const root of ["app", "src/features", "src/ui"]) {
      for (const path of readdirSync(root, { recursive: true, encoding: "utf8" })) {
        if (!/\.tsx?$/.test(path) || /\.(?:test|spec)\.|__tests__|__fixtures__/.test(path))
          continue;
        const file = join(root, path);
        const source = readFileSync(file, "utf8");
        for (const [index, line] of source.split("\n").entries()) {
          const value = line.trim();
          if (!value || value.startsWith("//") || value.startsWith("*") || value.startsWith("/*"))
            continue;
          if (quantityText(value) !== value) warnings.push(file + ":" + (index + 1) + " " + value);
        }
      }
    }
    expect(warnings).toEqual([]);
  });
});
