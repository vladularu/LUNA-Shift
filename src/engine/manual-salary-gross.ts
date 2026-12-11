import { Temporal } from "@js-temporal/polyfill";
import type { CalendarEntry, MonthlyPayEstimate, ShiftEntry, UserProfile } from "@/domain/types";
import { isOwnPaidAbsence } from "@/domain/paid-absence";
import { employmentProfileAt } from "@/domain/employment-history";
import { resolveRemunerationProfile } from "@/domain/remuneration-profile";
import { bundledRuleResolver, type RuleResolver } from "@/rules/rule-resolver";
import { calculateMonthlyBaseRemuneration } from "./remuneration-base";
import { resolveRemunerationMonth, type RemunerationContext } from "./remuneration-context";
import { calculateMonthlyTimeRemuneration } from "./remuneration-premiums";
import { projectRegularPayShifts } from "./special-duty";
import { remunerationMonthShifts, remunerationShiftDays } from "./remuneration-shift-days";
import { calculateTimedShiftBounds } from "./working-time";
import { premiumCategory, premiumKind } from "./net-pay-premium-trace";
import { withSubstitutionBonuses } from "./substitution-bonus";

export function hasOwnSalaryMonth(profile: UserProfile | null, month: string) {
  const history = profile?.employmentTimeline;
  if (profile?.salaryBasisConflict || !history?.length) return false;
  const from = month + "-01";
  const opening = resolveRemunerationProfile(history, from).profile;
  const changes = history.filter(
    ({ effectiveFrom }) =>
      effectiveFrom !== null && effectiveFrom > from && effectiveFrom.startsWith(month + "-"),
  );
  return (
    opening?.data.selection.kind === "own-configured" ||
    changes.some(({ data }) => data.selection.kind === "own-configured") ||
    (opening?.data.selection.kind !== "tariff" &&
      !changes.some(({ data }) => data.selection.kind === "tariff") &&
      changes.some(({ data }) => data.selection.kind === "own-monthly"))
  );
}

function monthlyAmount(context: RemunerationContext): number | null {
  if (context.kind === "own-monthly") return context.monthlyCents;
  if (context.kind === "own-configured" && context.configuration.base.kind === "monthly")
    return context.configuration.base.personalCents;
  return null;
}

export function manualSalaryGross(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile | null,
  resolver: RuleResolver = bundledRuleResolver,
) {
  if (!profile || !hasOwnSalaryMonth(profile, month)) return null;
  const history = profile.employmentTimeline!;
  {
    const periods = resolveRemunerationMonth(month, history, resolver);
    const closing = periods[periods.length - 1];
    const monthlyCents = monthlyAmount(closing.context);
    const mixed = periods.some(({ context }) => {
      if (context.kind === "own-monthly") return monthlyCents === null;
      if (context.kind === "own-configured")
        return (context.configuration.base.kind === "monthly") !== (monthlyCents !== null);
      const selection = context.profile?.data.selection;
      return !(
        monthlyCents !== null &&
        context.kind === "unavailable" &&
        (!selection ||
          selection.kind === "unconfigured" ||
          selection.kind === "own-monthly" ||
          (selection.kind === "own-configured" && selection.configuration.base.kind === "monthly"))
      );
    });
    const ownHistory = history.map((entry) =>
      entry.data.selection.kind === "own-monthly" || entry.data.selection.kind === "own-configured"
        ? entry
        : {
            ...entry,
            data: {
              version: 1 as const,
              weeklyMinutes: entry.data.weeklyMinutes,
              selection: { kind: "unconfigured" as const },
            },
          },
    );
    const recorded = entries.filter(
      (entry): entry is ShiftEntry => entry.kind === "SHIFT" && entry.deletedAt === null,
    );
    const regular = projectRegularPayShifts(recorded);
    const dated = employmentProfileAt(profile, month + "-01");
    const base =
      monthlyCents !== null
        ? { knownSubtotalCents: monthlyCents, totalCents: monthlyCents, positions: [] }
        : calculateMonthlyBaseRemuneration(month, ownHistory, resolver, {
            shifts: regular.filter(
              (shift) =>
                (isOwnPaidAbsence(shift) && shift.type !== "FREE") ||
                (!shift.specialDuty &&
                  ["EARLY", "LATE", "NIGHT", "DAY", "CUSTOM"].includes(shift.type)),
            ),
            timeZone: dated.timeZone,
            paidAbsences: [],
          });
    const ownRateLines = calculateMonthlyTimeRemuneration(
      month,
      regular,
      profile,
      ownHistory,
      resolver,
    ).positions.filter((line) => line.basis.ruleId !== null);
    const allowances =
      closing.context.kind === "own-configured"
        ? closing.context.configuration.fixedAllowances
            .filter(
              (item) =>
                item.validFrom <= closing.through &&
                (!item.validTo || item.validTo >= closing.through),
            )
            .map((item) => ({ id: item.id, label: item.title, amountCents: item.monthlyCents }))
        : [];
    const notes = new Set(
      [...base.positions, ...ownRateLines].flatMap((line) =>
        line.issue ? [line.issue.message] : [],
      ),
    );
    if (mixed)
      notes.add(
        "Für diesen Monat gelten mehrere Gehaltsgrundlagen. Hier sind die Anteile des eigenen Gehalts aufgeführt.",
      );
    if (
      recorded.some(
        (entry) =>
          entry.date.startsWith(month + "-") &&
          entry.specialDuty &&
          entry.specialDuty.kind !== "SPLIT",
      )
    )
      notes.add("Bereitschaftsdienst und Rufbereitschaft bitte separat prüfen.");
    const premiumCents = ownRateLines.reduce((sum, line) => sum + (line.amountCents ?? 0), 0);
    const allowanceCents = allowances.reduce((sum, line) => sum + line.amountCents, 0);
    const knownGrossCents = base.knownSubtotalCents + premiumCents + allowanceCents;
    const open = {
      BASE: mixed
        ? "In diesem Monat gelten unterschiedliche Gehaltsarten. Prüfe den Gehaltsverlauf."
        : base.positions.find((line) => line.issue)?.issue?.message,
      PREMIUMS: ownRateLines.find((line) => line.issue)?.issue?.message,
    };
    const complete = !Object.values(open).some(Boolean);
    return {
      basis:
        monthlyCents === null && closing.context.kind === "own-configured"
          ? ("hourly" as const)
          : ("monthly" as const),
      baseCents: base.totalCents ?? (base.knownSubtotalCents || null),
      premiumCents,
      allowanceCents,
      knownGrossCents,
      complete,
      open,
      premiums: ownRateLines,
      allowances,
      notes: [...notes],
    };
  }
}

export function ownSalaryMonthPay(
  month: string,
  entries: readonly CalendarEntry[],
  profile: UserProfile,
  resolver: RuleResolver,
): MonthlyPayEstimate | null {
  const gross = manualSalaryGross(month, entries, profile, resolver);
  if (!gross) return null;
  const dated = employmentProfileAt(profile, month + "-01");
  const recorded = entries.filter((entry): entry is ShiftEntry => entry.kind === "SHIFT");
  const recordedIds = new Set(recorded.map((shift) => shift.id));
  const stamp = (minute: number) =>
    Temporal.Instant.fromEpochMilliseconds(minute * 60000)
      .toZonedDateTimeISO(dated.timeZone)
      .toString({ smallestUnit: "minute", timeZoneName: "never", calendarName: "never" });
  const shiftBreakdowns = remunerationMonthShifts(month, projectRegularPayShifts(recorded)).flatMap(
    (shift) => {
      const bounds = calculateTimedShiftBounds(shift, dated.timeZone);
      if (!bounds) return [];
      const netMinutes = remunerationShiftDays(shift, dated.timeZone)
        .filter((day) => day.date.startsWith(month + "-"))
        .reduce((sum, day) => sum + day.netMinutes, 0);
      if (!netMinutes) return [];
      const sourceId = shift.id.replace(/:part:\d+$/u, "");
      const positions = gross.premiums.filter((position) => position.shiftId === shift.id);
      const premiumLines = positions.flatMap((position) => {
        const { amountCents, ownPremium, basis } = position;
        if (!ownPremium || amountCents === null) return [];
        return [
          {
            ruleId: basis.ruleId ?? undefined,
            key: ownPremium.type,
            label: position.label.replace(/^Eigener /u, ""),
            minutes: basis.minutes,
            percentage: (basis.percentageBasisPoints ?? 0) / 100,
            hourlyRate: (basis.hourlyRateCents ?? 0) / 100,
            amount: amountCents / 100,
            ...(basis.percentageBasisPoints === null ? { flatHourlyRate: true } : {}),
          },
        ];
      });
      const breakStart =
        bounds.startEpochMinutes + Math.floor((bounds.grossMinutes - shift.breakMinutes) / 2);
      return [
        {
          shiftId: recordedIds.has(shift.id) ? shift.id : sourceId,
          date: shift.date,
          netMinutes,
          premiumLines,
          overtimeBaseAmount: 0,
          overtimePremiumAmount: 0,
          totalAmount:
            positions.reduce((sum, position) => sum + (position.amountCents ?? 0), 0) / 100,
          payrollTrace: {
            id: shift.id,
            ...(sourceId !== shift.id ? { sourceShiftId: sourceId } : {}),
            start: stamp(bounds.startEpochMinutes),
            end: stamp(bounds.endEpochMinutes),
            unpaidBreaks:
              shift.breakMinutes > 0
                ? [{ start: stamp(breakStart), end: stamp(breakStart + shift.breakMinutes) }]
                : [],
            payments: positions.flatMap((position) => {
              if (!position.ownPremium || position.amountCents === null) return [];
              const { type, periods } = position.ownPremium;
              return [
                {
                  id: position.id,
                  kind: premiumKind(type),
                  category: premiumCategory(type.toUpperCase()),
                  amountCents: position.amountCents,
                  additionalToBasicPay: true,
                  periods: periods.map(([start, end]) => ({
                    start: stamp(start),
                    end: stamp(end),
                  })),
                },
              ];
            }),
          },
        },
      ];
    },
  );
  return withSubstitutionBonuses(
    {
      month,
      ownSalary: {
        basis: gross.basis,
        ...(!gross.complete
          ? {
              open: Object.fromEntries(
                Object.entries(gross.open).filter(([, message]) => message !== undefined),
              ),
            }
          : {}),
        allowances: gross.allowances.map(({ id, label, amountCents }) => ({
          id,
          label,
          amount: amountCents / 100,
        })),
      },
      tariffLabel: "Eigenes Brutto",
      available: gross.complete,
      fullTimeTableAmount: null,
      personalBaseAmount: gross.baseCents === null ? null : gross.baseCents / 100,
      shiftBreakdowns,
      timePremiumAmount: gross.premiumCents / 100,
      overtimeAmount: 0,
      allowanceAmount: gross.allowanceCents / 100,
      tvoedAllowanceAmount: 0,
      careAllowanceAmount: 0,
      estimatedGrossAmount: gross.complete ? gross.knownGrossCents / 100 : null,
      ...(gross.complete ? {} : { knownGrossAmount: gross.knownGrossCents / 100 }),
      assessment: {
        shiftWork: "NOT_DETECTED",
        alternatingShiftWork: "NOT_DETECTED",
        suggestedAllowance: "NONE",
        evidence: [],
        criteria: [],
        requiresConfirmation: false,
        ...(gross.notes.length ? { estimateNote: gross.notes.join(" ") } : {}),
      },
      confirmedAllowance: null,
    },
    entries,
  );
}
