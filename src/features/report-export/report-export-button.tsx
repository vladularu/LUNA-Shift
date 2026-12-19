import { useEffect, useRef, useState } from "react";
import { Alert, Platform, View } from "react-native";
import { Text } from "@/ui/text";
import { useSQLiteContext } from "expo-sqlite";
import type { SalaryPaymentPreferences } from "@/domain/salary-payment";
import { Temporal } from "@js-temporal/polyfill";
import {
  usePflegeShiftEntries,
  usePflegeShiftProfile,
  usePflegeShiftStatus,
  usePflegeShiftTariff,
  usePflegeShiftTestData,
} from "@/application/pflegeshift-provider";
import { useRuleCatalogRuntime } from "@/application/rule-catalog-runtime-provider";
import { loadTrainingSnapshot } from "@/infrastructure/database/training-repository";
import { readWorkplaceData } from "@/features/workplace/store";
import { useCheckPreferences } from "@/features/settings/check-preferences";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { scheduleIdleWork } from "@/ui/schedule-idle-work";
import { DEFAULT_REPORT_OPTIONS, type ReportDocument, type ReportOptions } from "./report-document";
import { buildReportSteps } from "./report-data";
import { shareReport, type ReportFormat } from "./share-report";
import { ReportExportOptions } from "./report-export-options";
import { SelectionSheet } from "@/ui/selection-sheet";
import { ReportExportError } from "./report-export-error";
import { ReportExportAction } from "./report-export-action";
import { prepareNativeReport } from "./report-native-export";
import { getReportSectionFormatter, type ReportSection } from "./report-native-format";

export function ReportExportButton({
  period,
  variant = "button",
}: {
  readonly period: string;
  readonly variant?: "button" | "icon";
}) {
  const palette = usePalette();
  const db = useSQLiteContext();
  const { ready, error } = usePflegeShiftStatus();
  const { entries } = usePflegeShiftEntries();
  const { profile: savedProfile, calculationProfile } = usePflegeShiftProfile();
  const profile = calculationProfile ?? savedProfile;
  const { tariffDecisions, workPatternSettings } = usePflegeShiftTariff();
  const { testMonths } = usePflegeShiftTestData();
  const { resolver, diagnosis } = useRuleCatalogRuntime();
  const { youthEnabled = false } = useCheckPreferences();
  const [busy, setBusy] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [format, setFormat] = useState<ReportFormat>("PDF");
  const [options, setOptions] = useState<ReportOptions>(DEFAULT_REPORT_OPTIONS);
  const pendingExport = useRef<{ format: ReportFormat; options: ReportOptions } | null>(null);
  const locked = useRef(false);
  const mounted = useRef(true);
  const cancellation = useRef<(() => void) | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancellation.current?.();
    };
  }, []);
  const disabled = busy || !ready || error !== null || profile === null || youthEnabled === null;

  async function exportFormat(format: ReportFormat, selectedOptions: ReportOptions) {
    if (locked.current || !ready || error !== null || profile === null || youthEnabled === null)
      return;
    locked.current = true;
    setBusy(true);
    try {
      const includeChecks = format === "PDF" || selectedOptions.csvContent === "checks";
      const workplace = includeChecks ? await readWorkplaceData(db) : undefined;
      const training =
        includeChecks && period.length === 4 ? await loadTrainingSnapshot(db) : undefined;
      if (!mounted.current) return;
      const createdAt = Temporal.Now.zonedDateTimeISO(profile.timeZone);
      const native = prepareNativeReport(db, {
        period,
        entries,
        profile,
        diagnosis,
        ruleResolver: resolver,
        youthProtection: youthEnabled,
        testMonths,
        workplace,
        training: training ? { ...training, status: "ready", error: null } : undefined,
        format,
        options: selectedOptions,
        observed: createdAt,
      });
      if (native) {
        const report = await native;
        if (mounted.current) await shareReport(report, format, selectedOptions);
        return;
      }
      // Read persistence on demand, when the user starts an export.
      /* eslint-disable @typescript-eslint/no-require-imports */
      const { loadNetPayProfileTimeline } =
        require("@/infrastructure/database/net-pay-profile-repository") as typeof import("@/infrastructure/database/net-pay-profile-repository");
      /* eslint-enable @typescript-eslint/no-require-imports */
      const netPayTimeline =
        format === "PDF" && selectedOptions.includeSalary
          ? await loadNetPayProfileTimeline(db)
          : [];
      let salaryPaymentPreferences: SalaryPaymentPreferences | undefined;
      if (format === "PDF" && selectedOptions.includeSalary) {
        /* eslint-disable @typescript-eslint/no-require-imports */
        const { loadSalaryPaymentPreferences } =
          require("@/infrastructure/database/salary-payment-repository") as typeof import("@/infrastructure/database/salary-payment-repository");
        /* eslint-enable @typescript-eslint/no-require-imports */
        salaryPaymentPreferences = await loadSalaryPaymentPreferences(db);
      }
      if (!mounted.current) return;
      const formatSections = format === "PDF" ? getReportSectionFormatter() : null;
      const sections: ReportSection[] = [];
      const steps = buildReportSteps(
        {
          period,
          entries,
          profile,
          tariffDecisions,
          workPatternSettings,
          ruleResolver: resolver,
          createdAt: createdAt.toString(),
          referenceDate: createdAt.toPlainDate().toString(),
          youthProtection: youthEnabled,
          workplace,
          training: training ? { ...training, status: "ready", error: null } : undefined,
          testMonths,
          netPayTimeline,
          salaryPaymentPreferences,
          netPayProfile: savedProfile ?? undefined,
        },
        formatSections
          ? (section, period, record, data) => sections.push({ section, period, record, data })
          : undefined,
      );
      const report = await new Promise<ReportDocument>((resolve, reject) => {
        const advance = () => {
          try {
            const deadline = performance.now() + 4;
            let step = steps.next();
            let count = 1;
            while (!step.done && count < 24 && performance.now() < deadline) {
              step = steps.next();
              count += 1;
            }
            if (step.done) {
              cancellation.current = null;
              resolve(step.value);
            } else {
              const cancel = scheduleIdleWork(advance);
              cancellation.current = () => {
                cancel();
                reject(new Error("Export abgebrochen."));
              };
            }
          } catch (failure) {
            cancellation.current = null;
            reject(failure);
          }
        };
        const cancel = scheduleIdleWork(advance);
        cancellation.current = () => {
          cancel();
          reject(new Error("Export abgebrochen."));
        };
      });
      if (!mounted.current) return;
      const formatted = formatSections
        ? { ...report, rows: await formatSections(sections) }
        : report;
      if (mounted.current) await shareReport(formatted, format, selectedOptions);
    } catch (failure) {
      if (mounted.current)
        Alert.alert(
          "Export nicht möglich",
          failure instanceof ReportExportError
            ? failure.userMessage
            : "Der Bericht konnte nicht erstellt oder geteilt werden. Bitte versuche es erneut.",
        );
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (Platform.OS !== "ios") return null;
  return (
    <View style={{ gap: SPACING.xs }}>
      {variant === "button" ? (
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{ color: palette.textMuted, ...TYPOGRAPHY.caption }}
        >
          {period.length === 4 ? "Jahresbericht" : "Monatsbericht"} als PDF oder CSV
        </Text>
      ) : null}
      <ReportExportAction
        variant={variant}
        busy={busy}
        disabled={disabled}
        onPress={() => setOptionsOpen(true)}
      />
      <SelectionSheet
        title="Bericht exportieren"
        visible={optionsOpen}
        disabled={busy}
        luna
        useModalBottomInset
        cancelLabel="Schließen"
        onClose={() => {
          setOptionsOpen(false);
          const pending = pendingExport.current;
          pendingExport.current = null;
          if (pending && mounted.current) void exportFormat(pending.format, pending.options);
        }}
      >
        {(dismiss) => (
          <ReportExportOptions
            annual={period.length === 4}
            format={format}
            options={options}
            onFormatChange={setFormat}
            onOptionsChange={setOptions}
            onExport={() => {
              if (pendingExport.current || locked.current) return;
              pendingExport.current = { format, options };
              dismiss();
            }}
          />
        )}
      </SelectionSheet>
    </View>
  );
}
