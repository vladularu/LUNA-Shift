import type { ReactNode, Ref } from "react";
import type { TextInput } from "react-native";

import type { EntryLocation, EntryNotification, ShiftEntry, ShiftType } from "@/domain/types";
import type { SpecialDuty } from "@/domain/special-duty";
import type { AbsencePayFacts } from "@/domain/absence-pay";

export interface ShiftEditOverlayProps {
  readonly specialDutyFields?: ReactNode;
  readonly sickOutage?: readonly [AbsencePayFacts | null, (enabled: boolean) => void] | undefined;
  readonly substitutionBonus?: readonly [string | null, (value: string | null) => void] | undefined;
  readonly specialDutyKind?: SpecialDuty["kind"];
  readonly overview?: ShiftEntry | undefined;
  readonly onOpenBilling?: () => void;
  readonly specialDuty?: SpecialDuty | null;
  readonly children?: ReactNode;
  readonly alarmEnabled: boolean;
  readonly alarmTime?: string | null;
  readonly breakMinutes: string;
  readonly busy: boolean;
  readonly date: string;
  readonly durationMinutes: number | null;
  readonly endTime: string;
  readonly error: string | null;
  readonly location: EntryLocation | null;
  readonly note: string;
  readonly notification: EntryNotification | null;
  readonly onAlarmPress: () => void;
  readonly onBreakMinutesChange: (value: number) => void;
  readonly onBreakPress: () => void;
  readonly onDelete?: (() => void) | undefined;
  readonly onDismiss: () => void;
  readonly onEndTimeChange: (value: string) => void;
  readonly onLocationPress: () => void;
  readonly onNoteChange: (value: string) => void;
  readonly onNotificationChange: (value: EntryNotification | null) => void;
  readonly onNotificationPress: () => void;
  readonly onOvertimeMinutesChange: (value: string) => void;
  readonly onRequestClose: () => Promise<boolean>;
  readonly onShiftTypeChange: (value: ShiftType) => void;
  readonly onStartTimeChange: (value: string) => void;
  readonly onTariffOvertimeConfirmedChange: (value: boolean) => void;
  readonly overtimeInputRef: Ref<TextInput>;
  readonly overtimeMinutes: string;
  readonly shiftColor: string;
  readonly shiftIsTimed: boolean;
  readonly shiftSymbol: string;
  readonly shiftTitle: string;
  readonly shiftType: ShiftType;
  readonly startTime: string;
  readonly tariffOvertimeConfirmed: boolean;
  readonly rosteredOvertime?:
    readonly [boolean | undefined, (answer: boolean | undefined) => void] | undefined;
}
