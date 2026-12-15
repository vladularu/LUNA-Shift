import { Temporal } from "@js-temporal/polyfill";
import { calculateTimedShiftBounds } from "@/engine/working-time";
import { CheckComparisonRows } from "./check-comparison-rows";
import { Alert, Linking, Pressable, View } from "react-native";
import type { ComplianceIssue, ShiftEntry } from "@/domain/types";
import { validComplianceIssueFacts } from "@/domain/compliance-issue-facts";
import type { RuleResolver } from "@/rules/rule-resolver";
import { usePalette } from "@/theme/palette";
import { MINIMUM_TOUCH_TARGET, SPACING } from "@/theme/tokens";
import { CHECK_REFERENCE_TYPOGRAPHY, TYPOGRAPHY } from "@/theme/typography";
import { WarningSymbol } from "@/ui/warning-symbol";
import { Text } from "@/ui/text";
import {
  CheckRestTimeline,
  comparisonDuration,
  formatCheckRestDuration,
} from "./check-rest-timeline";
import { complianceTimeline, restDuration, type RestTimeline } from "./compliance-timeline";
import { checkPeriodLabel } from "./check-period-label";
import {
  CheckDetailCard,
  checkSourceLinkStyle,
  CheckDetailStack,
  CheckDetailHeading,
  useCheckReferenceDetail,
} from "./check-detail-layout";
import { CheckDetailDisclosure } from "./check-detail-disclosure";

const sourceUrl = "https://www.gesetze-im-internet.de/arbzg/__5.html";
const exceptions = "Betriebliche Ausnahmen sind nicht geprüft.";

interface RestCheckDetailModel {
  readonly youth: boolean;
  readonly rest: RestTimeline;
  readonly agreement?: boolean;
  readonly additionalMinimum?: number;
  readonly minimumMinutes: number;
  readonly regularMinutes: number | null;
  readonly differenceMinutes: number;
  readonly period: string;
  readonly targetTime: string;
}

export function restComparison(issue: ComplianceIssue, rest: RestTimeline) {
  const facts = validComplianceIssueFacts(issue.facts, issue.rule);
  if (
    issue.kind !== "LEGAL" ||
    issue.tariff ||
    (facts?.rule !== "ARBZG_5_REST_10H" &&
      !(facts?.rule === "JARBSCHG_13_REST" && facts.minimumRestMinutes === 720)) ||
    rest.minutes !== facts.restMinutes ||
    facts.minimumRestMinutes <= 0 ||
    rest.minutes >= facts.minimumRestMinutes
  )
    return null;
  return {
    minimumMinutes: facts.minimumRestMinutes,
    differenceMinutes: facts.minimumRestMinutes - rest.minutes,
  };
}

/** Display only: a recorded finding and its exact available duties must agree. */
export function restCheckDetailModel(
  issue: ComplianceIssue,
  shifts: readonly ShiftEntry[],
  timeZone: string,
  resolver?: RuleResolver,
): RestCheckDetailModel | null {
  const { rest, missing } = complianceTimeline(issue, shifts, timeZone);
  if (missing || !rest) return null;
  const comparison = restComparison(issue, rest);
  if (!comparison) return null;
  const youth = issue.rule === "JARBSCHG_13_REST";
  const legal = youth ? undefined : resolver?.resolveLegal(issue.date);
  const regularMinutes = legal?.ok ? legal.value.rules.restPeriod.defaultMinutes : null;
  const dateRange = checkPeriodLabel(rest.endDate, rest.startDate);
  const bounds = calculateTimedShiftBounds(rest.previous, timeZone);
  if (!bounds) return null;
  // Elapsed minutes across the clock change, not wall-clock arithmetic.
  const target = Temporal.Instant.fromEpochMilliseconds(bounds.endEpochMinutes * 60_000)
    .add({ minutes: comparison.minimumMinutes })
    .toZonedDateTimeISO(timeZone);
  const targetDate = target.toPlainDate().toString();
  const clock = target.toPlainTime().toString({ smallestUnit: "minute" });
  return {
    youth,
    targetTime:
      (targetDate === rest.startDate
        ? ""
        : "am " + checkPeriodLabel(targetDate, targetDate) + " ") +
      "um " +
      clock +
      " Uhr",
    rest,
    ...(!youth && issue.workplaceRestMinimum === comparison.minimumMinutes
      ? { agreement: true }
      : {}),
    ...(!youth &&
    issue.workplaceRestMinimum &&
    issue.workplaceRestMinimum > comparison.minimumMinutes
      ? { additionalMinimum: issue.workplaceRestMinimum }
      : {}),
    ...comparison,
    regularMinutes,
    period: dateRange,
  };
}

export function RestCheckDetails({ model }: { readonly model: RestCheckDetailModel }) {
  const palette = usePalette();
  const reference = useCheckReferenceDetail();
  const shortened = model.regularMinutes !== null && model.minimumMinutes < model.regularMinutes;
  const heading = { color: palette.text, ...TYPOGRAPHY.bodyStrong };
  const secondary = reference
    ? { ...CHECK_REFERENCE_TYPOGRAPHY.body, color: reference.secondary }
    : { color: palette.textMuted, ...TYPOGRAPHY.small };
  const row = {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
    gap: SPACING.sm,
  };
  return (
    <CheckDetailStack testID="rest-check-details">
      <CheckDetailHeading
        kind="legal"
        categoryLabel={model.youth ? "Gesetz · Jugendarbeitsschutz" : undefined}
        period={model.period}
        title="Kurze Ruhezeit"
        caption={
          model.agreement
            ? "Ruhezeit · mit betrieblicher Vereinbarung"
            : "Gesetzliche Prüfung · Ruhezeit"
        }
      />
      <CheckDetailCard
        accent={reference?.legalLine ?? palette.legalCheckBorder}
        testID="rest-check-timeline-card"
      >
        <CheckRestTimeline compact={!!reference} rest={model.rest} testID="rest-check-duties" />
      </CheckDetailCard>
      <CheckDetailCard title={reference ? "Einordnung" : "Wie wird das eingeordnet?"}>
        {reference ? (
          <>
            <CheckComparisonRows
              accent={reference.legal}
              rows={[
                [
                  model.youth
                    ? "Mindestdauer"
                    : model.agreement
                      ? "Vereinbart"
                      : shortened
                        ? "Prüfmaßstab mit Ausgleich"
                        : "Prüfmaßstab",
                  comparisonDuration(model.minimumMinutes),
                ],
                [model.youth ? "Eingeplant" : "Erfasst", comparisonDuration(model.rest.minutes)],
                ["Abweichung", comparisonDuration(model.differenceMinutes) + " weniger"],
              ]}
            />
            <Text style={secondary}>
              {model.youth ? (
                "12 Stunden wären " + model.targetTime + " erreicht."
              ) : (
                <>
                  Bei einem Dienstende um {model.rest.previous.endTime} Uhr wären{" "}
                  {model.minimumMinutes % 60 === 0
                    ? model.minimumMinutes / 60 + " Stunden"
                    : comparisonDuration(model.minimumMinutes)}{" "}
                  Ruhezeit {model.targetTime} erreicht.
                </>
              )}
            </Text>
          </>
        ) : (
          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <WarningSymbol />
            <View style={{ flex: 1, gap: SPACING.xs }}>
              <Text style={{ ...heading, color: palette.legalCheckBorder }}>
                Prüfmaßstab unterschritten
              </Text>
              <Text style={secondary}>
                {restDuration(model.differenceMinutes)} unter{" "}
                {shortened ? "der verkürzten Ruhezeit" : "dem verwendeten Prüfmaßstab"}.
              </Text>
            </View>
          </View>
        )}
      </CheckDetailCard>
      <CheckDetailCard disclosure>
        <CheckDetailDisclosure title="Prüfgrundlage">
          {model.youth ? (
            <Text style={secondary}>
              Jugendliche brauchen zwischen zwei Arbeitstagen mindestens 12 Stunden ununterbrochene
              Freizeit.
            </Text>
          ) : (
            <>
              <Text style={secondary}>
                Zwischen zwei Arbeitstagen ist eine ununterbrochene Ruhezeit vorgesehen. Eine
                Verkürzung ist nur unter bestimmten Voraussetzungen möglich.
              </Text>
              {model.regularMinutes !== null && model.regularMinutes !== model.minimumMinutes ? (
                <View style={row}>
                  <Text style={secondary}>Regulär</Text>
                  <Text style={heading}>
                    {reference
                      ? comparisonDuration(model.regularMinutes)
                      : restDuration(model.regularMinutes)}
                  </Text>
                </View>
              ) : null}
              <View style={row}>
                <Text style={secondary}>
                  {shortened ? "Verkürzt · mit Ausgleich" : "Verwendeter Prüfmaßstab"}
                </Text>
                <Text style={heading}>
                  {reference
                    ? comparisonDuration(model.minimumMinutes)
                    : restDuration(model.minimumMinutes)}
                </Text>
              </View>
              {model.additionalMinimum ? (
                <Text style={secondary}>
                  In deinem Betrieb sind mindestens{" "}
                  {formatCheckRestDuration(model.additionalMinimum)} vereinbart.
                </Text>
              ) : null}
              {model.agreement ? (
                <Text style={secondary}>
                  Für diese Dienste verwendet LUNA die Mindestdauer, die du als vereinbart
                  eingetragen hast.
                </Text>
              ) : null}
            </>
          )}
          <View style={row}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={
                model.youth
                  ? "§ 13 JArbSchG · Tägliche Freizeit"
                  : "Arbeitszeitgesetz · § 5 Ruhezeit"
              }
              onPress={() => {
                void Linking.openURL(
                  model.youth ? "https://www.gesetze-im-internet.de/jarbschg/__13.html" : sourceUrl,
                ).catch(() =>
                  Alert.alert(
                    "Quelle nicht geöffnet",
                    "Du kannst die Quelle später erneut öffnen.",
                  ),
                );
              }}
              style={{ minHeight: MINIMUM_TOUCH_TARGET, justifyContent: "center" }}
            >
              <Text style={[secondary, checkSourceLinkStyle(palette)]}>
                {model.youth
                  ? "§ 13 JArbSchG · Tägliche Freizeit"
                  : reference
                    ? "§ 5 ArbZG · Ruhezeit"
                    : "§ 5 ArbZG"}
              </Text>
            </Pressable>
          </View>
        </CheckDetailDisclosure>
      </CheckDetailCard>
      <CheckDetailCard disclosure>
        <CheckDetailDisclosure title="So prüft LUNA">
          <Text style={secondary}>
            LUNA misst die Zeit vom Ende des ersten Dienstes bis zum Beginn des nächsten Dienstes.
            Zeitumstellungen werden berücksichtigt.
          </Text>
          {!model.youth && !model.agreement ? <Text style={secondary}>{exceptions}</Text> : null}
        </CheckDetailDisclosure>
      </CheckDetailCard>
    </CheckDetailStack>
  );
}
