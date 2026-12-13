import { overtimeReferenceFacts } from "@/domain/absence-pay";
import { describe, expect, it } from "vitest";
import { asSickOutage, restoreSickOutage } from "@/domain/sick-outage";
import { DEFAULT_SALARY_PAYMENT_PREFERENCES } from "@/domain/salary-payment";
import {
  forecastProfile as profile,
  forecastShift,
} from "@/engine/net-pay-tvoed-forecast-test-fixtures";
import { DEFAULT_TVOED_WORK_PATTERN_SETTINGS as workPatternSettings } from "@/engine/simple-pay";
import { substitutionBonusCents } from "@/engine/substitution-bonus";
import { recordedWorkDates } from "@/engine/tariff-compliance";
import { bundledRuleResolver as resolver } from "@/rules/rule-resolver";
import { salaryMonthInput } from "./salary-month-input";
import { salaryPaymentInput } from "./salary-payment-input";

const previous = ["2026-09-06", "2026-10-04", "2026-11-08"].map((date) =>
  forecastShift({ date, id: date, allDay: false }),
);
const night = forecastShift({
  date: "2026-12-12",
  id: "night",
  allDay: false,
  breakMinutes: 30,
  substitutionBonusCents: 10000,
});
const marked = forecastShift(asSickOutage(night));
const second = forecastShift(
  asSickOutage({ ...night, id: "day", type: "DAY", startTime: "08:00", endTime: "12:00" }),
);
describe("Krankheitsausfall bei geplanter Nacht", () => {
  it.each([[marked], [marked, second]].map((shifts) => ({ shifts })))(
    "zahlt den Tagesdurchschnitt einmal und lässt entfallene Zuschläge weg",
    ({ shifts }) => {
      const context = {
        entries: [...previous, ...shifts],
        tariffDecisions: [],
        workPatternSettings,
        resolver,
      };
      const { pay } = salaryMonthInput("2026-12", profile, context);
      expect(recordedWorkDates(marked, profile.timeZone)).toEqual([]);
      expect(substitutionBonusCents(pay)).toBe(0);
      expect(pay.timePremiumAmount).toBe(0);
      expect(pay.absencePayDays).toHaveLength(1);
      expect(pay.absencePayAmount).toBeGreaterThan(0);
      const amounts = ["2026-12", "2027-01", "2027-02"].flatMap((month) =>
        salaryPaymentInput(
          month,
          profile,
          context,
          DEFAULT_SALARY_PAYMENT_PREFERENCES,
          "PAYOUT",
        ).contributions.filter((c) => c.claimMonth === "2026-12" && c.group === "ABSENCE_PAY"),
      );
      expect(amounts).toEqual([
        expect.objectContaining({
          paymentMonth: "2027-02",
          amountCents: Math.round(pay.absencePayAmount! * 100),
        }),
      ]);
    },
  );
  it("stellt Nacht- und Einspringzulage wieder her", () => {
    const restored = restoreSickOutage(marked);
    const { pay } = salaryMonthInput("2026-12", profile, {
      entries: [...previous, restored],
      tariffDecisions: [],
      workPatternSettings,
      resolver,
    });
    expect(pay.absencePayDays ?? []).toHaveLength(0);
    expect(pay.timePremiumAmount).toBeGreaterThan(0);
    expect(substitutionBonusCents(pay)).toBe(10000);
    expect(recordedWorkDates(restored, profile.timeZone)).toEqual(["2026-12-12", "2026-12-13"]);
  });
});

describe("Dienstplanangaben im U/K-Durchschnitt", () => {
  it.each(["SICK", "VACATION"] as const)(
    "wertet nur bestätigte, geplante Überstunden für %s",
    (type) => {
      const absence = {
        ...marked,
        type,
        date: "2026-12-14",
        absencePay: { ...marked.absencePay!, sickRestore: undefined },
      };
      const calculate = (planned: boolean | undefined, confirmed = true, date = "2026-10-22") => {
        const extra = forecastShift({
          date,
          id: "overtime",
          allDay: false,
          breakMinutes: 60,
          startTime: "21:00",
          endTime: "07:30",
          overtimeMinutes: 170,
          tariffOvertimeConfirmed: confirmed,
          absencePay: overtimeReferenceFacts(planned),
        });
        const context = {
          entries: [...previous, extra, absence],
          tariffDecisions: [],
          workPatternSettings,
          resolver,
        };
        return {
          oct: salaryMonthInput("2026-10", profile, context).pay,
          dec: salaryMonthInput("2026-12", profile, context).pay,
        };
      };
      const unknown = calculate(undefined),
        planned = calculate(true),
        unplanned = calculate(false);
      expect(unknown.dec.absencePayNotes?.[0]).toContain("Oktober 2026");
      expect(unknown.oct.overtimeAmount).toBeGreaterThan(0);
      expect(unplanned.oct.overtimeAmount).toEqual(unknown.oct.overtimeAmount);
      expect(planned.oct.overtimeAmount).toEqual(unknown.oct.overtimeAmount);
      expect(unplanned.dec.absencePayDays).toHaveLength(1);
      expect(planned.dec.absencePayDays).toHaveLength(1);
      expect(planned.dec.absencePayAmount! - unplanned.dec.absencePayAmount!).toBeCloseTo(
        unknown.oct.overtimeAmount / 65,
        2,
      );
      expect(calculate(undefined, false).dec.absencePayNotes).toEqual([]);
      expect(calculate(undefined, true, "2026-08-22").dec.absencePayNotes).toEqual([]);
    },
  );
});
