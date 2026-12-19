import { requireNetPayRules } from "./net-pay-annual-rules";

// Compatibility exports for direct consumers of the original year-specific tables.
export const NET_PAY_PENSION_RULES_2026 = requireNetPayRules(2026).pensions;
export const NET_PAY_PENSION_RULES_2027 = requireNetPayRules(2027).pensions;
