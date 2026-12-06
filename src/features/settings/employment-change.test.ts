import { describe, expect, it } from "vitest";
import { work } from "@/engine/remuneration-test-fixtures";
import { employmentChangedFields } from "./employment-change";

describe("employment fields for period saves", () => {
  const before = {
    ...work,
    tariff: null,
    tvalPflegeTariff: { trainingYear: 2 as const, universityRegion: "WEST" as const },
  };
  it("detects a TVA-L workplace-only change", () => {
    const after = {
      ...before,
      tvalPflegeTariff: { ...before.tvalPflegeTariff, employerScope: "SECTION_43" as const },
    };
    expect(employmentChangedFields(before, after)).toEqual(["tvalPflegeTariff"]);
  });
  it("keeps training year and workplace together in the changed tariff", () => {
    const after = {
      ...before,
      tvalPflegeTariff: {
        ...before.tvalPflegeTariff,
        trainingYear: 3 as const,
        employerScope: "GENERAL" as const,
      },
    };
    expect(employmentChangedFields(before, after)).toEqual(["tvalPflegeTariff"]);
  });
});

it("keeps TVöD-P group and level changes together in the changed tariff", () => {
  const tariff = { ...work.tariff!, payGroup: "P8" as const, payLevel: 4 as const };
  const before = { ...work, tariff };
  const after = { ...before, tariff: { ...tariff, payGroup: "P9" as const } };
  expect(employmentChangedFields(before, after)).toEqual(["tariff"]);
  expect(
    employmentChangedFields(before, { ...after, tariff: { ...after.tariff, payLevel: 5 } }),
  ).toEqual(["tariff"]);
});
