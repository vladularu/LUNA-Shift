import Ionicons from "@/ui/icon";
import { useMemo } from "react";
import { View } from "react-native";
import type { MonthlyComplianceResult, ShiftEntry } from "@/domain/types";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CardSeparator, SurfaceCard } from "@/ui/design-system";
import { Text } from "@/ui/text";
import { isCheckLimited, selectVisibleCompliance } from "./check-visibility";
import { ComplianceIssueContent } from "./compliance-issue-content";
import { CheckPrerequisitesCard } from "./check-prerequisites-card";
import { CheckRunnerEgg } from "./check-runner-egg";
import { checkDisplayProjection } from "./check-display-groups";
import { CHECK_NOT_ASSESSABLE } from "./check-copy";
import { weekendAssessmentOpen } from "./weekend-assessment-summary";
import type { MonthlyCheckArea } from "@/navigation/routes";

import { checkSections } from "@/features/dienstplan-check/check-occurrences";

export function ComplianceDayList({
  compliance,
  shifts,
  showPlanning,
  timeZone,
  hasWorkplaceFindings = false,
  area,
}: {
  readonly compliance: MonthlyComplianceResult;
  readonly shifts: readonly ShiftEntry[];
  readonly showPlanning: boolean;
  readonly timeZone: string;
  readonly hasWorkplaceFindings?: boolean;
  readonly area?: Exclude<MonthlyCheckArea, "workplace">;
}) {
  const palette = usePalette();
  const visible = useMemo(
    () => selectVisibleCompliance(compliance, showPlanning),
    [compliance, showPlanning],
  );
  const display = useMemo(() => checkDisplayProjection(visible), [visible]);
  const sections = useMemo(() => {
    return checkSections(display.issues, shifts, timeZone);
  }, [display.issues, shifts, timeZone]);
  const limited =
    isCheckLimited(visible) ||
    weekendAssessmentOpen(visible.weekendAssessment) ||
    display.unavailable;
  const selectedSection = sections.find((section) => section.area === area);
  const shownSections = selectedSection ? [selectedSection] : sections;
  const showScope = selectedSection?.area !== "planning";
  const hasScopeDetails = showScope && Boolean(display.prerequisites.length || visible.scopeCount);

  return (
    <View
      style={{ gap: SPACING.lg, flexGrow: sections.length || hasWorkplaceFindings ? undefined : 1 }}
    >
      {hasScopeDetails ? (
        <View testID={!sections.length && limited ? "check-limited" : undefined}>
          <CheckPrerequisitesCard
            compact
            issues={display.prerequisites}
            scopeIssues={visible.scopeNotes}
            shifts={shifts}
          />
        </View>
      ) : showScope && limited ? (
        <SurfaceCard
          testID="check-limited"
          style={{ padding: SPACING.lg, gap: SPACING.sm, backgroundColor: palette.warning + "0D" }}
        >
          <Ionicons
            name="alert-circle-outline"
            color={palette.warning}
            size={24}
            accessibilityElementsHidden
          />
          <Text
            accessibilityRole="header"
            style={{ color: palette.warningText, ...TYPOGRAPHY.sectionTitle }}
          >
            {CHECK_NOT_ASSESSABLE}
          </Text>
          <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.body }}>
            Angaben oder Prüfumfang sind noch offen.
          </Text>
        </SurfaceCard>
      ) : null}
      {shownSections.map(({ title, id, rows }) => (
        <View key={id} testID={id} style={{ gap: SPACING.xs }}>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ ...TYPOGRAPHY.small, fontWeight: "600", color: palette.textMuted }}
          >
            {title}
          </Text>
          <SurfaceCard style={{ overflow: "hidden" }}>
            {rows.map((occurrence, index) => (
              <View key={occurrence.key}>
                {index ? <CardSeparator /> : null}
                <ComplianceIssueContent
                  inbox
                  issue={occurrence.issue}
                  occurrence={occurrence}
                  shifts={shifts}
                  timeZone={timeZone}
                />
              </View>
            ))}
          </SurfaceCard>
        </View>
      ))}
      {!sections.length && !limited && !hasWorkplaceFindings ? (
        <View
          testID="check-complete"
          style={{ flexGrow: 1, minHeight: 280, justifyContent: "center", alignItems: "center" }}
        >
          <CheckRunnerEgg />
        </View>
      ) : null}
    </View>
  );
}
