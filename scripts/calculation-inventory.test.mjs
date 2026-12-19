import { test } from "node:test";
import assert from "node:assert/strict";
import { productionSource, scanRust, scanSource } from "./calculation-inventory.mjs";

test("includes UI call sites and excludes generated code, tests and fixture modules", () => {
  for (const file of ["app/calendar.tsx", "src/features/pay.ts", "src/domain/tariff.ts"])
    assert.ok(productionSource(file));
  for (const file of [
    "app/ui.test.tsx",
    "src/testing/mock.ts",
    "src/a.generated.ts",
    "src/a.d.ts",
    "src/pay-test-fixtures.ts",
    "scripts/pay.ts",
  ])
    assert.equal(productionSource(file), false);
});

test("records imported aliases, namespace access and arithmetic with owner and position", () => {
  const hits = scanSource(
    "src/features/pay.tsx",
    `import { total as sum, type Fact } from "@/engine/pay";
import * as tariff from "../domain/tariff";
import type { Hours } from "@/domain/types";
// 2025 is not a rule.
const netPay = (p: Fact) => Math.round(sum(p) * tariff.rate("2028-04-01"));
const chartWidth = (count: number) => count * 2;
const ui = <View />;`,
  );
  assert.deepEqual(
    hits.map((h) => h.token),
    ["Math.round", "*", "@/engine/pay#total", "src/domain/tariff.rate", "2028-04-01"],
  );
  assert.ok(hits.every((h) => h.owner === "netPay" && h.line === 5));
});

test("an invalid source cannot silently disappear from the inventory", () => {
  assert.throws(() => scanSource("src/pay.ts", "function {"), /Cannot parse/);
});

test("marks compiled Rust data separately from year candidates", () => {
  assert.deepEqual(
    scanRust("src/pay.rs", '// 2024\nlet p=include_str!("annual_rules.json");\nlet y = 2027;'),
    [
      { file: "src/pay.rs", line: 2, kind: "embedded", token: "annual_rules.json" },
      { file: "src/pay.rs", line: 3, kind: "year", token: "2027" },
    ],
  );
});
