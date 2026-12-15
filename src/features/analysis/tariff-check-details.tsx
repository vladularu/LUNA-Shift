import { CheckComparisonRows } from "./check-comparison-rows";
import type { ReactNode } from "react";
import { Alert, Linking, Pressable, View } from "react-native";
import type { TariffComplianceEvidence } from "@/domain/tariff-compliance";
import type { ShiftEntry } from "@/domain/types";
import { isTariffSourceUrl, TARIFF_SCOPE_SOURCE } from "@/domain/tariff-time-policy";
import { usePalette } from "@/theme/palette";
import { MINIMUM_TOUCH_TARGET, SPACING } from "@/theme/tokens";
import { CHECK_REFERENCE_TYPOGRAPHY, TYPOGRAPHY } from "@/theme/typography";
import { Text } from "@/ui/text";
import { CheckDetailDisclosure } from "./check-detail-disclosure";
import { tariffCheckPresentation, tariffCheckCalendar } from "./tariff-check-presentation";
import { TariffCheckPeriod } from "./tariff-check-period";
import { CheckDutyOverview } from "./check-duty-overview";
import {
  CheckDetailCard,
  checkSourceLinkStyle,
  CheckDetailStack,
  CheckDetailHeading,
  useCheckReferenceDetail,
} from "./check-detail-layout";
import { checkPeriodLabel } from "./check-period-label";

export function tariffCheckStatus(status: TariffComplianceEvidence["status"]): string {
  switch (status) {
    case "REVIEW":
      return "Tarifhinweis";
    case "PENDING":
      return "Geplant oder noch laufend";
    case "UNAVAILABLE":
      return "Tarifprüfung eingeschränkt";
    case "DEVIATION":
      return "Abweichung erkannt";
  }
}

const dateLabel = (date: string) => date.split("-").reverse().join(".");

export function TariffCheckDetails({
  evidence,
  title,
  description,
  missing,
  embedded = false,
  hideServices = false,
  shifts = [],
  timeZone,
}: {
  readonly evidence: TariffComplianceEvidence;
  readonly title: string;
  readonly description: string;
  readonly missing: boolean;
  readonly children?: ReactNode;
  readonly shifts?: readonly ShiftEntry[];
  readonly timeZone?: string;
  readonly embedded?: boolean;
  readonly hideServices?: boolean;
}) {
  const palette = usePalette();
  const reference = useCheckReferenceDetail();
  const heading = { color: palette.text, ...TYPOGRAPHY.small, fontWeight: "500" as const };
  const body = reference
    ? { ...CHECK_REFERENCE_TYPOGRAPHY.body, color: reference.secondary }
    : { color: palette.textMuted, ...TYPOGRAPHY.body };
  const scopeOnly = evidence.source.url === TARIFF_SCOPE_SOURCE.url;
  const calendar = scopeOnly ? null : tariffCheckCalendar(evidence);
  const presentation = tariffCheckPresentation(evidence, title, description);
  const comparison = reference && !missing ? presentation.comparison : undefined;
  const period = `${dateLabel(evidence.period.from).slice(0, evidence.period.from.slice(0, 4) === evidence.period.until.slice(0, 4) ? 6 : undefined)}–${dateLabel(evidence.period.until)}`;
  const sourceLinked = isTariffSourceUrl(evidence.source.url);
  const week = evidence.ruleId === "TARIFF_WEEK_DAYS";
  const method =
    presentation.status === "unavailable"
      ? presentation.limitation
      : week
        ? "LUNA zählt jeden Tag mit Dienstbeginn einmal. Die Woche beginnt am Montag und endet am Sonntag."
        : "LUNA prüft die angezeigten zwei Wochen. Ein Dienst über Mitternacht kann an beiden Tagen zählen.";
  const source = comparison ? (
    <View style={{ gap: SPACING.xs }}>
      <Text style={[body, sourceLinked && checkSourceLinkStyle(palette)]}>
        {evidence.source.title === "TVöD – Besonderer Teil Krankenhäuser"
          ? "TVöD · BT-K"
          : evidence.source.title}{" "}
        · {evidence.source.section}
      </Text>
      <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}>
        Fassung vom {evidence.source.version}
      </Text>
    </View>
  ) : (
    <View style={{ gap: SPACING.xs }}>
      <Text
        style={[
          { color: palette.text, ...TYPOGRAPHY.small },
          sourceLinked && checkSourceLinkStyle(palette),
        ]}
      >
        {evidence.source.title}
      </Text>
      <Text style={body}>{evidence.source.section}</Text>
      <Text style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}>
        Fassung: {evidence.source.version}
      </Text>
    </View>
  );

  return (
    <CheckDetailStack testID="tariff-check-detail-content" embedded={embedded}>
      <CheckDetailHeading
        kind="tariff"
        categoryLabel={comparison ? "Tarif · " + evidence.tariffLabel : undefined}
        period={reference ? checkPeriodLabel(evidence.period.from, evidence.period.until) : period}
        title={presentation.title}
        caption={
          presentation.status === "planned"
            ? "Tarifprüfung · Geplant oder noch laufend"
            : presentation.status === "deviation"
              ? "Tarifprüfung · Abweichung erkannt"
              : "Tarifprüfung"
        }
      />
      <CheckDetailCard
        title={
          reference
            ? calendar?.sunday
              ? "Sonntage im Prüfzeitraum"
              : evidence.ruleId === "TARIFF_FREE_DAYS"
                ? "Dienste im Prüfzeitraum"
                : calendar?.dates.length === 7 && calendar.recorded.length === 7
                  ? "Dienstbeginn an sieben Tagen"
                  : "Dienstbeginn im Prüfzeitraum"
            : undefined
        }
        accent={reference?.tariffLine}
      >
        {scopeOnly ? (
          <CheckDutyOverview shifts={shifts} timeZone={timeZone} />
        ) : (
          <TariffCheckPeriod
            evidence={evidence}
            shifts={shifts}
            timeZone={timeZone}
            calendar={calendar}
          />
        )}
      </CheckDetailCard>
      <CheckDetailCard
        title="Einordnung"
        status={
          presentation.status === "planned" && comparison ? "Geplant oder laufend" : undefined
        }
        accent={reference ? undefined : palette.tariffCheckBorder}
      >
        {reference &&
        ((!comparison && presentation.status === "planned") ||
          presentation.status === "deviation") ? (
          <Text style={body}>{tariffCheckStatus(evidence.status)}</Text>
        ) : null}
        {comparison && reference ? (
          <CheckComparisonRows rows={comparison.rows} accent={reference.tariff} />
        ) : null}
        <Text testID="tariff-check-summary" style={body}>
          {comparison?.detail ?? presentation.summary}
        </Text>
        {presentation.constraints
          .filter((c) => c !== presentation.summary)
          .map((c) => (
            <Text key={c} style={body}>
              {c}
            </Text>
          ))}
        {presentation.status !== "unavailable" ? (
          <Text style={body}>
            {week
              ? "Für den sechsten Tag setzt LUNA betriebliche Gründe voraus."
              : "Ein anderer betrieblicher Bezugszeitraum kann die Einordnung ändern."}
          </Text>
        ) : null}
        {!hideServices && missing ? (
          <Text style={body}>Einige zugehörige Dienste sind nicht mehr verfügbar.</Text>
        ) : null}
      </CheckDetailCard>
      <CheckDetailCard disclosure>
        <CheckDetailDisclosure
          title={reference ? "Prüfgrundlage" : "Quelle & Berechnung"}
          testID="tariff-source-limits"
        >
          {!scopeOnly && evidence.ruleText ? <Text style={body}>{evidence.ruleText}</Text> : null}
          {!comparison ? (
            <Text style={heading}>{scopeOnly ? "Grundlage des Prüfumfangs" : "Quelle"}</Text>
          ) : null}
          {sourceLinked ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={evidence.source.title}
              onPress={() => {
                void Linking.openURL(evidence.source.url).catch(() => {
                  Alert.alert("Link nicht geöffnet", "Du kannst die Quelle später erneut öffnen.");
                });
              }}
              style={{ minHeight: MINIMUM_TOUCH_TARGET, justifyContent: "center" }}
            >
              {source}
            </Pressable>
          ) : (
            source
          )}
        </CheckDetailDisclosure>
      </CheckDetailCard>
      <CheckDetailCard disclosure>
        <CheckDetailDisclosure title="So prüft LUNA" testID="tariff-original-requirements">
          <Text testID="tariff-check-limitation" style={body}>
            {method}
          </Text>
          {presentation.originalDescription &&
          presentation.originalDescription !== presentation.summary ? (
            <Text style={body}>{presentation.originalDescription}</Text>
          ) : null}
          {presentation.originalRequirements.map((condition, index) => (
            <Text
              key={index}
              accessibilityLabel={`Gespeicherte Originalbedingung: ${condition}`}
              style={body}
            >
              {condition}
            </Text>
          ))}
        </CheckDetailDisclosure>
      </CheckDetailCard>
    </CheckDetailStack>
  );
}
