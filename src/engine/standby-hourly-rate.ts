import type { StandbyAgreement } from "@/domain/standby-agreement";
import type { UserProfile } from "@/domain/types";
import type { RuleResolver } from "@/rules/rule-resolver";
import { specialDutyHourlyCents } from "./special-duty-hourly-rate";
import { dutyPolicyFor, dutyTariffFamily, supportsDutyRules } from "./special-duty-tariff";
import bundledStandbyTables from "./standby-tables.json";

export function standbyGroupOptions(
  tariff: StandbyAgreement["tariff"],
): readonly { value: string; label: string }[] {
  if (tariff === "TVL_43" || tariff === "TVH_43")
    return Object.keys(bundledStandbyTables.tvl).map((value) => ({
      value,
      label: `Kr. ${value.slice(3)} (Bereitschaftsgruppe)`,
    }));
  if (tariff === "TVOED_B")
    return Object.keys(bundledStandbyTables.vka.TVOED_B)
      .filter((value) => value.startsWith("E") || value.startsWith("WORKER_"))
      .map((value) => ({
        value,
        label: value.startsWith("WORKER_")
          ? `${value.slice(7)} · Anlage G III`
          : `${value} · Anlage G I`,
      }));
  return [];
}

export function tvoedStandbyKey(
  profile: UserProfile,
  agreement: StandbyAgreement,
  resolver: RuleResolver,
) {
  const tables = resolver.payrollPolicy?.standby ?? bundledStandbyTables;
  if (agreement.tariff !== "TVOED_K" && agreement.tariff !== "TVOED_B") return null;
  const group = profile.tariff?.payGroup ?? profile.vkaETariff?.payGroup;
  if (!group) return null;
  // BT-B distinguishes Anlage G I from the former workers' Anlage G III.
  const key = agreement.tariff === "TVOED_B" && profile.vkaETariff ? agreement.payGroup : group;
  if (!key || (key !== group && key !== `WORKER_${group}`)) return null;
  return Object.hasOwn(tables.vka[agreement.tariff], key) ? key : null;
}

/** Only the employer can confirm historical classifications and training pay bases. */
export function standbyHourlyRate(
  date: string,
  profile: UserProfile,
  agreement: StandbyAgreement,
  resolver: RuleResolver,
): { cents: number; group: string; source: string } | null {
  const policy = dutyPolicyFor(resolver);
  const tables = resolver.payrollPolicy?.standby ?? bundledStandbyTables;
  const regular = specialDutyHourlyCents(date, profile, resolver);
  if (
    regular === null ||
    dutyTariffFamily(profile) !== agreement.tariff ||
    date < policy.hourlyFrom ||
    !supportsDutyRules(agreement.tariff, date, date, policy)
  )
    return null;
  if (agreement.rateMode === "AGREED")
    return agreement.hourlyCents === null
      ? null
      : {
          cents: agreement.hourlyCents,
          group: "Vereinbarter Stundensatz",
          source: "Stundenentgelt laut Arbeitgeber, vor Bewertung",
        };
  if (agreement.tariff === "TVUK")
    return {
      cents: regular,
      group: profile.tvUkNursingTariff!.payGroup,
      source: policy.sources.TVUK.standby,
    };
  if (profile.nursingTrainingTariff || profile.tvalPflegeTariff) return null;
  if (agreement.tariff === "TVL_43" || agreement.tariff === "TVH_43") {
    const key = agreement.payGroup;
    if (!key) return null;
    if (agreement.tariff === "TVH_43") {
      const period = policy.tvh.findLast(({ from }) => date >= from);
      if (!period || !Object.hasOwn(tables.tvh, key)) return null;
      const cents = tables.tvh[key as keyof typeof tables.tvh][period.column];
      return cents === undefined
        ? null
        : { cents, group: `Kr. ${key.slice(3)}`, source: period.source };
    }
    const region = profile.tvlKrTariff!.universityRegion;
    if (region !== "WEST" && region !== "EAST") return null;
    const period = policy.tvl.findLast(({ from }) => date >= from);
    if (!period || !Object.hasOwn(tables.tvl, key)) return null;
    const row = tables.tvl[key as keyof typeof tables.tvl];
    const cents = row[region === "EAST" ? period.eastColumn : period.column];
    return cents === undefined
      ? null
      : {
          cents,
          group: `Kr. ${key.slice(3)} · ${region === "WEST" ? "West" : "Ost"}`,
          source: period.source,
        };
  }
  if (date > policy.tvoedTableEnd) return null;
  const key = tvoedStandbyKey(profile, agreement, resolver);
  const period = policy.vka.findLast(({ from }) => date >= from);
  if (!key || !period) return null;
  const table = tables.vka[agreement.tariff] as Record<string, number[]>;
  const cents = table[key][period.column];
  return cents === undefined
    ? null
    : {
        cents,
        group: key,
        source: period.source.replaceAll(
          "{part}",
          agreement.tariff === "TVOED_K" ? "BT-K" : "BT-B",
        ),
      };
}
