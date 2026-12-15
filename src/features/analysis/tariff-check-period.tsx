import { tariffCheckCalendar, tariffDayLabel } from "./tariff-check-presentation";
import { Temporal } from "@js-temporal/polyfill";
import { View } from "react-native";
import { Text } from "@/ui/text";
import { ColorBadge } from "@/ui/design-system";
import { RADII } from "@/theme/tokens";
import { CHECK_REFERENCE_TYPOGRAPHY } from "@/theme/typography";
import type { TariffComplianceEvidence } from "@/domain/tariff-compliance";
import type { ShiftEntry } from "@/domain/types";
import { CheckDutyOverview } from "./check-duty-overview";
import { useCheckReferenceDetail } from "./check-detail-layout";
import { checkPeriodLabel } from "./check-period-label";

export function TariffCheckPeriod({
  evidence,
  shifts = [],
  timeZone,
  calendar = tariffCheckCalendar(evidence),
}: {
  readonly evidence: TariffComplianceEvidence;
  readonly shifts?: readonly ShiftEntry[];
  readonly timeZone?: string;
  readonly calendar?: ReturnType<typeof tariffCheckCalendar>;
}) {
  const reference = useCheckReferenceDetail();
  if (!calendar) return <CheckDutyOverview shifts={shifts} timeZone={timeZone} />;
  const { recorded, sunday, dates } = calendar;
  if (reference) {
    return (
      <CheckDayStrip
        dates={dates}
        recorded={recorded}
        sunday={sunday}
        starts={evidence.ruleId === "TARIFF_WEEK_DAYS"}
        shifts={shifts}
      />
    );
  }
  return (
    <CheckDutyOverview
      shifts={shifts}
      dates={dates}
      compact={!sunday}
      timeZone={timeZone}
      testID="tariff-period"
    />
  );
}

export function CheckDayStrip({
  dates,
  recorded,
  sunday = false,
  starts = false,
  shifts = [],
  dutiesForDate,
  testID = "tariff-period",
}: {
  dates: readonly string[];
  recorded: readonly string[];
  sunday?: boolean;
  starts?: boolean;
  shifts?: readonly ShiftEntry[];
  dutiesForDate?: (date: string) => readonly ShiftEntry[];
  testID?: string;
}) {
  const reference = useCheckReferenceDetail();
  if (!reference) return null;
  const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const weekRows = Array.from({ length: Math.ceil(dates.length / 7) }, (_, index) =>
    dates.slice(index * 7, index * 7 + 7),
  );
  return (
    <View testID={testID} style={{ gap: 4 }}>
      {weekRows.map((row) => (
        <View key={row[0]} style={{ flexDirection: "row", gap: 4 }}>
          {row.map((date) => {
            const day = Temporal.PlainDate.from(date);
            const started = recorded.includes(date);
            const duties = dutiesForDate
              ? dutiesForDate(date)
              : started
                ? shifts
                    .filter((shift) => shift.date === date && shift.deletedAt === null)
                    .sort(
                      (a, b) =>
                        (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
                        a.id.localeCompare(b.id),
                    )
                : [];
            return (
              <View
                key={date}
                testID={`${testID}-${date}`}
                accessible
                accessibilityLabel={
                  checkPeriodLabel(date, date) +
                  (started ? (starts ? ", Dienstbeginn erfasst" : ", Dienst erfasst") : ", frei") +
                  duties.map(({ title }) => `, ${title}`).join("")
                }
                style={{
                  flex: 1,
                  minWidth: 0,
                  alignItems: "center",
                  paddingVertical: 7,
                  borderRadius: RADII.small,
                  backgroundColor: started ? reference.tariffSoft : reference.background,
                }}
              >
                <Text
                  style={{
                    ...CHECK_REFERENCE_TYPOGRAPHY.weekday,
                    color: dutiesForDate ? reference.secondary : reference.tariff,
                  }}
                >
                  {sunday ? tariffDayLabel(date) : weekdays[day.dayOfWeek - 1]}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "center",
                    columnGap: 4,
                    rowGap: 2,
                  }}
                >
                  {duties.map(({ id, color, symbol }) => (
                    <View key={id} testID={`check-duty-symbol-${date}-${id}`}>
                      <ColorBadge color={color} label={symbol} size={sunday ? 18 : 14} />
                    </View>
                  ))}
                  <Text
                    style={{
                      ...CHECK_REFERENCE_TYPOGRAPHY.category,
                      color: dutiesForDate ? reference.secondary : reference.tariff,
                    }}
                  >
                    {sunday ? "Dienst" : day.day + "."}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
