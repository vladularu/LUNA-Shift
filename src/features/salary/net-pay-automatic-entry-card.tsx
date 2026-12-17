import { router } from "expo-router";
import { Text } from "@/ui/text";
import { Alert, Pressable, View } from "react-native";
import type { SalaryPaymentProjection } from "@/domain/salary-payment";
import { formatMonthTitle } from "@/engine/calendar";
import Ionicons from "@/ui/icon";
import { NET_PAY_PENSION_LABELS } from "@/domain/net-pay-pension-schemes";
import type { MonthlyNetPaySettings } from "@/domain/net-pay-profile";
import { usePflegeShiftProfile, usePflegeShiftTestData } from "@/application/pflegeshift-provider";
import { useAnnualSalaryForecast } from "./use-annual-salary-forecast";
import {
  dayEditorRoute,
  netPaySettingsRoute,
  salaryDetailsRoute,
  settingsEditorRoute,
  tariffAssessmentRoute,
} from "@/navigation/routes";
import { RADII, SPACING } from "@/theme/tokens";
import { usePalette } from "@/theme/palette";
import { TYPOGRAPHY } from "@/theme/typography";
import { CardSeparator, SurfaceCard } from "@/ui/design-system";
import { SecondaryButton } from "@/ui/form-controls";
import { FormStatus } from "@/ui/form-layout";
import { NetPayText } from "./net-pay-controls";
import { NetPaySalarySummary, NetPaySummaryMetric } from "./net-pay-salary-summary";
import { AnnualSalaryPaymentEditor } from "./annual-salary-payment-editor";
import { annualSalaryGrossCents } from "@/domain/annual-salary-payment";
import { useNetPayProfile } from "./use-net-pay-profile";
import { useAutomaticNetPay } from "./use-automatic-net-pay";
import { NetPayWorkflowAction, NetPayWorkflowText } from "./net-pay-workflow-controls";
import { SalaryNavigationRow, SalaryPremiumCard, SalarySectionCard } from "./salary-ui";

export function NetPayAutomaticEntryCard({
  month,
  proposedGrossCents,
  blocked,
  caption,
  showPremiumDetails = false,
  premiumCents,
  projection,
  allowanceMonth,
}: {
  readonly month: string;
  readonly proposedGrossCents: number | null;
  readonly blocked: boolean;
  readonly caption?: string;
  readonly showPremiumDetails?: boolean;
  readonly premiumCents?: number;
  readonly projection?: SalaryPaymentProjection;
  readonly allowanceMonth?: string | null;
}) {
  const palette = usePalette();
  const { profile } = usePflegeShiftProfile();
  const { testMonths } = usePflegeShiftTestData();
  const data = useNetPayProfile(month, !blocked);
  const annual = useAnnualSalaryForecast(
    Number(month.slice(0, 4)),
    data.annualPayments,
    !blocked && data.status === "ready",
    testMonths,
    month,
  );
  const settings = data.saved?.settings ?? null;
  const configured = settings?.version === 2;
  const forecast = useAutomaticNetPay(
    month,
    settings,
    configured && !blocked && data.status === "ready",
    testMonths,
    data.timeline,
  );
  const available = forecast?.result.status === "available" ? forecast.result : null;
  const openSettings = () => router.push(netPaySettingsRoute(month));
  const components = () => router.push(salaryDetailsRoute(month, "components"));
  const premiums = () => router.push(salaryDetailsRoute(month, "premiums"));
  const showServices = available !== null || showPremiumDetails;
  const showComponentsLink = available === null && proposedGrossCents === null;
  const showPremiumsLink = available === null && showServices && premiumCents === undefined;
  const showSettingsEntry = configured && !blocked && data.status === "ready";
  const showAllowanceLink =
    !blocked &&
    !!(
      profile?.tariff ||
      profile?.vkaETariff ||
      profile?.tvlKrTariff ||
      profile?.tvUkNursingTariff ||
      profile?.tvhKrTariff ||
      profile?.tvalPflegeTariff ||
      profile?.nursingTrainingTariff
    );
  const showBasisLink = !blocked && (available !== null || proposedGrossCents !== null);
  function checkAllowance() {
    const months = projection
      ? [
          ...new Set(
            projection.contributions
              .filter((part) => {
                if (part.group !== "MONTHLY_ALLOWANCE" && part.group !== "HOURLY_ALLOWANCE")
                  return false;
                const source = projection.sources.find((value) => value.month === part.claimMonth)!;
                return part.amountCents > 0 || source.pay.confirmedAllowance === null;
              })
              .map((part) => part.claimMonth),
          ),
        ]
      : [];
    if (months.length <= 1)
      router.push(tariffAssessmentRoute(months[0] ?? allowanceMonth ?? month));
    else
      Alert.alert("Anspruchsmonat wählen", "Welche Zulagenangabe möchtest du prüfen?", [
        ...months.map((claimMonth) => ({
          text: formatMonthTitle(claimMonth),
          onPress: () => router.push(tariffAssessmentRoute(claimMonth)),
        })),
        { text: "Abbrechen", style: "cancel" },
      ]);
  }
  const recovery =
    forecast?.recovery ??
    (forecast?.result.status === "unavailable" && forecast.result.stage === "net-pay"
      ? { kind: "net-settings" as const, month }
      : null);
  function recover() {
    if (recovery?.kind === "entry")
      router.push(dayEditorRoute(recovery.date, "SHIFT", recovery.entryId));
    else if (recovery?.kind === "profile") router.push(settingsEditorRoute(recovery.section));
    else if (recovery?.kind === "net-settings")
      router.push(netPaySettingsRoute(recovery.month ?? month));
  }
  const settingsEntry =
    showSettingsEntry && settings ? (
      <NetPaySettingsEntry settings={settings} disabled={data.busy} onPress={openSettings} />
    ) : null;
  return (
    <>
      <View style={{ gap: SPACING.lg }}>
        {available ? (
          <NetPaySalarySummary
            pay={available.pay}
            pensionOmitted={forecast!.pensionOmitted ?? false}
            annualPayment={forecast?.annualPayment}
            premiums={available.classification}
            caption={caption}
            onGross={components}
            onDeductions={() => router.push(salaryDetailsRoute(month, "deductions"))}
            onPremiums={premiums}
            afterSummary={settingsEntry}
          />
        ) : (
          <>
            <SurfaceCard style={{ padding: SPACING.lg, gap: SPACING.md }}>
              {caption ? (
                <Text style={{ ...TYPOGRAPHY.small, color: palette.textMuted }}>{caption}</Text>
              ) : null}
              {proposedGrossCents !== null ? (
                <NetPaySummaryMetric
                  label="Gesamtbrutto"
                  cents={
                    proposedGrossCents +
                    (settings?.automation?.additionalRecurringGrossCents ?? 0) +
                    annualSalaryGrossCents(month, annual.payments)
                  }
                  onPress={components}
                  large
                />
              ) : null}
              {blocked ? (
                <NetPayText>Für Testdaten gibt es keine Netto-Prognose.</NetPayText>
              ) : data.status === "loading" ? (
                <NetPayText>Netto-Angaben werden geladen …</NetPayText>
              ) : data.status === "error" ? (
                <>
                  <FormStatus error={data.error} />
                  <SecondaryButton onPress={data.reload}>Erneut laden</SecondaryButton>
                </>
              ) : !configured ? (
                <>
                  <NetPayWorkflowText>
                    Gehalt und Dienste sind übernommen. Richte dein Netto einmalig ein.
                  </NetPayWorkflowText>
                  <NetPayWorkflowAction onPress={openSettings} disabled={data.busy}>
                    Netto einmal einrichten
                  </NetPayWorkflowAction>
                  <NetPayWorkflowText>
                    Alle Angaben auf 1 Seite – danach automatisch.
                  </NetPayWorkflowText>
                </>
              ) : (
                <>
                  <NetPayText>
                    {forecast?.result.status === "unavailable"
                      ? forecast.result.reason
                      : "Netto wird berechnet …"}
                  </NetPayText>
                  {forecast?.result.status === "unavailable" && recovery ? (
                    <SecondaryButton onPress={recover}>
                      {recovery.kind === "entry"
                        ? "Dienstzeiten prüfen"
                        : recovery.kind === "net-settings"
                          ? "Netto-Angaben prüfen"
                          : recovery.section === "WORK"
                            ? "Arbeitsprofil prüfen"
                            : "Gehaltsangaben prüfen"}
                    </SecondaryButton>
                  ) : null}
                </>
              )}
            </SurfaceCard>
            {settingsEntry}
            {showServices && premiumCents !== undefined ? (
              <SalaryPremiumCard
                totalCents={premiumCents}
                taxFreeCents={null}
                onPress={premiums}
                grouped
              />
            ) : null}
          </>
        )}
        {configured && settings && profile && !blocked && data.status === "ready" ? (
          <AnnualSalaryPaymentEditor
            key={`${month}:${settings.month}:${data.saved?.revision}:${JSON.stringify(settings.automation?.annualPayments)}`}
            month={month}
            profile={profile}
            settings={settings}
            busy={data.busy}
            onSave={data.save}
            forecastPayments={annual.payments}
            proposal={annual.proposal}
            automatic={annual.automatic}
            onResetAutomatic={data.resetAnnualPayments}
          />
        ) : null}
        {showComponentsLink || showPremiumsLink || showAllowanceLink || showBasisLink ? (
          <SalarySectionCard title="Details">
            {showComponentsLink ? (
              <SalaryNavigationRow title="Gehaltsbestandteile" onPress={components} />
            ) : null}
            {showPremiumsLink ? (
              <>
                {showComponentsLink ? <CardSeparator /> : null}
                <SalaryNavigationRow title="Zeitzuschläge" onPress={premiums} />
              </>
            ) : null}
            {showAllowanceLink ? (
              <>
                {showComponentsLink || showPremiumsLink ? <CardSeparator /> : null}
                <SalaryNavigationRow title="Zulage prüfen" onPress={checkAllowance} />
              </>
            ) : null}
            {showBasisLink ? (
              <>
                {showComponentsLink || showPremiumsLink || showAllowanceLink ? (
                  <CardSeparator />
                ) : null}
                <SalaryNavigationRow
                  title="Berechnungsgrundlagen"
                  onPress={() => router.push(salaryDetailsRoute(month, "basis"))}
                />
              </>
            ) : null}
          </SalarySectionCard>
        ) : null}
        <Text style={{ textAlign: "center", color: palette.textMuted, ...TYPOGRAPHY.footnote }}>
          Prognose aus deinem geplanten Dienstplan.
        </Text>
      </View>
    </>
  );
}

export function NetPaySettingsEntry({
  settings,
  disabled,
  onPress,
  embedded = false,
}: {
  readonly settings: MonthlyNetPaySettings | null;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly embedded?: boolean;
}) {
  const palette = usePalette();
  const p = settings?.profile;
  const family = p?.isParent
    ? p.childrenUnder25 === 0
      ? "Kinder · keine unter 25"
      : `${p.childrenUnder25} ${p.childrenUnder25 === 1 ? "Kind" : "Kinder"} unter 25`
    : "Keine Kinder";
  const insurance = settings?.specialCases?.includes("PRIVATE_INSURANCE")
    ? "privat versichert"
    : settings?.specialCases?.includes("OTHER_INSURANCE_STATUS")
      ? "abweichender Versicherungsstatus"
      : "gesetzlich versichert";
  const pension = NET_PAY_PENSION_LABELS[settings?.automation?.pensionScheme ?? "UNKNOWN"];
  const taxDetails = p
    ? `${p.taxClass}${p.factorPermille === null ? "" : " mit Faktor"} · ${p.churchTaxRatePercent ? "mit" : "ohne"} Kirchensteuer`
    : null;
  const action = settings ? "Bearbeiten" : "Netto einrichten";
  const actionColor = embedded ? palette.text : palette.primary;
  return (
    <Pressable
      testID="net-pay-settings-entry"
      accessibilityRole="button"
      accessibilityLabel={
        taxDetails
          ? `Netto-Einstellungen. Steuerklasse ${taxDetails}. ${family} · ${insurance}. ${pension}. Angaben ansehen und ändern.`
          : "Netto-Einstellungen. Netto einrichten."
      }
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        padding: SPACING.lg,
        gap: SPACING.sm,
        ...(embedded
          ? { backgroundColor: "transparent" }
          : {
              borderWidth: 1,
              borderColor: palette.primary,
              borderRadius: RADII.card,
              borderCurve: "continuous" as const,
              backgroundColor: palette.primarySoft,
            }),
        opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          columnGap: SPACING.sm,
          rowGap: SPACING.xs,
        }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm, flexShrink: 1 }}
        >
          {embedded ? <Ionicons name="options-outline" size={21} color={palette.text} /> : null}
          <Text style={{ flexShrink: 1, color: palette.text, ...TYPOGRAPHY.sectionTitle }}>
            Netto-Einstellungen
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.xs }}>
          {embedded && !settings ? (
            <Text style={{ color: actionColor, ...TYPOGRAPHY.label }}>{action}</Text>
          ) : null}
          <Ionicons
            accessibilityElementsHidden
            name="chevron-forward"
            size={embedded ? 16 : 20}
            color={actionColor}
          />
        </View>
      </View>
      {taxDetails ? (
        <>
          <Text
            style={{
              color: palette.textSecondary,
              ...(embedded ? TYPOGRAPHY.small : TYPOGRAPHY.caption),
            }}
          >
            {embedded ? "Steuerklasse" : "Klasse"} {taxDetails}
          </Text>
          <Text
            style={{
              color: palette.textSecondary,
              ...(embedded ? TYPOGRAPHY.small : TYPOGRAPHY.caption),
            }}
          >
            {family} · {insurance}
          </Text>
        </>
      ) : null}
      {embedded ? null : (
        <Text style={{ color: actionColor, ...TYPOGRAPHY.label }}>Angaben ansehen & ändern</Text>
      )}
    </Pressable>
  );
}
