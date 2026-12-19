import {
  TVOED_STANDBY_TABLE_MISSING,
  TVOED_STANDBY_PERIOD_MISSING,
  TVOED_STANDBY_BASIS_MISSING,
} from "@/domain/special-duty-review";
import { formatMonthTitle } from "./calendar";
import { substitutionBonusCents } from "./substitution-bonus";
import {
  SALARY_PAYMENT_GROUPS,
  absencePaymentMonth,
  salaryComponentPaymentMonth,
  salaryPaymentSources,
  type SalaryPaymentContribution,
  type SalaryPaymentGroup,
  type SalaryPaymentIssue,
  type SalaryPaymentPreferences,
  type SalaryPaymentProjection,
  type SalaryPaymentSource,
  type SalaryPerspective,
} from "@/domain/salary-payment";
import type { MonthlyPayEstimate } from "@/domain/types";

interface SalaryPaymentRequest {
  readonly month: string;
  readonly perspective: SalaryPerspective;
  readonly preferences: SalaryPaymentPreferences;
  readonly absencePaymentMonths?: ReadonlyMap<string, string>;
  readonly source: (month: string) => SalaryPaymentSource;
}

/** The generator and synchronous projection must prepare the same claim months. */
export function salaryPaymentRequiredMonths(
  month: string,
  preferences: SalaryPaymentPreferences,
  perspective: SalaryPerspective,
): readonly string[] {
  return [
    ...new Set([
      month,
      ...(perspective === "EARNED"
        ? []
        : SALARY_PAYMENT_GROUPS.flatMap(
            (group) => salaryPaymentSources(preferences, month, group).months,
          )),
    ]),
  ];
}

function standbyIssue(notes: readonly string[] | undefined, claim: string, month: string) {
  const note = notes?.find(
    (n) =>
      n === TVOED_STANDBY_TABLE_MISSING ||
      n === TVOED_STANDBY_PERIOD_MISSING ||
      n === TVOED_STANDBY_BASIS_MISSING,
  );
  if (!note) return `Für Bereitschaften aus ${claim} fehlen noch Abrechnungsangaben.`;
  return claim === month ? note : `Dienstmonat ${claim} · ${note}`;
}

function groupAmount(source: SalaryPaymentSource, group: SalaryPaymentGroup): number {
  const { pay } = source;
  const monthly =
    pay.ownSalary ||
    (pay.confirmedAllowance ?? pay.assessment.suggestedAllowance).endsWith("_MONTHLY");
  switch (group) {
    case "PREMIUMS":
      return pay.timePremiumAmount;
    case "MONTHLY_ALLOWANCE":
      return monthly ? pay.allowanceAmount : 0;
    case "HOURLY_ALLOWANCE":
      return monthly ? 0 : pay.allowanceAmount;
    case "OVERTIME":
      return pay.overtimeAmount;
    case "SPECIAL_DUTY":
      return pay.specialDutyAmount ?? 0;
  }
}

function independentlyKnown(source: SalaryPaymentSource, group: SalaryPaymentGroup): boolean {
  const { profile, pay } = source;
  if (
    profile.manualMonthlyGrossCents != null &&
    !profile.tariff &&
    !profile.nursingTrainingTariff &&
    !profile.vkaETariff &&
    !profile.tvlKrTariff &&
    !profile.tvhKrTariff &&
    !profile.tvUkNursingTariff &&
    !profile.tvalPflegeTariff
  )
    return true;
  if (group === "MONTHLY_ALLOWANCE") return pay.confirmedAllowance !== null;
  return (
    group === "HOURLY_ALLOWANCE" &&
    pay.confirmedAllowance !== null &&
    (pay.confirmedAllowance === "NONE" || pay.confirmedAllowance.endsWith("_MONTHLY"))
  );
}

/** Move already calculated claims; tariff rates, assessments and shift dates stay at source. */
export function projectSalaryPayment(request: SalaryPaymentRequest): SalaryPaymentProjection {
  const { month, perspective, preferences } = request;
  const sources = salaryPaymentRequiredMonths(month, preferences, perspective).map(request.source);
  const regularSourceCount = sources.length;
  for (const claim of request.absencePaymentMonths?.keys() ?? []) {
    if (!sources.some((s) => s.month === claim)) sources.push(request.source(claim));
  }
  const byMonth = new Map(sources.map((source) => [source.month, source]));
  const current = byMonth.get(month)!;
  const sameMonth =
    perspective === "PAYOUT" &&
    regularSourceCount === 1 &&
    SALARY_PAYMENT_GROUPS.every(
      (group) => salaryComponentPaymentMonth(preferences, month, group) === month,
    );
  const outgoingContributions: SalaryPaymentContribution[] =
    perspective === "PAYOUT"
      ? SALARY_PAYMENT_GROUPS.flatMap((group) => {
          const paymentMonth = salaryComponentPaymentMonth(preferences, month, group);
          const amountCents = Math.round(groupAmount(current, group) * 100);
          return paymentMonth !== month && amountCents > 0
            ? [{ group, claimMonth: month, paymentMonth, amountCents }]
            : [];
        })
      : [];
  const contributions: SalaryPaymentContribution[] = [
    {
      group: "BASE",
      claimMonth: month,
      paymentMonth: month,
      amountCents: Math.round((current.pay.personalBaseAmount ?? 0) * 100),
    },
    {
      group: "CARE_ALLOWANCE",
      claimMonth: month,
      paymentMonth: month,
      amountCents: Math.round(current.pay.careAllowanceAmount * 100),
    },
    {
      group: "TARIFF_ALLOWANCE",
      claimMonth: month,
      paymentMonth: month,
      amountCents: Math.round(current.pay.tvoedAllowanceAmount * 100),
    },
  ];
  const issues: SalaryPaymentIssue[] = [];
  const warnings = new Set<string>([
    "Gehaltsbeträge sind Prognosen. Prüfe die Ansprüche und Auszahlungsmonate anhand deiner Abrechnung.",
  ]);
  const openOwnBase = current.pay.ownSalary?.open?.BASE;
  if (openOwnBase) issues.push({ kind: "UNAVAILABLE", month, message: openOwnBase });
  else if (
    (!current.pay.available && current.pay.knownGrossAmount === undefined) ||
    current.pay.personalBaseAmount === null
  )
    issues.push({
      kind: "UNAVAILABLE",
      month,
      message: `Die Gehaltsgrundlage für ${month} fehlt. Prüfe deine Gehaltsangaben.`,
    });

  for (const group of SALARY_PAYMENT_GROUPS) {
    const plan =
      perspective === "EARNED"
        ? { months: [month], unresolvedMonths: [] }
        : salaryPaymentSources(preferences, month, group);
    for (const unresolved of plan.unresolvedMonths)
      issues.push({
        kind: "UNCONFIGURED",
        month: unresolved,
        group,
        message: `Der Auszahlungszeitpunkt für Ansprüche aus ${unresolved} fehlt. Richte die Auszahlungsmonate ein.`,
      });
    for (const claimMonth of plan.months) {
      const source = byMonth.get(claimMonth)!;
      const paymentMonth = salaryComponentPaymentMonth(preferences, claimMonth, group);
      contributions.push({
        group,
        claimMonth,
        paymentMonth,
        amountCents: Math.round(groupAmount(source, group) * 100),
      });
      if (perspective === "EARNED" && paymentMonth === null)
        warnings.add(
          "Der Auszahlungszeitpunkt ist noch nicht eingerichtet. Die Ansicht zeigt den Anspruchsmonat.",
        );
      const openOwnPart = group === "PREMIUMS" ? source.pay.ownSalary?.open?.PREMIUMS : undefined;
      if (openOwnPart)
        issues.push({
          kind: "UNAVAILABLE",
          month: claimMonth,
          group,
          message:
            claimMonth === month
              ? openOwnPart
              : `Offene Zulagen aus ${formatMonthTitle(claimMonth)}. ${openOwnPart}`,
        });
      else if (
        !source.pay.available &&
        (source.pay.knownGrossAmount === undefined ||
          (group === "SPECIAL_DUTY" && !!source.pay.specialDutyNotes?.length))
      )
        issues.push({
          kind: "UNAVAILABLE",
          month: claimMonth,
          group,
          message:
            source.pay.knownGrossAmount !== undefined
              ? standbyIssue(source.pay.specialDutyNotes, claimMonth, month)
              : `Ansprüche aus ${claimMonth} konnten nicht vollständig berechnet werden. Prüfe die Gehaltsangaben und Dienste dieses Monats.`,
        });
      if (
        !sameMonth &&
        (claimMonth < month || group === "MONTHLY_ALLOWANCE") &&
        source.shifts.length === 0 &&
        !preferences.reviewedEmptyMonths.includes(claimMonth) &&
        !independentlyKnown(source, group)
      )
        issues.push({
          kind: "MISSING_MONTH",
          month: claimMonth,
          group,
          message: `Für ${claimMonth} fehlen Dienste. Ergänze den Monat oder bestätige ausdrücklich, dass keine Dienste vorliegen.`,
        });
      if (
        !sameMonth &&
        (group === "MONTHLY_ALLOWANCE" || group === "HOURLY_ALLOWANCE") &&
        source.pay.confirmedAllowance === null &&
        source.pay.assessment.requiresConfirmation &&
        source.pay.assessment.criteria.some((criterion) => criterion.state === "OPEN") &&
        !independentlyKnown(source, group)
      )
        issues.push({
          kind: "UNAVAILABLE",
          month: claimMonth,
          group,
          message: `Für die Zulage aus ${claimMonth} fehlen erforderliche Angaben. Prüfe den Zulagenanspruch und deine Schichtmodell-Angaben.`,
        });
      if (
        !source.pay.ownSalary &&
        source.pay.confirmedAllowance === null &&
        source.pay.allowanceAmount !== 0
      )
        warnings.add(
          `Die Zulage für ${claimMonth} ist ein Vorschlag. Prüfe den Anspruch für diesen Monat.`,
        );
      if (source.pay.assessment.estimateNote) warnings.add(source.pay.assessment.estimateNote);
    }
  }
  const absences = [];
  const absencePaymentMonths =
    request.absencePaymentMonths ??
    new Map(
      sources
        .filter((source) => source.pay.absencePayAmount !== undefined)
        .map((source) => [source.month, absencePaymentMonth(preferences, source.month)]),
    );
  for (const [claimMonth, paymentMonth] of absencePaymentMonths) {
    const source = byMonth.get(claimMonth)!;
    if (source.pay.absencePayAmount === undefined) continue;
    const line: SalaryPaymentContribution = {
      group: "ABSENCE_PAY",
      claimMonth,
      paymentMonth,
      amountCents: Math.round(source.pay.absencePayAmount * 100),
    };
    if (perspective === "PAYOUT" && paymentMonth !== month) {
      if (claimMonth === month && line.amountCents > 0) outgoingContributions.push(line);
      continue;
    }
    absences.push(source.pay);
    contributions.push(line);
    for (const message of source.pay.absencePayNotes ?? [])
      issues.push({ kind: "UNAVAILABLE", month: claimMonth, group: "ABSENCE_PAY", message });
  }
  const substitutionBonuses = sources.flatMap((source) => {
    const amountCents = substitutionBonusCents(source.pay);
    if (amountCents === 0) return [];
    const paymentMonth = salaryComponentPaymentMonth(preferences, source.month, "PREMIUMS");
    const line: SalaryPaymentContribution = {
      group: "SUBSTITUTION_BONUS",
      claimMonth: source.month,
      paymentMonth,
      amountCents,
    };
    if (perspective === "PAYOUT" && paymentMonth !== month) {
      if (source.month === month) outgoingContributions.push(line);
      return [];
    }
    contributions.push(line);
    return source.pay.substitutionBonuses ?? [];
  });
  const sum = (...groups: readonly SalaryPaymentContribution["group"][]) =>
    contributions
      .filter((part) => groups.includes(part.group))
      .reduce((total, part) => total + part.amountCents, 0) / 100;
  const selectedSources = (groups: readonly SalaryPaymentGroup[]) =>
    sources.filter((source) =>
      contributions.some(
        (part) =>
          part.claimMonth === source.month && groups.includes(part.group as SalaryPaymentGroup),
      ),
    );
  const specialSources = selectedSources(["SPECIAL_DUTY"]);
  const provisionalTariffMonths = [
    ...new Set(
      [current, ...selectedSources(SALARY_PAYMENT_GROUPS)].flatMap(
        (source) => source.pay.provisionalTariffMonths ?? [],
      ),
    ),
  ].sort();
  const available = issues.length === 0;
  const knownGrossAmount =
    !available &&
    issues.every(
      (issue) =>
        issue.kind === "UNAVAILABLE" &&
        (issue.group === "SPECIAL_DUTY" ||
          issue.group === "ABSENCE_PAY" ||
          byMonth.get(issue.month)?.pay.ownSalary !== undefined) &&
        byMonth.get(issue.month)?.pay.knownGrossAmount !== undefined,
    )
      ? contributions.reduce((total, part) => total + part.amountCents, 0) / 100
      : undefined;
  const pay: MonthlyPayEstimate = {
    ...current.pay,
    ...(current.pay.substitutionBonuses || substitutionBonuses.length
      ? { substitutionBonuses }
      : {}),
    ...(current.pay.absencePayAmount !== undefined || absences.length > 0
      ? {
          absencePayAmount: absences.length ? sum("ABSENCE_PAY") : undefined,
          absencePayDays: absences.length
            ? absences.flatMap((pay) => pay.absencePayDays ?? [])
            : undefined,
          absencePayNotes: absences.length
            ? absences.flatMap((pay) => pay.absencePayNotes ?? [])
            : undefined,
        }
      : {}),
    ...(provisionalTariffMonths.length ? { provisionalTariffMonths } : {}),
    available,
    knownGrossAmount,
    shiftBreakdowns: selectedSources(["PREMIUMS", "OVERTIME"]).flatMap(
      (source) => source.pay.shiftBreakdowns,
    ),
    timePremiumAmount: sum("PREMIUMS"),
    overtimeAmount: sum("OVERTIME"),
    allowanceAmount: sum("MONTHLY_ALLOWANCE", "HOURLY_ALLOWANCE"),
    ...(specialSources.some((source) => source.pay.specialDutyAmount !== undefined) ||
    current.pay.specialDutyAmount !== undefined
      ? { specialDutyAmount: sum("SPECIAL_DUTY") }
      : {}),
    ...(current.pay.specialDutyBreakdowns !== undefined ||
    specialSources.some((source) => source.pay.specialDutyBreakdowns !== undefined)
      ? {
          specialDutyBreakdowns: specialSources.flatMap(
            (source) => source.pay.specialDutyBreakdowns ?? [],
          ),
        }
      : {}),
    ...(current.pay.specialDutyNotes !== undefined ||
    specialSources.some((source) => source.pay.specialDutyNotes !== undefined)
      ? {
          specialDutyNotes: [
            ...new Set(specialSources.flatMap((source) => source.pay.specialDutyNotes ?? [])),
          ],
        }
      : {}),
    estimatedGrossAmount: available
      ? contributions.reduce((total, part) => total + part.amountCents, 0) / 100
      : null,
  };
  return {
    month,
    perspective,
    pay,
    sources,
    contributions,
    outgoingContributions,
    issues,
    warnings: [...warnings],
    available,
  };
}
