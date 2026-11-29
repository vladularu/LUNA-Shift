import { View } from "react-native";
import { usePalette } from "@/theme/palette";
import { SPACING } from "@/theme/tokens";
import { TEXT_MAX_SCALE, TYPOGRAPHY } from "@/theme/typography";
import { CardSeparator, SurfaceCard } from "@/ui/design-system";
import { PrimaryButton } from "@/ui/form-controls";
import { LabeledSwitch } from "@/ui/labeled-switch";
import { LunaChoiceMenu } from "@/ui/luna-choice-menu";
import { Text } from "@/ui/text";
import { REPORT_CHECK_SCOPE, type ReportOptions } from "./report-document";
import type { ReportFormat } from "./share-report";

export function ReportExportOptions({
  annual,
  format,
  options,
  onFormatChange,
  onOptionsChange,
  onExport,
}: {
  readonly annual: boolean;
  readonly format: ReportFormat;
  readonly options: ReportOptions;
  readonly onFormatChange: (value: ReportFormat) => void;
  readonly onOptionsChange: (value: ReportOptions) => void;
  readonly onExport: () => void;
}) {
  const palette = usePalette();
  const caption = {
    ...TYPOGRAPHY.caption,
    color: palette.textMuted,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
  };

  return (
    <View style={{ paddingHorizontal: SPACING.lg, gap: SPACING.md }}>
      <SurfaceCard style={{ paddingTop: SPACING.md }}>
        <LunaChoiceMenu<ReportFormat>
          compact
          layout="row"
          label="Dateiformat"
          value={format}
          options={[
            { value: "PDF", label: "PDF" },
            { value: "CSV", label: "CSV" },
          ]}
          onChange={onFormatChange}
          testPrefix="report-export"
        />
        <CardSeparator visible />
        {format === "PDF" ? (
          <>
            <LunaChoiceMenu<ReportOptions["layout"]>
              compact
              layout="row"
              label="Berichtsumfang"
              value={options.layout}
              options={[
                { value: "standard", label: "Standard" },
                { value: "compact", label: "Kompakt" },
              ]}
              onChange={(layout) => onOptionsChange({ ...options, layout })}
              testPrefix="report-export"
            />
            <Text maxFontSizeMultiplier={TEXT_MAX_SCALE} style={caption}>
              {options.layout === "compact"
                ? annual
                  ? "Jahresübersicht mit zwölf Monatszeilen auf einer Seite."
                  : "Monatskalender und wichtigste Summen auf einer Seite."
                : annual
                  ? "Zusammenfassung und zwölf Monatszeilen auf zwei Seiten."
                  : "Zusammenfassung und Dienstliste auf zwei bis drei Seiten."}
            </Text>
            <CardSeparator visible />
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACING.sm,
                paddingHorizontal: SPACING.lg,
                paddingVertical: SPACING.xs,
              }}
            >
              <Text
                accessible={false}
                maxFontSizeMultiplier={TEXT_MAX_SCALE}
                style={{ ...TYPOGRAPHY.body, color: palette.text, flex: 1 }}
              >
                Gehaltsprognose einfügen
              </Text>
              <LabeledSwitch
                label="Gehaltsprognose einfügen"
                value={options.includeSalary}
                onValueChange={(includeSalary) => onOptionsChange({ ...options, includeSalary })}
              />
            </View>
            {options.includeSalary ? (
              <Text maxFontSizeMultiplier={TEXT_MAX_SCALE} style={caption}>
                Brutto und Netto sind Schätzungen, keine Lohnabrechnung.
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <LunaChoiceMenu<NonNullable<ReportOptions["csvContent"]>>
              compact
              layout="row"
              label="CSV-Inhalt"
              value={options.csvContent ?? "entries"}
              options={[
                { value: "entries", label: "Dienstliste" },
                { value: "checks", label: "Dienstplan-Check" },
              ]}
              onChange={(csvContent) => onOptionsChange({ ...options, csvContent })}
              testPrefix="report-export"
            />
            <Text maxFontSizeMultiplier={TEXT_MAX_SCALE} style={caption}>
              {options.csvContent === "checks"
                ? "Alle sichtbaren Befunde mit Zeitraum, Kategorie und Beschreibung."
                : "Eine Zeile pro Dienst, Abwesenheit oder Termin mit Datum, Zeiten, Pause und Zeitgutschrift."}
            </Text>
          </>
        )}
      </SurfaceCard>
      {format === "PDF" ? (
        <Text
          maxFontSizeMultiplier={TEXT_MAX_SCALE}
          style={{ ...TYPOGRAPHY.caption, color: palette.textMuted, paddingHorizontal: SPACING.xs }}
        >
          {REPORT_CHECK_SCOPE}
        </Text>
      ) : null}
      <PrimaryButton shape="pill" onPress={onExport}>
        {`${format} erstellen und teilen`}
      </PrimaryButton>
    </View>
  );
}
