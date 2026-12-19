import type { RuleResolver } from "@/rules/rule-resolver";
import type { NetPayCalculationBasis, NetPayCalculationMode } from "@/domain/net-pay";
import { findNetPayRules } from "./net-pay-annual-rules";

export function resolveNetPayCalculationBasis(
  month: string,
  mode: NetPayCalculationMode = "VERIFIED",
  resolver?: RuleResolver,
): NetPayCalculationBasis | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const basis = findNetPayRules(Number(month.slice(0, 4)), resolver)?.basis;
  if (!basis || (basis.status !== "VERIFIED" && mode !== "FORECAST")) return null;
  return basis;
}
