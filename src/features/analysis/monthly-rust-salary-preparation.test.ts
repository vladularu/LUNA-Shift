import { describe, expect, it } from "vitest";
import {
  monthlyRustSalaryPreparationResult,
  monthlySalarySources,
} from "./monthly-rust-salary-preparation";
import { resolveNetPaySettings } from "@/domain/net-pay-profile";
import { salaryPersistenceRequest } from "./salary-persistence-test-fixtures";
import netFixture from "./monthly-rust-net.fixture.json";
import { bundledRuleResolver } from "@/rules/rule-resolver";
import type { AnalysisSalaryRequest } from "./analysis-salary";
import fixture from "./monthly-rust-salary-preparation.fixture.json";
import type { MonthlyRustDomainReport } from "./monthly-rust-finance";
const request = {
  ...netFixture.request,
  context: { ...netFixture.request.context, resolver: bundledRuleResolver },
} as unknown as AnalysisSalaryRequest;
describe("native complete salary preparation", () => {
  it.each([0, 125000])(
    "sends the raw dated profiles behind a merged payment of %i cents",
    (grossCents) => {
      const original = salaryPersistenceRequest("2027-11");
      const saved = original.payment!.sourceSettings[0];
      const revised = (month: string, revision: number, amount: number) => ({
        ...saved,
        settings: {
          ...saved.settings,
          month,
          automation: {
            ...saved.settings.automation!,
            annualPayments: [
              { payoutMonth: original.month, revision, grossCents: amount, netBasis: null },
            ],
          },
        },
      });
      const last = revised("2028-01", 2, grossCents);
      const timeline = [saved, revised("2027-12", 1, 100000), last];
      const settings = resolveNetPaySettings(original.month, timeline)!.settings;
      const input = {
        ...original,
        settings,
        annualPayments: last.settings.automation.annualPayments,
        payment: { ...original.payment!, sourceSettings: timeline },
      };
      const sources = monthlySalarySources(input, {});
      expect(settings.automation!.annualPayments).toEqual(input.annualPayments);
      expect(sources.NET_PAY_SETTINGS_TIMELINE).toEqual(
        timeline.map(({ settings }) =>
          expect.objectContaining({
            month: settings.month,
            settings_json: JSON.stringify(settings),
          }),
        ),
      );
      const earned = { ...input, payment: undefined };
      expect(monthlySalarySources(earned, sources)).toEqual(sources);
      expect(() => monthlySalarySources({ ...input, annualPayments: [] }, {})).toThrow(
        "RUST_SALARY_PAYMENTS_SUPERSEDED",
      );
      expect(() => monthlySalarySources({ ...input, settings: saved.settings }, {})).toThrow(
        "RUST_NET_SETTINGS_SUPERSEDED",
      );
      expect(() =>
        monthlySalarySources(
          {
            ...input,
            payment: {
              ...input.payment,
              sourceSettings: [...timeline, revised("2027-10", 2, grossCents)],
            },
          },
          {},
        ),
      ).toThrow("RUST_NET_SETTINGS_SUPERSEDED");
    },
  );
  it("restores the original complete DTO without reading a native view", () => {
    const input = {
      ...fixture.request,
      context: { ...fixture.request.context, resolver: bundledRuleResolver },
    } as unknown as AnalysisSalaryRequest;
    const report = {
      ...fixture.report,
      get views() {
        throw new Error("Native UI must remain unused");
      },
    } as MonthlyRustDomainReport;
    expect(monthlyRustSalaryPreparationResult(input, report)).toEqual(fixture.value);
  });
  it("rejects missing annual data, malformed money and a mismatched settings source", () => {
    const input = {
      ...fixture.request,
      context: { ...fixture.request.context, resolver: bundledRuleResolver },
    } as unknown as AnalysisSalaryRequest;
    const report = fixture.report as unknown as MonthlyRustDomainReport;
    expect(() =>
      monthlyRustSalaryPreparationResult(input, { ...report, salaryForecast: undefined }),
    ).toThrow("RUST_SALARY_ANNUAL_INVALID");
    const bad = structuredClone(fixture.report) as unknown as {
      sections: {
        gross: { value: { legacy: { value: { pay: { estimatedGrossAmount: unknown } } } } };
      };
    };
    bad.sections.gross.value.legacy.value.pay.estimatedGrossAmount = "bad-money";
    expect(() =>
      monthlyRustSalaryPreparationResult(input, bad as unknown as MonthlyRustDomainReport),
    ).toThrow("RUST_SALARY_PROJECTION_INVALID");
    expect(() =>
      monthlyRustSalaryPreparationResult(
        { ...input, settings: input.settings ? { ...input.settings, month: "1900-01" } : null },
        report,
      ),
    ).toThrow("RUST_NET_SETTINGS_MISMATCH");
  });
  it("rejects an unrelated period before consuming any output", () => {
    expect(() =>
      monthlyRustSalaryPreparationResult(request, {
        period: { kind: "MONTH", month: "1900-01" },
        sections: {},
      }),
    ).toThrow("RUST_SALARY_PERIOD_MISMATCH");
  });
});
