import {
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
} from "react";
import { Keyboard, View } from "react-native";
import { Text } from "@/ui/text";
import type { MonthlyNetPaySettings } from "@/domain/net-pay-profile";
import type { NetPayPensionScheme } from "@/domain/net-pay-automation";
import { NET_PAY_PENSION_OPTIONS, netPayPensionMaxOwnRate } from "@/domain/net-pay-pension-schemes";
import { SPACING } from "@/theme/tokens";
import { usePalette } from "@/theme/palette";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { FormSection, FormStatus, HeaderSaveAction } from "@/ui/form-layout";
import { useProfileLeaveGuard } from "@/features/settings/use-profile-leave-guard";
import { HealthSheet, PensionSheet, insuranceOptions } from "./net-pay-insurance-sheets";
import { NetPayValidity } from "./net-pay-validity";
import { NetPaySettingDate } from "./net-pay-setting-date";
import {
  NetPaySettingAmount,
  NetPaySettingCheck,
  NetPaySettingChoice as NetPayChoice,
  NetPaySettingDetails,
  NetPaySettingField as Field,
  NetPaySettingGroup,
} from "./net-pay-setting-rows";
import {
  NetPayWorkflowAction,
  NetPayWorkflowLink,
  NetPayWorkflowSelect,
  NetPayWorkflowText as NetPayText,
} from "./net-pay-workflow-controls";
import {
  decimalFormValue,
  NET_PAY_SPECIAL_CASE_OPTIONS,
  type NetPayFormValues,
} from "./net-pay-form-values";
import {
  NET_PAY_HEALTH_FORECAST_RATE,
  netPaySetupSettings,
  netPaySetupValues,
  validateNetPaySetupStep,
} from "./net-pay-setup-values";

const YES_NO = [
  { value: true, label: "Ja" },
  { value: false, label: "Nein" },
] as const;
const LEGACY_PAYROLL_CASES = new Set([
  "MINIJOB",
  "MIDIJOB",
  "MULTIPLE_EMPLOYMENTS",
  "PARTIAL_MONTH",
  "PENSIONER",
  "APPRENTICE",
  "ADDITIONAL_DEDUCTIONS",
]);
const GUIDE_LAST_STEP = 4;

export function NetPaySetupForm({
  month,
  initial,
  worksInSaxony,
  churchTaxDefaultPercent,
  busy,
  onSave,
  firstSetup = initial === null,
  onSaved,
  onSkipGuide,
  onValidationFailure,
  renderLayout,
  inline = false,
  onDirtyChange,
}: {
  readonly month: string;
  readonly initial: MonthlyNetPaySettings | null;
  readonly worksInSaxony: boolean;
  readonly churchTaxDefaultPercent: 8 | 9;
  readonly busy: boolean;
  readonly onSave: (settings: MonthlyNetPaySettings, effectiveMonth?: string) => Promise<void>;
  readonly firstSetup?: boolean;
  readonly onSaved?: () => void;
  readonly onSkipGuide?: () => Promise<void>;
  readonly onValidationFailure?: () => void;
  readonly inline?: boolean;
  readonly onDirtyChange?: (dirty: boolean) => void;
  readonly renderLayout?: (layout: {
    readonly content: ReactNode;
    readonly footer: ReactNode;
    readonly locked: boolean;
    readonly headerAction: ReactElement | null;
    readonly guideStep: number | null;
    readonly onGuideBack?: () => void;
  }) => ReactNode;
}) {
  const [guideStep, setGuideStep] = useState<number | null>(onSkipGuide ? 0 : null);
  const palette = usePalette();
  const [form, setForm] = useState(() => netPaySetupValues(initial, worksInSaxony));
  const [effectiveMonth, setEffectiveMonth] = useState(month);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [churchRate, setChurchRate] = useState<8 | 9>(
    initial?.profile.churchTaxRatePercent || churchTaxDefaultPercent,
  );
  const [customHealth, setCustomHealth] = useState(
    !!initial && initial.profile.healthAdditionalRateBps !== 290,
  );
  const [pensionScheme, setPensionScheme] = useState<NetPayPensionScheme | null>(
    initial?.automation?.pensionScheme ?? null,
  );
  const [pensionEmployeeRate, setPensionEmployeeRate] = useState(
    initial?.automation?.pensionEmployeeRateBps == null
      ? ""
      : decimalFormValue(initial.automation.pensionEmployeeRateBps),
  );
  const needsOwnPensionRate =
    pensionScheme !== null && netPayPensionMaxOwnRate(pensionScheme) !== null;
  const showPensionDetails =
    needsOwnPensionRate || pensionScheme === "UNKNOWN" || pensionScheme === "OTHER";
  const [additionalGross, setAdditionalGross] = useState(
    decimalFormValue(initial?.automation?.additionalRecurringGrossCents ?? 0),
  );
  const [additionalNet, setAdditionalNet] = useState(
    decimalFormValue(initial?.automation?.additionalNetDeductionCents ?? 0),
  );
  const locked = busy || saving;
  const storedPayrollCases = NET_PAY_SPECIAL_CASE_OPTIONS.filter(
    ({ value }) => LEGACY_PAYROLL_CASES.has(value) && initial?.specialCases.includes(value),
  );
  const [familyHelp, setFamilyHelp] = useState(false);
  const [insuranceHelp, setInsuranceHelp] = useState(false);
  const submitting = useRef(false);
  const draft = JSON.stringify({
    form,
    effectiveMonth,
    pensionScheme,
    pensionEmployeeRate,
    additionalGross,
    additionalNet,
  });
  const [baseline, setBaseline] = useState(draft);
  const [expanded, setExpanded] = useState(initial === null || initial.version === 1);
  const leave = useProfileLeaveGuard(draft !== baseline, locked);
  useEffect(() => onDirtyChange?.(draft !== baseline), [draft, baseline, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const insurance = form.specialCases?.includes("PRIVATE_INSURANCE")
    ? "PRIVATE_INSURANCE"
    : form.specialCases?.includes("OTHER_INSURANCE_STATUS")
      ? "OTHER_INSURANCE_STATUS"
      : "GKV";
  const specialInsurance = insurance !== "GKV";
  const useSheets = !inline && guideStep === null;
  function changeInsurance(value: (typeof insuranceOptions)[number]["value"]) {
    change("specialCases", [
      ...(form.specialCases ?? []).filter(
        (v) => v !== "PRIVATE_INSURANCE" && v !== "OTHER_INSURANCE_STATUS",
      ),
      ...(value === "GKV" ? [] : [value]),
    ]);
  }
  function changeCustomHealth(custom: boolean) {
    setCustomHealth(custom);
    if (!custom) change("healthAdditionalRate", NET_PAY_HEALTH_FORECAST_RATE);
    setError(null);
  }
  function changePension(value: NetPayPensionScheme) {
    setPensionScheme(value);
    setPensionEmployeeRate("");
    setError(null);
  }
  function change<K extends keyof NetPayFormValues>(key: K, value: NetPayFormValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError(null);
  }
  function buildSettings(gross: string, net: string) {
    return netPaySetupSettings(
      month,
      { ...form, worksInSaxony },
      pensionScheme,
      gross,
      net,
      initial,
      pensionEmployeeRate,
    );
  }
  function moveGuide(step: number | null) {
    Keyboard.dismiss();
    setError(null);
    setGuideStep(step);
  }
  function nextGuideStep() {
    if (locked || guideStep === null) return;
    try {
      if (guideStep === 1 || guideStep === 2) {
        validateNetPaySetupStep(month, guideStep - 1, form);
      } else if (guideStep === 3) {
        buildSettings("0", "0");
      }
      moveGuide(guideStep + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Bitte prüfe deine Angaben.");
      onValidationFailure?.();
    }
  }
  async function skipGuide() {
    if (locked || submitting.current || !onSkipGuide) return;
    submitting.current = true;
    setSaving(true);
    try {
      await onSkipGuide();
      moveGuide(null);
    } catch {
      setError("„Später“ konnte nicht gespeichert werden. Versuch es erneut.");
      onValidationFailure?.();
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  async function save() {
    if (locked || submitting.current) return;
    setError(null);
    try {
      const value = buildSettings(additionalGross, additionalNet);
      Keyboard.dismiss();
      submitting.current = true;
      setSaving(true);
      if (effectiveMonth === month) await onSave(value);
      else await onSave(value, effectiveMonth);
      if (inline) {
        setBaseline(draft);
        onSaved?.();
      } else leave.saved(onSaved);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Die Angaben konnten nicht gesichert werden.",
      );
      onValidationFailure?.();
      if (inline) setExpanded(true);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  const ValidityContainer = inline ? FormSection : NetPaySettingGroup;
  const familyExplanation = (
    <>
      <NetPayWorkflowLink
        onPress={() => setFamilyHelp(!familyHelp)}
        disabled={locked}
        expanded={familyHelp}
      >
        Warum diese Angaben?
      </NetPayWorkflowLink>
      {familyHelp ? (
        <NetPayText>
          Auch erwachsene Kinder zählen. Das beeinflusst deinen Beitrag zur Pflegeversicherung. Der
          steuerliche Kinderfreibetrag ist eine separate Angabe.
        </NetPayText>
      ) : null}
    </>
  );
  const insuranceExplanation = (
    <>
      <NetPayWorkflowLink
        onPress={() => setInsuranceHelp(!insuranceHelp)}
        disabled={locked}
        expanded={insuranceHelp}
      >
        {insuranceHelp ? "Erklärung schließen" : "So rechnen wir"}
      </NetPayWorkflowLink>
      {insuranceHelp ? (
        <NetPayText>
          Voller bezahlter Monat, gesetzliche Versicherungen, geplante Dienste mit mittiger Pause.
          Weitere Abzüge vor Steuer oder Sozialversicherung kann LUNA noch nicht berechnen.
          Sonderzahlungen erfasst du getrennt in der Gehaltsübersicht. Deine Zusatzversorgung steht
          auf der Gehaltsabrechnung und hängt vom Arbeitgeber ab. Das Bundesland allein reicht zur
          Auswahl nicht aus.
        </NetPayText>
      ) : null}
    </>
  );
  const validity =
    !inline || expanded ? (
      <ValidityContainer>
        <NetPayValidity
          compact={!inline}
          month={month}
          firstSetup={firstSetup}
          value={effectiveMonth}
          onChange={setEffectiveMonth}
          disabled={locked}
        />
        {initial?.version === 1 ? (
          <View style={{ padding: inline ? 0 : SPACING.lg }}>
            <NetPayText>
              Deine bisherigen Angaben gelten nur für diesen Monat. Nach dem Speichern werden sie
              auch für folgende Monate übernommen.
            </NetPayText>
          </View>
        ) : null}
      </ValidityContainer>
    ) : null;
  const content = (
    <View style={{ gap: SPACING.xl }}>
      {guideStep === null ? validity : null}
      {guideStep !== null && guideStep > 0 ? (
        <NetPayText>
          Schritt {guideStep} von {GUIDE_LAST_STEP}
        </NetPayText>
      ) : null}
      <FormStatus error={error} />
      {guideStep === 0 ? (
        <View style={{ gap: SPACING.sm }}>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ ...TYPOGRAPHY.screenTitle, color: palette.text }}
          >
            Netto einrichten
          </Text>
          <Text
            maxFontSizeMultiplier={TEXT_MAX_SCALE}
            style={{ ...TYPOGRAPHY.body, color: palette.textMuted }}
          >
            Ein paar Angaben zu Steuern, Familie und Versicherung helfen, dein Netto zu schätzen.
            Vieles findest du auf deiner Gehaltsabrechnung.
          </Text>
        </View>
      ) : null}
      <NetPaySettingsSection
        title="Steuern"
        hidden={guideStep !== null && guideStep !== 1}
        grouped={!inline}
        footer={
          !inline && form.taxClass !== null && form.taxClass <= 4 ? (
            <NetPayText>
              Ohne eigene Angabe verwenden wir 0. Der Kinderfreibetrag beeinflusst Kirchensteuer und
              Solidaritätszuschlag und ist von deiner Kinderzahl getrennt.
            </NetPayText>
          ) : undefined
        }
      >
        <View style={{ gap: inline ? SPACING.lg : 0 }}>
          {inline ? (
            <NetPayWorkflowSelect
              label="Steuerklasse"
              value={form.taxClass === null ? null : String(form.taxClass)}
              disabled={locked}
              options={[1, 2, 3, 4, 5, 6].map((value) => ({
                value: String(value),
                label: String(value),
              }))}
              onChange={(choice) => {
                const value = Number(choice) as NonNullable<NetPayFormValues["taxClass"]>;
                setForm((current) => ({
                  ...current,
                  taxClass: value,
                  factorMode: current.taxClass === value ? current.factorMode : "NONE",
                  factor: current.taxClass === value ? current.factor : "",
                  childAllowance: value >= 5 ? "0" : current.childAllowance,
                }));
                setError(null);
              }}
            />
          ) : (
            <NetPayChoice
              compact={!inline}
              label="Steuerklasse"
              separator={false}
              value={form.taxClass}
              disabled={locked}
              options={[1, 2, 3, 4, 5, 6].map((value) => ({ value, label: String(value) }))}
              onChange={(value) => {
                setForm((current) => ({
                  ...current,
                  taxClass: value,
                  factorMode: current.taxClass === value ? current.factorMode : "NONE",
                  factor: current.taxClass === value ? current.factor : "",
                  childAllowance: value >= 5 ? "0" : current.childAllowance,
                }));
                setError(null);
              }}
            />
          )}
          {inline ? (
            <NetPayWorkflowSelect
              label="Kirchensteuer"
              value={form.churchTaxRate === null ? null : String(form.churchTaxRate)}
              disabled={locked}
              options={[
                { value: "0", label: "Keine" },
                { value: "8", label: "8 %" },
                { value: "9", label: "9 %" },
              ]}
              onChange={(choice) => {
                const rate = Number(choice) as 0 | 8 | 9;
                if (rate) setChurchRate(rate);
                change("churchTaxRate", rate);
              }}
            />
          ) : (
            <NetPayChoice
              compact={!inline}
              label="Zahlst du Kirchensteuer?"
              value={form.churchTaxRate === null ? null : form.churchTaxRate !== 0}
              disabled={locked}
              options={YES_NO}
              onChange={(yes) => change("churchTaxRate", yes ? churchRate : 0)}
            />
          )}
          {!inline && form.churchTaxRate ? (
            <>
              <NetPayChoice
                compact={!inline}
                label="Dein Wohnort"
                value={churchRate === 8}
                disabled={locked}
                options={[
                  { value: true, label: "Bayern / Baden-Württemberg" },
                  { value: false, label: "Anderes Bundesland" },
                ]}
                onChange={(eight) => {
                  setChurchRate(eight ? 8 : 9);
                  change("churchTaxRate", eight ? 8 : 9);
                }}
              />
            </>
          ) : null}
          {!inline || expanded ? (
            <>
              {form.taxClass !== null && form.taxClass <= 4 ? (
                <>
                  <Field
                    compact={!inline}
                    label="Kinderfreibetrag laut Gehaltsabrechnung"
                    title="Kinderfreibetrag"
                    numberEditor={{ title: "Kinderfreibetrag", steps: [0.5, 1, 2] }}
                    caption={inline ? undefined : "Laut Gehaltsabrechnung"}
                    value={form.childAllowance}
                    onChangeText={(value) => change("childAllowance", value)}
                    editable={!locked}
                    keyboardType="decimal-pad"
                  />
                  {inline ? (
                    <NetPayText>
                      Ohne eigene Angabe verwenden wir 0. Der Kinderfreibetrag beeinflusst
                      Kirchensteuer und Solidaritätszuschlag und ist von deiner Kinderzahl getrennt.
                    </NetPayText>
                  ) : null}
                </>
              ) : null}
              <NetPaySettingAmount
                compact={!inline}
                title="Steuerfreibetrag"
                caption=""
                label="Monatlicher Steuerfreibetrag (€)"
                value={form.monthlyTaxAllowance}
                onChangeText={(value) => change("monthlyTaxAllowance", value)}
                disabled={locked}
              />
              {form.taxClass === 4 ? (
                <>
                  <NetPayChoice
                    compact={!inline}
                    label="Faktorverfahren"
                    value={form.factorMode}
                    disabled={locked}
                    options={[
                      { value: "NONE", label: "Ohne Faktor" },
                      { value: "FACTOR", label: "Mit Faktor" },
                    ]}
                    onChange={(value) => change("factorMode", value)}
                  />
                  {form.factorMode === "FACTOR" ? (
                    <Field
                      compact={!inline}
                      label="Faktor laut Gehaltsabrechnung"
                      title="Faktor"
                      numberEditor={{ title: "Faktor", precision: 3, steps: [0.001, 0.01, 0.1] }}
                      caption={inline ? undefined : "Laut Gehaltsabrechnung"}
                      value={form.factor}
                      onChangeText={(value) => change("factor", value)}
                      editable={!locked}
                      keyboardType="decimal-pad"
                    />
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </View>
      </NetPaySettingsSection>
      {inline ? (
        <NetPayWorkflowLink
          expanded={expanded}
          disabled={locked}
          onPress={() => setExpanded((value) => !value)}
        >
          Weitere Netto-Angaben
        </NetPayWorkflowLink>
      ) : null}
      <NetPaySettingsSection
        title="Familie"
        hidden={guideStep !== null ? guideStep !== 2 : inline && !expanded}
        grouped={!inline}
        footer={inline ? undefined : familyExplanation}
      >
        <View style={{ gap: inline ? SPACING.lg : 0 }}>
          <NetPaySettingDate
            compact={!inline}
            month={effectiveMonth}
            value={form.birthDate}
            disabled={locked}
            onChange={(value) => change("birthDate", value)}
          />
          <NetPayChoice
            compact={!inline}
            label="Hast du Kinder?"
            value={form.isParent}
            disabled={locked}
            options={YES_NO}
            onChange={(yes) => {
              setForm((current) => ({
                ...current,
                isParent: yes,
                childrenUnder25: yes ? current.childrenUnder25 : "0",
              }));
              setError(null);
            }}
          />
          {form.isParent ? (
            <NetPayChoice
              compact={!inline}
              label="Wie viele Kinder sind unter 25?"
              value={Math.min(5, Number(form.childrenUnder25))}
              disabled={locked}
              options={[0, 1, 2, 3, 4, 5].map((value) => ({
                value,
                label: value === 5 ? "5+" : String(value),
              }))}
              onChange={(value) => change("childrenUnder25", String(value))}
            />
          ) : null}
          {inline ? familyExplanation : null}
        </View>
      </NetPaySettingsSection>
      <NetPaySettingsSection
        title="Versicherung & Vorsorge"
        hidden={guideStep !== null ? guideStep !== 3 : inline && !expanded}
        grouped={!inline}
        footer={inline ? undefined : insuranceExplanation}
      >
        <View style={{ gap: inline ? SPACING.lg : 0 }}>
          {useSheets ? (
            <>
              <NetPaySettingDetails
                disabled={locked}
                label="Krankenversicherung"
                value={
                  specialInsurance
                    ? form.specialCases?.includes("PRIVATE_INSURANCE")
                      ? "Privat versichert · Standardprognose nicht verfügbar"
                      : "Abweichender Versicherungsfall · Standardprognose nicht verfügbar"
                    : `Gesetzlich · ${form.healthAdditionalRate} %`
                }
              >
                {(close) => (
                  <HealthSheet
                    disabled={locked}
                    onClose={close}
                    insurance={insurance}
                    onInsurance={changeInsurance}
                    custom={customHealth}
                    onCustom={changeCustomHealth}
                    rate={form.healthAdditionalRate}
                    onRate={(value) => change("healthAdditionalRate", value)}
                  />
                )}
              </NetPaySettingDetails>
              <NetPaySettingDetails
                disabled={locked}
                label="Zusatzversorgung"
                action="auswählen"
                value={
                  pensionScheme === "NONE"
                    ? "Keine Zusatzversorgung"
                    : NET_PAY_PENSION_OPTIONS.find((item) => item.value === pensionScheme)?.label
                }
              >
                {(close) => (
                  <PensionSheet
                    disabled={locked}
                    onClose={close}
                    selected={pensionScheme}
                    onSelect={changePension}
                  />
                )}
              </NetPaySettingDetails>
            </>
          ) : (
            <>
              <NetPayChoice
                compact={!inline}
                label="Versicherungsart"
                separator={guideStep === null}
                value={insurance}
                disabled={locked}
                options={insuranceOptions}
                onChange={changeInsurance}
              />
              {specialInsurance ? (
                <View
                  style={
                    inline
                      ? undefined
                      : { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg }
                  }
                >
                  <NetPayText>
                    {form.specialCases?.includes("PRIVATE_INSURANCE")
                      ? "Privat versichert · Standardprognose nicht verfügbar"
                      : "Abweichender Versicherungsfall · Standardprognose nicht verfügbar"}
                  </NetPayText>
                </View>
              ) : (
                <>
                  <NetPayChoice
                    compact={!inline}
                    label="Beitrag für die Prognose"
                    value={customHealth}
                    disabled={locked}
                    options={[
                      { value: false, label: "Durchschnitt verwenden" },
                      { value: true, label: "Eigener Zusatzbeitrag" },
                    ]}
                    onChange={changeCustomHealth}
                  />
                  {customHealth ? (
                    <Field
                      compact={!inline}
                      label="Zusatzbeitrag deiner Krankenkasse (%)"
                      title="Zusatzbeitrag"
                      numberEditor={{ title: "Zusatzbeitrag", unit: "%", steps: [0.1, 0.5, 1] }}
                      caption={inline ? undefined : "Deiner Krankenkasse · %"}
                      value={form.healthAdditionalRate}
                      onChangeText={(value) => change("healthAdditionalRate", value)}
                      editable={!locked}
                      keyboardType="decimal-pad"
                    />
                  ) : null}
                  {!customHealth ? (
                    <View
                      style={
                        inline
                          ? undefined
                          : { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg }
                      }
                    >
                      <NetPayText>
                        Gesetzlich · Zusatzbeitrag {form.healthAdditionalRate} %
                      </NetPayText>
                    </View>
                  ) : null}
                </>
              )}
              <NetPayWorkflowSelect<NetPayPensionScheme>
                label="Zusatzversorgung"
                luna
                compact={!inline}
                separator
                value={pensionScheme}
                disabled={locked}
                searchable
                options={NET_PAY_PENSION_OPTIONS}
                onChange={changePension}
              />
            </>
          )}
          {inline ? <NetPayText>Die Kasse steht auf deiner Gehaltsabrechnung.</NetPayText> : null}
          {showPensionDetails ? (
            <View
              style={{
                gap: SPACING.lg,
                paddingHorizontal: inline ? 0 : SPACING.lg,
                paddingBottom: inline ? 0 : SPACING.lg,
              }}
            >
              {needsOwnPensionRate ? (
                <>
                  <Field
                    compact={!inline}
                    label="Dein EZVK-Eigenanteil laut Abrechnung (%)"
                    title="EZVK-Eigenanteil"
                    numberEditor={{ title: "EZVK-Eigenanteil", unit: "%", steps: [0.1, 0.5, 1] }}
                    caption={inline ? undefined : "Laut Abrechnung · %"}
                    value={pensionEmployeeRate}
                    onChangeText={(value) => {
                      setPensionEmployeeRate(value);
                      setError(null);
                    }}
                    editable={!locked}
                    keyboardType="decimal-pad"
                    placeholder="Optional · z. B. 1,00"
                  />
                  <NetPayText>
                    Kein eigener Abzug? Trage 0 ein. Unbekannt? Lass das Feld frei.
                  </NetPayText>
                </>
              ) : null}
              {pensionScheme === "UNKNOWN" ||
              pensionScheme === "OTHER" ||
              (needsOwnPensionRate && pensionEmployeeRate.trim() === "") ? (
                <NetPayText>
                  Netto vor Zusatzversorgung · Beiträge und ihre Auswirkungen sind noch offen.
                </NetPayText>
              ) : null}
            </View>
          ) : null}
          {inline ? insuranceExplanation : null}
        </View>
      </NetPaySettingsSection>
      <NetPaySettingsSection
        title="Weitere Angaben"
        hidden={guideStep !== null ? guideStep !== GUIDE_LAST_STEP : inline && !expanded}
        grouped={!inline}
        footer={
          <NetPayText>
            Die Schätzung gilt für eine reguläre Beschäftigung oder eine tarifliche Pflegeausbildung
            im vollen Monat.
          </NetPayText>
        }
      >
        <View style={{ gap: inline ? SPACING.lg : 0 }}>
          {form.specialCases?.includes("ONE_OFF_PAYMENT") ? (
            <View
              style={{
                paddingHorizontal: inline ? 0 : SPACING.lg,
                paddingBottom: inline ? 0 : SPACING.lg,
              }}
            >
              <NetPayText>
                Deine frühere Einmalzahlungsmarkierung bleibt erhalten. Ergänze Betrag und Monat
                unter „Jahressonderzahlung“ in der Gehaltsübersicht.
              </NetPayText>
            </View>
          ) : null}
          <NetPaySettingAmount
            compact={!inline}
            title="Zusätzliche Brutto-Zulage"
            caption={
              inline
                ? "Nur laufende Zulagen ergänzen, die in der Gehaltsauswertung noch fehlen. Sonst 0 lassen."
                : "Nur bisher fehlende Zulagen"
            }
            label="Weitere feste monatliche Zulage (€)"
            value={additionalGross}
            onChangeText={(value) => {
              setAdditionalGross(value);
              setError(null);
            }}
            disabled={locked}
          />
          <NetPaySettingAmount
            compact={!inline}
            title="Abzüge vom Netto"
            caption={inline ? "" : "Nach Steuern und Sozialversicherung"}
            label="Weitere monatliche Netto-Abzüge (€)"
            value={additionalNet}
            onChangeText={(value) => {
              setAdditionalNet(value);
              setError(null);
            }}
            disabled={locked}
          />
          {storedPayrollCases.length > 0 ? (
            <>
              <View style={{ padding: inline ? 0 : SPACING.lg }}>
                <NetPayText>
                  Entferne den Haken, wenn eine gespeicherte Angabe nicht mehr zutrifft.
                </NetPayText>
              </View>
              {storedPayrollCases.map(({ value, label }) => (
                <NetPaySettingCheck
                  key={value}
                  compact={!inline}
                  label={
                    value === "ADDITIONAL_DEDUCTIONS" ? "Weitere Abzüge vor Steuer / SV" : label
                  }
                  checked={form.specialCases?.includes(value) ?? false}
                  disabled={locked}
                  onChange={(checked) => {
                    const cases = form.specialCases ?? [];
                    change(
                      "specialCases",
                      checked ? [...cases, value] : cases.filter((item) => item !== value),
                    );
                  }}
                />
              ))}
            </>
          ) : null}
        </View>
      </NetPaySettingsSection>
      {guideStep === GUIDE_LAST_STEP ? validity : null}
      {guideStep !== null ? (
        <View>
          <NetPayWorkflowAction
            disabled={locked}
            busy={locked}
            onPress={guideStep === GUIDE_LAST_STEP ? () => void save() : nextGuideStep}
          >
            {guideStep === 0
              ? "Fragen starten"
              : guideStep === GUIDE_LAST_STEP
                ? "Speichern"
                : "Weiter"}
          </NetPayWorkflowAction>
          <View style={{ alignItems: "center" }}>
            <NetPayWorkflowLink disabled={locked} onPress={() => void skipGuide()}>
              Später
            </NetPayWorkflowLink>
          </View>
        </View>
      ) : null}
    </View>
  );
  const footer = (
    <NetPayWorkflowAction onPress={() => void save()} disabled={locked} busy={locked}>
      {inline ? "Netto-Angaben speichern" : "Änderungen speichern"}
    </NetPayWorkflowAction>
  );
  return renderLayout ? (
    renderLayout({
      content,
      footer,
      locked,
      guideStep,
      onGuideBack:
        guideStep !== null && guideStep > 0
          ? () => {
              if (!locked) moveGuide(guideStep - 1);
            }
          : undefined,
      headerAction:
        guideStep === null ? (
          <HeaderSaveAction busy={locked} compact label="Speichern" onPress={() => void save()} />
        ) : null,
    })
  ) : (
    <View style={{ gap: SPACING.lg }}>
      {content}
      {guideStep === null ? footer : null}
    </View>
  );
}

function NetPaySettingsSection({
  children,
  title,
  hidden = false,
  grouped = false,
  footer,
}: PropsWithChildren<{
  readonly title: string;
  readonly hidden?: boolean;
  readonly grouped?: boolean;
  readonly footer?: ReactNode;
}>) {
  const palette = usePalette();
  if (hidden) return null;
  return (
    <View style={{ gap: SPACING.sm }}>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={TEXT_MAX_SCALE}
        style={{ color: palette.text, ...TYPOGRAPHY.sectionTitle }}
      >
        {title}
      </Text>
      {grouped ? (
        <NetPaySettingGroup>{children}</NetPaySettingGroup>
      ) : (
        <FormSection>{children}</FormSection>
      )}
      {footer}
    </View>
  );
}
