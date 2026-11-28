import { workplaceFindingGroupKey, type WorkplaceFinding } from "@/engine/workplace-check";

export function groupWorkplaceFindings(
  findings: readonly WorkplaceFinding[],
  restKeys?: readonly string[],
) {
  const byKey = new Map<string, WorkplaceFinding[]>();
  const legalRest = new Set(restKeys);
  for (const finding of findings) {
    if (finding.durationEvidenceKey && legalRest.has(finding.durationEvidenceKey)) continue;
    const key = workplaceFindingGroupKey(finding);
    const group = byKey.get(key);
    if (group) group.push(finding);
    else byKey.set(key, [finding]);
  }
  return [...byKey.entries()];
}
