import { expect, it } from "vitest";
import fixture from "../../../modules/luna-engine/rust/tests/fixtures/absence-payouts.json";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { EMPTY_ABSENCE_PAY } from "@/domain/absence-pay";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS as workPatternSettings } from "@/engine/simple-pay";
import { embeddedReviewedRuleResolver as resolver } from "@/rules/embedded-reviewed-rules";
import { calculateAutomaticPaymentNetPayForecast } from "@/engine/net-pay-payment-forecast";
import { validateMonthlyNetPaySettings } from "@/domain/net-pay-profile";
import { validateSalaryPaymentPreferences } from "@/domain/salary-payment";
import { salaryPaymentInput } from "./salary-payment-input";

const entries = fixture.days.map(({ date, cents }) =>
  forecastShift({
    id: "vac-" + date.slice(0, 7),
    date,
    type: "VACATION",
    allDay: true,
    startTime: null,
    endTime: null,
    breakMinutes: 0,
    absencePay: { ...EMPTY_ABSENCE_PAY, day: "PAID", dailyRateCents: cents },
  }),
);
const tariffDecisions = fixture.days.map(({ date }) => ({
  month: date.slice(0, 7),
  allowanceStatus: "NONE" as const,
  revision: 1,
  confirmedAt: profile.createdAt,
  updatedAt: profile.updatedAt,
}));
const context = { resolver, workPatternSettings, entries, tariffDecisions };
const settings = validateMonthlyNetPaySettings(fixture.settings);
const sourceSettings = [
  { settings, revision: 1, createdAt: profile.createdAt, updatedAt: profile.updatedAt },
];

it.each(fixture.checks)(
  "matches the native SQL payout for $month under $plan",
  ({ month, plan, paid, grossCents, netCents }) => {
    const periods = plan.map(({ month: effectiveMonth, lag }) => ({
      effectiveMonth,
      delays: {
        PREMIUMS: lag,
        MONTHLY_ALLOWANCE: 0,
        HOURLY_ALLOWANCE: 0,
        OVERTIME: 0,
        SPECIAL_DUTY: 0,
      },
    }));
    const preferences = validateSalaryPaymentPreferences({
      version: 1,
      periods,
      reviewedEmptyMonths: [],
      socialInsuranceAttribution: "CASH_VARIABLE",
    });
    const projection = salaryPaymentInput(month, profile, context, preferences, "PAYOUT");
    const net = calculateAutomaticPaymentNetPayForecast(
      {
        month,
        profile,
        settings,
        sourceSettings,
        projection,
        socialInsuranceAttribution: preferences.socialInsuranceAttribution,
      },
      resolver,
    ).result;
    expect(projection.pay.estimatedGrossAmount).toBe(grossCents / 100);
    expect(
      projection.contributions
        .filter((c) => c.group === "ABSENCE_PAY")
        .map((c) => ({ month: c.claimMonth, cents: c.amountCents })),
    ).toEqual(paid);
    expect(net).toMatchObject({ status: "available", pay: { netCents } });
  },
);
