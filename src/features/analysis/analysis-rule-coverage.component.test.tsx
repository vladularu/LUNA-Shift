import { type PanGesture, type TapGesture } from "react-native-gesture-handler";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { router } from "expo-router";
import { Platform } from "react-native";
import { AnnualDetailsScreen } from "./annual-details-screen";
import { WorktimeDetailsScreen } from "./worktime-details-screen";
import { ComplianceDetailsScreen } from "./compliance-details-screen";
import { WorkplaceDatabase } from "@/features/workplace/store";
import type { SQLiteDatabase } from "expo-sqlite";
import * as MockReact from "react";
import type { ReactElement } from "react";

import holidayPackageValue from "../../../rules/packages/reviewed/de-holidays/2026.json";
import futureHolidayPackageValue from "../../../rules/packages/reviewed/de-holidays/2027.json";
import legalPackageValue from "../../../rules/packages/reviewed/de-arbzg-care/2026-01.json";
import tariffPackageValue from "../../../rules/packages/reviewed/tvoed-vka-bt-k/2026-05.json";
import type {
  MonthlyComplianceResult,
  MonthlyTariffDecision,
  ShiftEntry,
  UserProfile,
} from "@/domain/types";
import * as monthlyAnalysis from "./monthly-analysis";
import { useDeferredMonthlyCompliance } from "./use-monthly-compliance";
import { AnalysisScreen } from "@/features/analysis/analysis-screen";
import { buildAnnualCoreReport } from "@/features/analysis/annual-core-report";
import type { AnnualReport } from "@/features/analysis/annual-report";
import { PremiumDetailsScreen } from "@/features/analysis/premium-details-screen";
import { TariffAssessmentScreen } from "@/features/analysis/tariff-assessment-screen";
import { SalaryScreen } from "@/features/salary/salary-screen";
import { SalaryDetailsScreen } from "@/features/salary/salary-details-screen";
import type {
  RuleHolidayPackage,
  RuleLegalPackage,
  RuleTariffPackage,
} from "@/rules/contracts.generated";
import { createRuleResolver, RuleResolutionError, type RuleResolver } from "@/rules/rule-resolver";
import { AppErrorBoundary } from "@/ui/app-error-boundary";
import { currentMonth, formatMonthTitle } from "@/engine/calendar";
import {
  DEFAULT_SALARY_PAYMENT_PREFERENCES,
  setSalaryPaymentPeriod,
  type SalaryPerspective,
} from "@/domain/salary-payment";

// These rule/navigation scenarios use an explicitly confirmed same-month payment schedule.
const mockSameMonthPaymentPreferences = setSalaryPaymentPeriod(DEFAULT_SALARY_PAYMENT_PREFERENCES, {
  effectiveMonth: "2020-01",
  delays: { PREMIUMS: 0, MONTHLY_ALLOWANCE: 0, HOURLY_ALLOWANCE: 0, OVERTIME: 0, SPECIAL_DUTY: 0 },
});
let mockPaymentPreferences = mockSameMonthPaymentPreferences;
let mockSalaryPerspective: SalaryPerspective = "PAYOUT";
let mockSalaryInputsStatus: "ready" | "loading" | "error" = "ready";
let mockPreparedSalaryPending = false;
jest.mock("@/features/salary/salary-payment-preferences", () => ({
  useSalaryPaymentPreferences: () => {
    const [perspective, setPerspective] = MockReact.useState(mockSalaryPerspective);
    return {
      preferences: mockPaymentPreferences,
      perspective,
      ready: true,
      saving: false,
      error: null,
      setPerspective: (next: SalaryPerspective) => {
        mockSalaryPerspective = next;
        setPerspective(next);
      },
      save: jest.fn(),
      reload: jest.fn(),
    };
  },
}));
let mockMonthFailure: Error | null = null;
const mockSaveEmployment = jest.fn();
// These assertions exercise real rule results; cooperative scheduling has dedicated lifecycle tests.
jest.mock("@/features/analysis/use-prepared-monthly-analysis", () => ({
  usePreparedMonthlyAnalysis: (
    request: import("./monthly-analysis").MonthlyAnalysisRequest | null,
    active: boolean,
  ) => {
    if (request && active && mockMonthFailure) {
      const { MonthPreparationError } = jest.requireActual<
        typeof import("./analysis-preparation-failure")
      >("./analysis-preparation-failure");
      throw new MonthPreparationError(mockMonthFailure);
    }
    const actual = jest.requireActual<typeof import("./monthly-analysis")>("./monthly-analysis");
    return MockReact.useMemo(
      () =>
        request === null
          ? null
          : active
            ? actual.calculateMonthlyAnalysis(
                request.month,
                request.entries,
                request.profile,
                request.tariffDecisions,
                request.workPatternSettings,
                request.ruleResolver,
              )
            : (() => {
                const cached = actual.getCachedMonthlyAnalysis(request);
                if (cached !== null) return cached;
                const steps = actual.calculateMonthlyAnalysisSteps(request);
                while (true) {
                  const next = steps.next();
                  if (next.done) return next.value;
                }
              })(),
      [request, active],
    );
  },
}));
jest.mock("@/features/report-export/report-export-button", () => ({
  ReportExportButton: () => null,
}));
// Form leave protection is covered separately; these scenarios exercise tariff results and routes.
jest.mock("@/features/settings/use-profile-leave-guard", () => ({
  useProfileLeaveGuard: () => ({
    cancel: () => {},
    saved: (onLeave?: () => void) => onLeave?.(),
  }),
}));

// Native modal inset measurements are outside the JS renderer's layout coverage.
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual<typeof import("react-native-safe-area-context")>(
    "react-native-safe-area-context",
  ),
  SafeAreaProvider: ({ children }: MockReact.PropsWithChildren) => children,
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));

const GENERATION_ONE_REVIEWED_RESOLVER = createRuleResolver(
  {
    tariff: [tariffPackageValue as RuleTariffPackage],
    legal: [legalPackageValue as RuleLegalPackage],
    holiday: [holidayPackageValue as RuleHolidayPackage],
  },
  {
    tariff: "tvoed-vka-bt-k",
    legal: "de-arbzg-care",
    holiday: "de-holidays",
  },
);

const FUTURE_HOLIDAY_TARIFF_EXPIRY_RESOLVER = createRuleResolver(
  {
    tariff: [tariffPackageValue as RuleTariffPackage],
    legal: [legalPackageValue as RuleLegalPackage],
    holiday: [
      holidayPackageValue as RuleHolidayPackage,
      futureHolidayPackageValue as RuleHolidayPackage,
    ],
  },
  {
    tariff: "tvoed-vka-bt-k",
    legal: "de-arbzg-care",
    holiday: "de-holidays",
  },
);

const FUTURE_HOLIDAY_MISSING_LEGAL_RESOLVER = createRuleResolver(
  {
    tariff: [tariffPackageValue as RuleTariffPackage],
    legal: [],
    holiday: [
      holidayPackageValue as RuleHolidayPackage,
      futureHolidayPackageValue as RuleHolidayPackage,
    ],
  },
  {
    tariff: "tvoed-vka-bt-k",
    legal: "de-arbzg-care",
    holiday: "de-holidays",
  },
);

const MOCK_TARIFF_PROFILE: UserProfile = {
  federalState: "NW",
  holidayRegion: "NONE",
  weeklyMinutes: 2_310,
  timeZone: "Europe/Berlin",
  regularRotatingNightWork: false,
  sundayHolidayWorkEligible: true,
  allEmploymentWorkRecorded: true,
  tariff: {
    payGroup: "P8",
    payLevel: 4,
    sector: "BT_K",
    tariffRegion: "OTHER",
    fullTimeWeeklyMinutes: 2_310,
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
let mockProfile: UserProfile = MOCK_TARIFF_PROFILE;

const mockCompliance: MonthlyComplianceResult = {
  month: "2027-01",
  criticalCount: 0,
  warningCount: 0,
  infoCount: 0,
  affectedDates: [],
  issues: [],
};

let mockComplianceResult: MonthlyComplianceResult | null = mockCompliance;
let mockCheckError: string | null = null;
let mockEntries: readonly ShiftEntry[] = [];
let mockRuleResolver: RuleResolver = GENERATION_ONE_REVIEWED_RESOLVER;
let mockRouteMonth = "2027-01";
let mockRoutePeriod: "MONTH" | "YEAR" | undefined;
let mockActivePeriod: "MONTH" | "YEAR" = "MONTH";
let mockAnnualSection: string | undefined;
let mockAnnualFatalError: Error | null = null;
let mockAnnualInputFailure: {
  readonly ok: false;
  readonly error: RuleResolutionError;
  readonly failure: RuleResolutionError["failure"];
} | null = null;
let mockAnnualReportValue: AnnualReport | null = null;
const mockAnnualActivation =
  jest.fn<(input: { enabled: boolean; active?: boolean; year: number }) => void>();
let mockAnnualCoreValue: AnnualReport | null = null;
let mockAnnualRuleFailure: {
  readonly ok: false;
  readonly error: RuleResolutionError;
  readonly failure: RuleResolutionError["failure"];
} | null = null;

let mockFocused = true;
const mockFocusContext = MockReact.createContext<boolean | null>(null);
let mockTariffDecisions: readonly MonthlyTariffDecision[] = Object.freeze([]);
const mockWorkPatternSettings = {
  workplaceCoverage: "UNKNOWN",
  assignment: "UNKNOWN",
  updatedAt: null,
};
let mockAnalysisRequest = 0;
let mockAnalysisMonth: string | null = null;
jest.mock("@/features/salary/use-net-pay-profile", () => ({
  useNetPayProfile: () => ({
    status: "ready",
    saved: null,
    timeline: [],
    busy: false,
    error: null,
  }),
}));
jest.mock("./use-annual-net-pay", () => ({
  useAnnualNetPay: (year: number) => ({
    loading: false,
    error: null,
    report: {
      year,
      netCents: null,
      availableMonthCount: 0,
      preliminary: false,
      notes: [],
      salaryForecast:
        year === 2027 ? { payments: [], proposal: null, automatic: false, issue: null } : undefined,
      months: Array.from({ length: 12 }, (_, index) => ({
        month: `${year}-${String(index + 1).padStart(2, "0")}`,
        payout:
          year === 2027 && index === 0
            ? {
                grossCents: 12345,
                baseCents: 12000,
                premiumCents: 345,
                overtimeCents: 0,
                allowanceCents: 0,
                specialDutyCents: 0,
                tariffMonths: [],
              }
            : null,
        netCents: null,
        status: "Noch nicht eingerichtet",
        notes: [],
        preliminary: false,
      })),
    },
  }),
}));
// Input freshness and cross-month sharing are exercised with the real provider in its lifecycle tests.
jest.mock("./analysis-persistent-results", () => ({
  AnalysisPersistentResultsProvider: ({ children }: MockReact.PropsWithChildren) => children,
  useAnalysisPersistentResults: () => null,
}));
jest.mock("./analysis-salary-inputs", () => ({
  AnalysisSalaryInputsProvider: ({ children }: MockReact.PropsWithChildren) => children,
  useAnalysisSalaryInputs: () => ({
    status: mockSalaryInputsStatus,
    saved: null,
    annualPayments: [],
    timeline: [],
    error:
      mockSalaryInputsStatus === "error" ? "Gehaltsangaben konnten nicht geladen werden." : null,
  }),
}));
const mockActiveMonthCoordinator = {
  analysisRequests: {
    getRevision: () => mockAnalysisRequest,
    getMonth: () => mockAnalysisMonth,
    setMonth: jest.fn((month: string) => {
      mockAnalysisMonth = month;
    }),
    getPeriod: () => mockActivePeriod,
    setPeriod: (period: "MONTH" | "YEAR") => {
      mockActivePeriod = period;
    },
    subscribe: () => () => {},
  },
  getMonth: () => mockRouteMonth,
  setMonth: jest.fn((month: string) => month),
};

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: {
    back: jest.fn(),
    push: jest.fn(),
    setParams: jest.fn((next: { month: string; period: "MONTH" | "YEAR" }) => {
      mockRouteMonth = next.month;
      mockRoutePeriod = next.period;
    }),
  },
  useFocusEffect: (effect: () => void | (() => void)) =>
    MockReact.useEffect(() => (mockFocused ? effect() : undefined), [effect, mockFocused]),
  useIsFocused: () => MockReact.useContext(mockFocusContext) ?? mockFocused,
  useLocalSearchParams: () => ({
    month: mockRouteMonth,
    period: mockRoutePeriod,
    section: mockAnnualSection,
  }),
}));

jest.mock("@/application/pflegeshift-provider", () => ({
  usePflegeShiftEntries: () => ({ entries: mockEntries }),
  usePflegeShiftProfile: () => ({ profile: mockProfile, updateProfile: mockSaveEmployment }),
  usePflegeShiftStatus: () => ({ error: null, ready: true, reload: jest.fn() }),
  usePflegeShiftTariff: () => ({
    tariffDecisions: mockTariffDecisions,
    workPatternSettings: mockWorkPatternSettings,
    updateWorkPatternSettings: jest.fn(),
    upsertTariffDecision: jest.fn(),
  }),
  usePflegeShiftTestData: () => ({ testMonths: [] }),
}));

jest.mock("@/application/rule-catalog-runtime-provider", () => ({
  useRuleCatalogRuntime: () => ({ resolver: mockRuleResolver }),
}));

jest.mock("@/features/analysis/use-monthly-compliance", () => ({
  useDeferredMonthlyCompliance: jest.fn(() => ({
    error: mockCheckError,
    result: mockComplianceResult,
    retry: jest.fn(),
  })),
}));

// Queue lifecycle is tested separately; keep rule-coverage assertions deterministic and real.
jest.mock("@/features/analysis/use-prepared-analysis-salary", () => ({
  usePreparedAnalysisSalary: (
    request: import("./analysis-salary").AnalysisSalaryRequest | null,
  ) => {
    const completed = MockReact.useMemo(() => {
      const actual = jest.requireActual<typeof import("./analysis-salary")>("./analysis-salary");
      let result: import("./analysis-salary").PreparedAnalysisSalary | null = null;
      if (request) {
        const { captureRuleComputation } =
          jest.requireActual<typeof import("./rule-computation")>("./rule-computation");
        const calculation = captureRuleComputation(() => {
          const steps = actual.prepareAnalysisSalarySteps(
            request,
            actual.analysisSalaryKey(request),
          );
          while (true) {
            const next = steps.next();
            if (next.done) return next.value;
          }
        });
        if (!calculation.ok)
          return {
            result: null,
            pending: false,
            error: "Die Gehaltsprognose konnte nicht berechnet werden.",
          };
        result = calculation.value;
      }
      return { result, pending: false, error: null };
    }, [request]);
    return request && mockPreparedSalaryPending
      ? { result: null, pending: true, error: null }
      : completed;
  },
}));

jest.mock("@/features/analysis/use-annual-report-inputs", () => ({
  useAnnualReportInputs: () =>
    mockAnnualInputFailure ?? {
      ok: true,
      value: {
        entries: [],
        rangeEnd: "2026-12-31",
        rangeStart: "2026-01-01",
        tariffDecisions: [],
        year: 2026,
      },
    },
}));

jest.mock("@/features/analysis/use-simple-annual-report", () => ({
  useSimpleAnnualReport: (input: { enabled: boolean; active?: boolean; year: number }) => {
    mockAnnualActivation(input);
    return {
      error: null,
      fatalError: mockAnnualFatalError,
      report: mockAnnualReportValue,
      coreReport: mockAnnualCoreValue,
      retry: jest.fn(),
      ruleFailure: mockAnnualRuleFailure,
    };
  },
}));

jest.mock("@/navigation/active-month", () => ({
  useActiveMonthCoordinator: () => mockActiveMonthCoordinator,
}));

function januaryShift(): ShiftEntry {
  return {
    kind: "SHIFT",
    id: "january-shift",
    date: "2027-01-03",
    templateId: null,
    title: "Sonntagsdienst",
    type: "DAY",
    startTime: "08:00",
    endTime: "16:00",
    breakMinutes: 30,
    color: "#207A68",
    symbol: "D",
    note: null,
    overtimeMinutes: 0,
    holidayPremiumMode: "WITH_TIME_OFF",
    revision: 1,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    deletedAt: null,
  };
}

function expectPartialAnalysisShell(
  screen: Awaited<ReturnType<typeof render>>,
  salaryUnavailable = true,
) {
  expect(screen.getByTestId("analysis-month-toolbar")).toBeTruthy();
  if (salaryUnavailable) {
    expect(screen.getByRole("button", { name: /Gehalt, Nicht verfügbar/ })).toBeTruthy();
  } else {
    expect(screen.queryByRole("button", { name: /Gehalt, Nicht verfügbar/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Gehalt, \d/ })).toBeTruthy();
  }
  expect(screen.getByLabelText("Soll: Nicht verfügbar")).toBeTruthy();
  expect(screen.getByLabelText("Stundensaldo: Nicht verfügbar")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText("Diagnosecode: RULE_PACKAGE_NOT_FOUND")).toBeNull();
  expect(screen.queryByText("LUNA Shift konnte nicht angezeigt werden")).toBeNull();
}

async function expectRuleCoverageDiagnostic(component: ReactElement) {
  mockEntries = [januaryShift()];
  const screen = await render(component);

  expect(screen.getByText("Diagnosecode: RULE_PACKAGE_NOT_FOUND")).toBeTruthy();
  expect(screen.queryByText("LUNA Shift konnte nicht angezeigt werden")).toBeNull();
}

async function followNativePeriod(screen: Awaited<ReturnType<typeof render>>) {
  const route = jest.mocked(router.push).mock.calls.at(-1)?.[0] as {
    pathname: string;
    params: { month: string; period: "MONTH" | "YEAR" };
  };
  expect(route.pathname).toBe("/(tabs)/(analysis)/period");
  mockRouteMonth = route.params.month;
  mockRoutePeriod = route.params.period;
  await screen.rerender(
    mockAnnualFatalError ? (
      <AppErrorBoundary>
        <AnalysisScreen />
      </AppErrorBoundary>
    ) : (
      <AnalysisScreen />
    ),
  );
}
async function openAnalysisMode(screen: Awaited<ReturnType<typeof render>>, label: string) {
  await fireEvent.press(screen.getByLabelText(label));
  await followNativePeriod(screen);
}

describe("reviewed Generation 1 rule coverage in analysis screens", () => {
  beforeEach(() => {
    jest
      .spyOn(
        jest.requireActual<typeof import("react-native")>("react-native"),
        "useWindowDimensions",
      )
      .mockReturnValue({ width: 390, height: 844, fontScale: 1, scale: 3 });
    mockPaymentPreferences = mockSameMonthPaymentPreferences;
    mockSalaryInputsStatus = "ready";
    mockPreparedSalaryPending = false;
    mockSalaryPerspective = "PAYOUT";
    mockTariffDecisions = Object.freeze([]);
    mockComplianceResult = mockCompliance;
    mockCheckError = null;
    mockEntries = [];
    mockFocused = true;
    mockAnalysisRequest = 0;
    mockAnalysisMonth = null;
    mockRoutePeriod = undefined;
    mockActivePeriod = "MONTH";
    mockRuleResolver = GENERATION_ONE_REVIEWED_RESOLVER;
    mockRouteMonth = "2027-01";
    mockAnnualSection = undefined;
    mockAnnualFatalError = null;
    mockMonthFailure = null;
    mockAnnualInputFailure = null;
    mockAnnualReportValue = null;
    mockAnnualCoreValue = null;
    mockAnnualRuleFailure = null;
    mockProfile = MOCK_TARIFF_PROFILE;
    mockActiveMonthCoordinator.setMonth.mockClear();
    mockActiveMonthCoordinator.analysisRequests.setMonth.mockClear();
  });

  afterEach(() => {
    jest
      .mocked(jest.requireActual<typeof import("react-native")>("react-native").useWindowDimensions)
      .mockRestore();
  });

  it.each([
    { width: 390, height: 844, fontScale: 0.82, year: false },
    { width: 390, height: 844, fontScale: 1.12, year: false },
    { width: 320, height: 480, fontScale: 3.53, year: true },
  ])(
    "keeps the fixed iOS period controls and complete report at font scale $fontScale",
    async ({ width, height, fontScale, year }) => {
      const dimensions = jest.requireActual<typeof import("react-native")>("react-native");
      jest
        .mocked(dimensions.useWindowDimensions)
        .mockReturnValue({ width, height, fontScale, scale: 3 });
      expect(Platform.OS).toBe("ios");
      mockRouteMonth = "2026-12";
      const screen = await render(<AnalysisScreen />);
      const initialHeader = screen.getByTestId("analysis-month-toolbar");
      expect(within(initialHeader).getByLabelText(/^Vorheriger Monat/)).toBeTruthy();
      expect(within(initialHeader).getByLabelText(/^Nächster Monat/)).toBeTruthy();
      expect(screen.getByText("Arbeitszeit")).toBeTruthy();
      expect(screen.getByTestId("worktime-values")).toHaveStyle({ flexDirection: "row" });
      expect(screen.getByTestId("analysis-card-body-Zuschläge erarbeitet")).toBeTruthy();
      expect(screen.getByTestId("analysis-card-body-Schichten")).toBeTruthy();
      expect(
        within(screen.getByTestId("report-period-scroll")).queryByTestId("analysis-month-toolbar", {
          includeHiddenElements: true,
        }),
      ).toBeNull();
      expect(screen.queryByTestId("report-scrolling-header")).toBeNull();

      if (year) {
        await openAnalysisMode(screen, "Jahresauswertung öffnen");
        const annualHeader = screen.getByTestId("analysis-year-toolbar");
        expect(within(annualHeader).getByLabelText(/^Vorheriges Jahr/)).toBeTruthy();
        expect(within(annualHeader).getByLabelText(/^Nächstes Jahr/)).toBeTruthy();
        await openAnalysisMode(screen, "Monatsauswertung öffnen");
        expect(screen.getByText("Arbeitszeit")).toBeTruthy();
        expect(screen.queryByTestId("report-scrolling-header")).toBeNull();
      }
    },
  );

  it("retains the complete payout card through input loading and projection preparation after returning", async () => {
    mockRouteMonth = "2026-10";
    mockPaymentPreferences = setSalaryPaymentPeriod(DEFAULT_SALARY_PAYMENT_PREFERENCES, {
      effectiveMonth: "2020-01",
      delays: {
        PREMIUMS: 1,
        MONTHLY_ALLOWANCE: 0,
        HOURLY_ALLOWANCE: 1,
        OVERTIME: 1,
        SPECIAL_DUTY: 1,
      },
    });
    mockEntries = [
      { ...januaryShift(), id: "september-paid-shift", date: "2026-09-06" },
      { ...januaryShift(), id: "october-earned-shift", date: "2026-10-04", endTime: "18:00" },
    ];
    const screen = await render(<AnalysisScreen />);
    const salary = screen.getByRole("button", { name: /^Gehalt,/ });
    const label = salary.props.accessibilityLabel;
    expect(screen.getByText("Zeitzuschläge aus September 2026")).toBeTruthy();
    mockFocused = false;
    await screen.rerender(<AnalysisScreen />);
    mockSalaryInputsStatus = "loading";
    mockFocused = true;
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
    expect(screen.getByText("Zeitzuschläge aus September 2026")).toBeTruthy();
    expect(screen.queryByText("Wird berechnet …")).toBeNull();
    mockSalaryInputsStatus = "ready";
    mockPreparedSalaryPending = true;
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
    expect(screen.queryByText("Wird berechnet …")).toBeNull();
    mockPreparedSalaryPending = false;
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
    mockSalaryInputsStatus = "error";
    await screen.rerender(<AnalysisScreen />);
    expect(
      screen.getAllByText("Gehaltsangaben konnten nicht geladen werden.").length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Gehalt, Nicht verfügbar" })).toBeTruthy();
  });

  it("does not reveal a newly selected month until its payout projection is complete", async () => {
    mockRouteMonth = "2026-09";
    const screen = await render(<AnalysisScreen />);
    mockPreparedSalaryPending = true;
    mockRouteMonth = "2026-10";
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByTestId("analysis-month-page-2026-09")).toBeTruthy();
    expect(screen.queryByTestId("analysis-month-page-2026-10")).toBeNull();
    mockPreparedSalaryPending = false;
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByTestId("analysis-month-page-2026-10")).toBeTruthy();
  });

  it("shows the work card immediately on first visit without displaying earned-month fallback pay", async () => {
    mockRouteMonth = "2026-10";
    mockSalaryInputsStatus = "loading";
    const screen = await render(<AnalysisScreen />);
    const expectPartial = () => {
      expect(screen.getByTestId("worktime-values")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Gehalt, Wird berechnet …" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Gehalt, \d/ })).toBeNull();
    };
    expectPartial();
    mockSalaryInputsStatus = "ready";
    mockPreparedSalaryPending = true;
    await screen.rerender(<AnalysisScreen />);
    expectPartial();
    mockPreparedSalaryPending = false;
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gehalt, Wird berechnet …" })).toBeNull();
  });

  it("does not calculate a hidden month and uses the latest month when focused again", async () => {
    const calculate = jest.spyOn(monthlyAnalysis, "calculateMonthlyAnalysis");
    mockFocused = false;
    mockRouteMonth = "2026-09";
    const screen = await render(<AnalysisScreen />);
    expect(calculate).not.toHaveBeenCalled();
    mockEntries = [januaryShift()];
    mockRouteMonth = "2026-10";
    await screen.rerender(<AnalysisScreen />);
    expect(calculate).not.toHaveBeenCalled();
    mockFocused = true;
    await screen.rerender(<AnalysisScreen />);
    expect(calculate).toHaveBeenCalled();
    expect(calculate.mock.calls.at(-1)?.[0]).toBe("2026-10");
    await screen.unmount();
  });

  it("prioritizes changed visible data while retaining both prepared native swipe pages", async () => {
    mockRouteMonth = "2026-09";
    const calculate = jest.spyOn(monthlyAnalysis, "calculateMonthlyAnalysis");
    const screen = await render(<AnalysisScreen />);
    await fireEvent(screen.getByTestId("report-period-pager"), "layout", {
      nativeEvent: { layout: { width: 390, height: 700 } },
    });
    for (const month of ["2026-08", "2026-10"]) {
      expect(
        screen.getByTestId(`analysis-month-page-${month}`, { includeHiddenElements: true }),
      ).toBeTruthy();
    }
    calculate.mockClear();
    mockEntries = [{ ...januaryShift(), date: "2026-09-03" }];
    await screen.rerender(<AnalysisScreen />);
    expect(calculate.mock.calls[0]?.[0]).toBe("2026-09");
    expect(screen.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    const checks = jest.mocked(useDeferredMonthlyCompliance);
    expect(
      checks.mock.calls
        .filter(([request]) => request.enabled && (request.priority ?? 0) < 0)
        .every(([request]) => request.month === "2026-09"),
    ).toBe(true);
    await waitFor(() =>
      expect(
        checks.mock.calls.some(
          ([request]) => request.month === "2026-08" && request.enabled && request.priority === 0,
        ),
      ).toBe(true),
    );
    checks.mockClear();
    await fireEvent(screen.getByTestId("report-period-scroll"), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: 13 * 390, y: 0 } },
    });
    expect(screen.getByTestId("analysis-month-page-2026-10")).toBeTruthy();
    expect(screen.getByLabelText("Ist: 0:00 h")).toBeTruthy();
    expect(
      checks.mock.calls.some(([request]) => request.enabled && request.month === "2026-10"),
    ).toBe(true);
    expect(
      checks.mock.calls
        .filter(([request]) => request.enabled && (request.priority ?? 0) < 0)
        .every(([request]) => request.month === "2026-10"),
    ).toBe(true);
  });

  it("returns a reselected monthly analysis to the current month while retaining monthly mode", async () => {
    mockRouteMonth = "2030-01";
    const screen = await render(<AnalysisScreen />);
    mockAnalysisRequest += 1;
    await screen.rerender(<AnalysisScreen />);
    const present = currentMonth(mockProfile.timeZone);
    expect(mockActiveMonthCoordinator.analysisRequests.setMonth).toHaveBeenLastCalledWith(present);
    expect(screen.getByTestId("analysis-month-toolbar")).toBeTruthy();
    expect(screen.queryByTestId("analysis-year-toolbar")).toBeNull();
  });

  it("pages months and years in both chronological directions without native route pushes", async () => {
    mockRouteMonth = "2030-12";
    const screen = await render(<AnalysisScreen />);
    const measure = () =>
      fireEvent(screen.getByTestId("report-period-pager"), "layout", {
        nativeEvent: { layout: { width: 390, height: 700 } },
      });
    const settle = (index: number) =>
      fireEvent(screen.getByTestId("report-period-scroll"), "momentumScrollEnd", {
        nativeEvent: { contentOffset: { x: index * 390, y: 0 } },
      });
    const calls = jest.mocked(router.push).mock.calls.length;
    await measure();
    expect(
      screen.getAllByTestId("analysis-month-toolbar", { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(
      within(screen.getByTestId("report-period-scroll")).queryByTestId("analysis-month-toolbar", {
        includeHiddenElements: true,
      }),
    ).toBeNull();
    await settle(13);
    expect(screen.getByTestId("analysis-month-page-2031-01")).toBeTruthy();
    await settle(11);
    expect(screen.getByTestId("analysis-month-page-2030-11")).toBeTruthy();
    expect(router.push).toHaveBeenCalledTimes(calls);
    await openAnalysisMode(screen, "Jahresauswertung öffnen");
    await measure();
    expect(
      screen.getAllByTestId("analysis-year-toolbar", { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(
      within(screen.getByTestId("report-period-scroll")).queryByTestId("analysis-year-toolbar", {
        includeHiddenElements: true,
      }),
    ).toBeNull();
    await fireEvent(screen.getByTestId("report-period-scroll"), "scrollBeginDrag");
    await settle(11);
    expect(screen.getByLabelText("Vorheriges Jahr, aktuell 2029")).toBeTruthy();
    await fireEvent(screen.getByTestId("report-period-scroll"), "scrollBeginDrag");
    await settle(13);
    expect(screen.getByLabelText("Vorheriges Jahr, aktuell 2031")).toBeTruthy();
  });

  it("keeps the source report until native paging settles, then exposes the target's explicit check error", async () => {
    mockRouteMonth = "2026-09";
    mockEntries = [{ ...januaryShift(), date: "2026-09-03" }];
    const screen = await render(<AnalysisScreen />);
    await fireEvent(screen.getByTestId("report-period-pager"), "layout", {
      nativeEvent: { layout: { width: 390, height: 700 } },
    });
    expect(screen.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    mockComplianceResult = null;
    await fireEvent.press(screen.getByRole("button", { name: /Nächster Monat/ }));
    expect(screen.getByTestId("analysis-month-page-2026-09")).toBeTruthy();
    expect(
      screen.getByTestId("analysis-month-page-2026-10", { includeHiddenElements: true }),
    ).toBeTruthy();
    mockCheckError = "Prüfung fehlgeschlagen";
    await screen.rerender(<AnalysisScreen />);
    await fireEvent(screen.getByTestId("report-period-scroll"), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: 13 * 390, y: 0 } },
    });
    expect(screen.getByTestId("analysis-month-page-2026-10")).toBeTruthy();
    expect(screen.getByLabelText("Ist: 0:00 h")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dienstplan-Check, Nicht verfügbar" })).toBeTruthy();
  });

  it("returns a reselected yearly analysis to the current year and preserves its mode and month selection", async () => {
    mockRouteMonth = "2030-03";
    const screen = await render(<AnalysisScreen />);
    await openAnalysisMode(screen, "Jahresauswertung öffnen");
    mockAnalysisRequest += 1;
    await screen.rerender(<AnalysisScreen />);
    const presentYear = currentMonth(mockProfile.timeZone).slice(0, 4);
    expect(mockActiveMonthCoordinator.analysisRequests.setMonth).toHaveBeenLastCalledWith(
      `${presentYear}-03`,
    );
    expect(screen.getByTestId("analysis-year-toolbar")).toBeTruthy();
    expect(screen.getByLabelText(`Vorheriges Jahr, aktuell ${presentYear}`)).toBeTruthy();
    expect(screen.queryByTestId("analysis-month-toolbar")).toBeNull();
    await openAnalysisMode(screen, "Monatsauswertung öffnen");
    expect(screen.getByTestId(`analysis-month-page-${presentYear}-03`)).toBeTruthy();
  });

  it("keeps the check reachable after a monthly calculation failure and retries the selected month", async () => {
    mockRouteMonth = "2026-11";
    mockMonthFailure = new Error("RUST_MONTH_INPUT_CHANGED");
    const screen = await render(
      <AppErrorBoundary>
        <AnalysisScreen />
      </AppErrorBoundary>,
    );
    expect(await screen.findByText("Monatsauswertung derzeit unvollständig")).toBeTruthy();
    await fireEvent.press(screen.getByText("Dienstplan-Check öffnen"));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/compliance-details",
      params: { month: "2026-11" },
    });
    mockMonthFailure = null;
    await fireEvent.press(screen.getByText("Berechnung erneut versuchen"));
    expect(await screen.findByRole("button", { name: /^Dienstplan-Check,/ })).toBeTruthy();
  });

  it("retains a tab-reset request while a detail page is focused and applies it when the overview returns", async () => {
    mockRouteMonth = "2030-03";
    const screen = await render(<AnalysisScreen />);
    mockFocused = false;
    await screen.rerender(<AnalysisScreen />);
    mockActiveMonthCoordinator.analysisRequests.setMonth.mockClear();
    mockAnalysisRequest += 1;
    await screen.rerender(<AnalysisScreen />);
    expect(mockActiveMonthCoordinator.analysisRequests.setMonth).not.toHaveBeenCalled();
    mockFocused = true;
    await screen.rerender(<AnalysisScreen />);
    const present = currentMonth(mockProfile.timeZone);
    expect(mockActiveMonthCoordinator.analysisRequests.setMonth).toHaveBeenLastCalledWith(present);
    expect(screen.getByTestId(`analysis-month-page-${present}`)).toBeTruthy();
  });

  it.each([
    ["Dienstplan-Check", "/compliance-details"],
    ["Gehalt", "/salary"],
  ])("opens %s for the selected month and keeps return navigation", async (title, pathname) => {
    mockRouteMonth = "2026-09";
    const screen = await render(<AnalysisScreen />);
    const name = new RegExp(`^${title},`);
    await fireEvent.press(screen.getByRole("button", { name }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname, params: { month: "2026-09" } });
    mockFocused = false;
    await screen.rerender(<AnalysisScreen />);
    mockRouteMonth = "2026-10";
    mockFocused = true;
    await screen.rerender(<AnalysisScreen />);
    await fireEvent.press(screen.getByRole("button", { name }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname, params: { month: "2026-10" } });
  });

  it("shows pending and failed checks without hiding hours or inventing a clear result", async () => {
    mockRouteMonth = "2026-09";
    mockEntries = [{ ...januaryShift(), id: "pending-shift", date: "2026-09-03" }];
    mockComplianceResult = null;
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: "Dienstplan-Check, Wird geprüft …" })).toBeTruthy();
    expect(screen.getByText("Arbeitszeit")).toBeTruthy();
    expect(screen.queryByText("Keine sichtbaren Auffälligkeiten")).toBeNull();
    mockCheckError = "Prüfung fehlgeschlagen";
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: "Dienstplan-Check, Nicht verfügbar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
  });

  it("opens the first workplace questionnaire even when the checks cannot be calculated", async () => {
    mockRouteMonth = "2026-11";
    mockComplianceResult = null;
    mockCheckError = "Prüfung fehlgeschlagen";
    const db = { getFirstAsync: async () => null } as unknown as SQLiteDatabase;
    const screen = await render(
      <WorkplaceDatabase.Provider value={db}>
        <ComplianceDetailsScreen />
      </WorkplaceDatabase.Provider>,
    );
    expect(await screen.findByText("Wie plant ihr eure Dienste?")).toBeTruthy();
    expect(screen.getByText("Meine Regeln ansehen")).toBeTruthy();
    expect(screen.getByText("Arbeitszeitprüfung erneut versuchen")).toBeTruthy();
  });

  it("opens time premiums for a tariff month without shifts", async () => {
    mockRouteMonth = "2026-09";
    mockTariffDecisions = noMonthlyAllowance("2026-09");
    const screen = await render(<SalaryScreen />);
    await openSalaryComponents(screen, "2026-09");
    await openSalaryServicesFromOverview(screen, "2026-09");
    expect(
      screen.getByLabelText(
        "Keine Zeitzuschläge. In diesem Monat wurden keine Zeitzuschläge berechnet.",
      ),
    ).toBeTruthy();
  });

  it("explains a direct premium link for manual salary without inventing zeros", async () => {
    mockProfile = { ...MOCK_TARIFF_PROFILE, tariff: null, manualMonthlyGrossCents: 320000 };
    const screen = await render(<PremiumDetailsScreen />);
    expect(
      screen.getByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("0,00 €")).toBeNull();
  });

  it("shows nursing trainee salary components in the overview instead of manual salary", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      nursingTrainingTariff: { trainingYear: 1, sector: "BT_K", tariffRegion: "OTHER" },
    };
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Zuschläge erarbeitet,/ })).toBeTruthy();
    expect(
      within(screen.getByTestId("analysis-card-body-Zuschläge erarbeitet")).getByText(
        "Zeitzuschläge",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.getByText("Unverbindliche Schätzung")).toBeTruthy();
    expect(screen.queryByText("Monatsbrutto")).toBeNull();
    expect(screen.queryByText("Manuell hinterlegtes Monatsbrutto")).toBeNull();
    await expectStatementBase(screen, "Ausbildungsentgelt", /^1\.490,69/);
  });

  it("opens calculated nursing trainee time premiums from the salary detail view", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      nursingTrainingTariff: { trainingYear: 1, sector: "BT_K", tariffRegion: "OTHER" },
    };
    mockEntries = [
      {
        ...januaryShift(),
        id: "trainee-night",
        date: "2026-10-06",
        title: "Nachtdienst",
        type: "NIGHT",
        startTime: "21:00",
        endTime: "07:00",
        breakMinutes: 60,
      },
    ];
    const salary = await render(<SalaryScreen />);
    await openSalaryComponents(salary, "2026-10");
    expect(salary.getByLabelText(/^Zeitzuschläge: 14,26/)).toBeTruthy();
    await openSalaryServicesFromOverview(salary, "2026-10");
    const premiums = await render(<PremiumDetailsScreen />);
    expect(
      premiums.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(premiums.getAllByText(/14,26/).length).toBeGreaterThan(0);
  });

  it("shows the foreseen tariff basis in the April trainee premium view", async () => {
    mockRouteMonth = "2027-04";
    mockRuleResolver = FUTURE_HOLIDAY_TARIFF_EXPIRY_RESOLVER;
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      nursingTrainingTariff: { trainingYear: 1, sector: "BT_K", tariffRegion: "OTHER" },
    };
    const screen = await render(<PremiumDetailsScreen />);
    expect(screen.getByText("Vorläufig · Tarifstand März 2027")).toBeTruthy();
    expect(screen.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(
      screen.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });

  it("shows TVA-L as training tariff salary in the familiar overview", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvalPflegeTariff: { trainingYear: 1, universityRegion: "WEST" },
    };
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.queryByText("Manuell hinterlegtes Monatsbrutto")).toBeNull();
    await expectStatementBase(screen, "Ausbildungsentgelt", /^1\.440,70/);
  });
  it("keeps TVA-L training pay and grouped night premiums in the existing details", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvalPflegeTariff: { trainingYear: 1, universityRegion: "WEST" },
    };
    mockEntries = [
      {
        ...januaryShift(),
        id: "tval-night",
        date: "2026-10-06",
        type: "NIGHT",
        startTime: "21:00",
        endTime: "07:00",
        breakMinutes: 60,
        overtimeMinutes: 0,
      },
    ];
    const salary = await render(<SalaryScreen />);
    await openSalaryComponents(salary, "2026-10");
    expect(salary.getByText(/TVA-L Pflege · 1\. Ausbildungsjahr/)).toBeTruthy();
    expect(salary.getByText("Ausbildungsentgelt")).toBeTruthy();
    expect(salary.getByLabelText(/^Zeitzuschläge: 13,76/)).toBeTruthy();
    expect(salary.queryByText(/Pflegezulage TVöD-P|TVöD-Zulage/)).toBeNull();
    await openSalaryServicesFromOverview(salary, "2026-10");
    const premiums = await render(<PremiumDetailsScreen />);
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(premiums.getAllByText(/13,76/).length).toBeGreaterThan(0);
    expect(
      premiums.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });
  it("shows TV-H salary in the familiar overview as tariff pay", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvhKrTariff: { payGroup: "KR8", payLevel: 4, fullTimeWeeklyMinutes: 2310 },
    };
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.queryByText("Manuell hinterlegtes Monatsbrutto")).toBeNull();
    await expectStatementBase(screen, "Grundentgelt", /^4\.108,81/);
  });
  it("shows TV-UK salary in the familiar overview as tariff pay", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvUkNursingTariff: { payGroup: "PUK8", payLevel: 4 },
    };
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.queryByText("Manuell hinterlegtes Monatsbrutto")).toBeNull();
    await expectStatementBase(screen, "Grundentgelt", /^4\.352,00/);
  });
  it("shows TV-H pay and familiar grouped premiums", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvhKrTariff: { payGroup: "KR8", payLevel: 4, fullTimeWeeklyMinutes: 2310 },
    };
    mockEntries = [
      {
        ...januaryShift(),
        id: "uk-night",
        date: "2026-10-05",
        type: "NIGHT",
        startTime: "20:00",
        endTime: "06:00",
        breakMinutes: 0,
        overtimeMinutes: 0,
      },
    ];
    const salary = await render(<SalaryScreen />);
    await openSalaryComponents(salary, "2026-10");
    expect(salary.getByText(/TV-H KR8 · Stufe 4/)).toBeTruthy();
    expect(salary.getByText("Pflegezulage TV-H")).toBeTruthy();
    expect(salary.queryByText("Pflegezulage TVöD-P")).toBeNull();
    expect(salary.queryByRole("button", { name: /Pflegezulage TV-H/ })).toBeNull();
    await openSalaryServicesFromOverview(salary, "2026-10");
    const premiums = await render(<PremiumDetailsScreen />);
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(premiums.getAllByText(/41,85/).length).toBeGreaterThan(0);
    expect(
      premiums.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });
  it("shows TV-UK cash, compulsory time credit and familiar grouped premiums", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvUkNursingTariff: { payGroup: "PUK8", payLevel: 4 },
    };
    mockEntries = [
      {
        ...januaryShift(),
        id: "uk-night",
        date: "2026-10-05",
        type: "NIGHT",
        startTime: "20:00",
        endTime: "06:00",
        breakMinutes: 0,
        overtimeMinutes: 0,
      },
    ];
    const salary = await render(<SalaryScreen />);
    await openSalaryComponents(salary, "2026-10");
    expect(salary.getByText(/TV-UK P-UK8 · Stufe 4/)).toBeTruthy();
    expect(salary.getByText("Pflegezulage TV-UK")).toBeTruthy();
    expect(salary.queryByText("Pflegezulage TVöD-P")).toBeNull();
    expect(salary.queryByRole("button", { name: /Pflegezulage TV-UK/ })).toBeNull();
    await openSalaryServicesFromOverview(salary, "2026-10");
    const premiums = await render(<PremiumDetailsScreen />);
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(premiums.getAllByText(/67,60/).length).toBeGreaterThan(0);
    expect(premiums.getByText(/Zusätzlich 30 Min. Freizeitausgleich/)).toBeTruthy();
    expect(
      premiums.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });
  it("shows TV-L salary in the familiar overview without a manual caption", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "WEST" },
    };
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.queryByText("Manuell hinterlegtes Monatsbrutto")).toBeNull();
    await expectStatementBase(screen, "Grundentgelt", /^4\.052,74/);
  });
  it("shows TV-L allowance read-only and opens grouped premiums from salary", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      tvlKrTariff: { payGroup: "KR8", payLevel: 4, universityRegion: "WEST" },
    };
    mockEntries = [
      {
        ...januaryShift(),
        id: "tvl-night",
        date: "2026-10-06",
        type: "NIGHT",
        startTime: "21:00",
        endTime: "07:00",
        breakMinutes: 60,
      },
    ];
    const salary = await render(<SalaryScreen />);
    await openSalaryComponents(salary, "2026-10");
    expect(salary.getByText(/TV-L KR8 · Stufe 4/)).toBeTruthy();
    expect(salary.getByLabelText(/^Zeitzuschläge: 36,67/)).toBeTruthy();
    expect(salary.getByText("Pflegezulage TV-L")).toBeTruthy();
    expect(salary.queryByText("Pflegezulage TVöD-P")).toBeNull();
    expect(salary.queryByRole("button", { name: /Pflegezulage TV-L/ })).toBeNull();
    await openSalaryServicesFromOverview(salary, "2026-10");
    const premiums = await render(<PremiumDetailsScreen />);
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(premiums.getAllByText(/36,67/).length).toBeGreaterThan(0);
    expect(
      premiums.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });
  it("shows E salary composition in the familiar overview", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      vkaETariff: { payGroup: "E9b", payLevel: 4, sector: "BT_K", tariffRegion: "OTHER" },
    };
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Gehalt,/ })).toBeTruthy();
    expect(
      within(screen.getByTestId("analysis-card-body-Zuschläge erarbeitet")).getByText(
        "Zeitzuschläge",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Brutto geschätzt")).toBeTruthy();
    expect(screen.queryByText("Manuell hinterlegtes Monatsbrutto")).toBeNull();
    await expectStatementBase(screen, "Grundentgelt", /^4\.690,55/);
  });
  it("navigates E salary to grouped calculated premium cards", async () => {
    mockRouteMonth = "2026-10";
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      vkaETariff: { payGroup: "E9b", payLevel: 4, sector: "BT_K", tariffRegion: "OTHER" },
    };
    mockEntries = [
      {
        ...januaryShift(),
        id: "e-night",
        date: "2026-10-06",
        type: "NIGHT",
        startTime: "21:00",
        endTime: "07:00",
        breakMinutes: 60,
      },
    ];
    const salary = await render(<SalaryScreen />);
    await openSalaryComponents(salary, "2026-10");
    expect(salary.getByText(/TVöD E9b · Stufe 4/)).toBeTruthy();
    expect(salary.getByLabelText(/^Zeitzuschläge: 40,18/)).toBeTruthy();
    expect(salary.queryByText("Pflegezulage TVöD-P")).toBeNull();
    await openSalaryServicesFromOverview(salary, "2026-10");
    const premiums = await render(<PremiumDetailsScreen />);
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(premiums.getAllByText(/40,18/).length).toBeGreaterThan(0);
    expect(
      premiums.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });
  it("shows the provisional tariff basis for April E premiums", async () => {
    mockRouteMonth = "2027-04";
    mockRuleResolver = FUTURE_HOLIDAY_TARIFF_EXPIRY_RESOLVER;
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      vkaETariff: { payGroup: "E12", payLevel: 4, sector: "BT_K", tariffRegion: "OTHER" },
    };
    const screen = await render(<PremiumDetailsScreen />);
    expect(screen.getByText("Vorläufig · Tarifstand März 2027")).toBeTruthy();
    expect(screen.getByTestId("net-pay-service-details")).toBeTruthy();
    expect(
      screen.queryByLabelText(
        "Keine tarifliche Berechnung. Für manuell hinterlegtes Gehalt werden keine Zeitzuschläge berechnet.",
      ),
    ).toBeNull();
  });

  it("keeps missing rule coverage local in ComplianceDetailsScreen", async () => {
    await expectRuleCoverageDiagnostic(<ComplianceDetailsScreen />);
  });

  it("keeps January 2027 navigable and shows independent zero values without shifts", async () => {
    mockTariffDecisions = noMonthlyAllowance("2027-01");
    const screen = await render(<AnalysisScreen />);

    expectPartialAnalysisShell(screen, false);
    expect(screen.getByLabelText("Ist: 0:00 h")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: /Nächster Monat/ }));

    expect(router.setParams).toHaveBeenLastCalledWith({ month: "2027-02", period: "MONTH" });
    expect(mockActiveMonthCoordinator.analysisRequests.setMonth).toHaveBeenCalledWith("2027-02");
    expect(
      (await render(<WorktimeDetailsScreen />)).getByLabelText(
        "Noch keine Dienste. Trage Dienste ein, um den Monat auszuwerten.",
      ),
    ).toBeTruthy();
  });

  it("keeps January 2027 shift count and worked time visible without holiday coverage", async () => {
    mockEntries = [januaryShift()];

    const screen = await render(<AnalysisScreen />);

    expectPartialAnalysisShell(screen);
    expect(screen.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    await expectShiftCount(1);
    expect(
      (await render(<WorktimeDetailsScreen />)).getByLabelText("Gesamt, Anzahl 1, Stunden 7:30 h"),
    ).toBeTruthy();
  });

  it("keeps manual salary visible without a valid tariff package", async () => {
    mockRouteMonth = "2027-04";
    mockRuleResolver = FUTURE_HOLIDAY_TARIFF_EXPIRY_RESOLVER;
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: null,
      manualMonthlyGrossCents: 345_050,
    };
    mockEntries = [{ ...januaryShift(), id: "april-shift", date: "2027-04-04" }];

    const analysis = await render(<AnalysisScreen />);
    expect(analysis.getByRole("button", { name: /^Gehalt, 3\.450,50/ })).toBeTruthy();

    const salary = await render(<SalaryScreen />);
    mockAnnualSection = "components";
    await salary.rerender(<SalaryDetailsScreen />);
    expect(salary.queryByText("Diagnosecode: RULE_PACKAGE_NOT_FOUND")).toBeNull();
    expect(salary.getByLabelText(/^Gesamtbrutto:/)).toBeTruthy();
    expect(salary.getByText("Monatsbrutto")).toBeTruthy();
    expect(salary.getByText("Manuell hinterlegt")).toBeTruthy();
    expect(salary.queryByText("Zeitzuschläge")).toBeNull();
  });

  it("does not present missing absence credits as exact zero hours", async () => {
    mockEntries = [
      {
        ...januaryShift(),
        id: "january-vacation",
        type: "VACATION",
        title: "Urlaub",
        startTime: null,
        endTime: null,
        breakMinutes: 0,
      },
    ];

    const screen = await render(<AnalysisScreen />);

    await expectShiftCount(1);
    expect(screen.queryByLabelText("Stunden pro Schicht, Gesamt 0:00 h")).toBeNull();
    expect(screen.getByLabelText("Soll: Nicht verfügbar")).toBeTruthy();
    expect(screen.getByLabelText("Stundensaldo: Nicht verfügbar")).toBeTruthy();
  });

  it("keeps April work time visible alongside provisional gross and premiums", async () => {
    mockRouteMonth = "2027-04";
    mockRuleResolver = FUTURE_HOLIDAY_TARIFF_EXPIRY_RESOLVER;
    mockEntries = [
      {
        ...januaryShift(),
        id: "april-shift",
        date: "2027-04-04",
        title: "Aprildienst",
      },
    ];

    const screen = await render(<AnalysisScreen />);

    expect(screen.getByTestId("analysis-month-toolbar")).toBeTruthy();
    expect(screen.getByText("Brutto vorläufig")).toBeTruthy();
    expect(screen.getAllByText("Vorläufig · Tarifstand März 2027").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Soll: 169:24 h")).toBeTruthy();
    expect(screen.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    expect(screen.getByLabelText("Stundensaldo: −161:54 h")).toBeTruthy();
    await expectShiftCount(1);
    expect(
      (await render(<WorktimeDetailsScreen />)).getByLabelText("Gesamt, Anzahl 1, Stunden 7:30 h"),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps missing rule coverage local in SalaryScreen", async () => {
    await expectRuleCoverageDiagnostic(<SalaryScreen />);
  });

  it("keeps missing rule coverage local in PremiumDetailsScreen", async () => {
    await expectRuleCoverageDiagnostic(<PremiumDetailsScreen />);
  });

  it("keeps allowance review self-contained without employment edits or partial save", async () => {
    mockSaveEmployment.mockClear();
    const screen = await render(<TariffAssessmentScreen />);
    expect(mockSaveEmployment).not.toHaveBeenCalled();
    expect(screen.queryByText("Änderung gilt für")).toBeNull();
    expect(screen.queryByText("Arbeitsmodell bearbeiten")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Schichtzulage selbst festlegen" }));
    expect(
      screen.getByRole("radio", {
        name: "Schichtzulage selbst festlegen: Ständige Wechselschicht",
      }),
    ).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    expect(mockSaveEmployment).not.toHaveBeenCalled();
  });

  it("keeps tariff assessment independent from missing holiday rules", async () => {
    mockEntries = [januaryShift()];
    const screen = await render(<TariffAssessmentScreen />);

    expect(screen.queryByText("Diagnosecode: RULE_PACKAGE_NOT_FOUND")).toBeNull();
    expect(screen.getByRole("button", { name: "Schichtzulage selbst festlegen" })).toBeTruthy();
  });

  it("explains real entries on demand and closes details for a new month", async () => {
    mockRouteMonth = "2026-09";
    mockEntries = ["02", "23", "24"].map((day) => ({
      ...januaryShift(),
      id: day,
      date: `2026-09-${day}`,
      startTime: "21:00",
      endTime: "07:00",
    }));
    const screen = await render(<TariffAssessmentScreen />);
    const name = "Einschätzung erklären";
    expect(screen.getByRole("button", { name, expanded: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name }));
    expect(screen.getByText("Passende Nachtdienstfolge gefunden")).toBeTruthy();
    mockEntries = [];
    await screen.rerender(<TariffAssessmentScreen />);
    expect(screen.getByText("Noch keine passende Nachtdienstfolge erkennbar")).toBeTruthy();
    mockRouteMonth = "2026-10";
    await screen.rerender(<TariffAssessmentScreen />);
    expect(screen.getByRole("button", { name, expanded: false })).toBeTruthy();
  });

  it("does not apply the BT-K explanation to another tariff sector", async () => {
    mockProfile = {
      ...MOCK_TARIFF_PROFILE,
      tariff: { ...MOCK_TARIFF_PROFILE.tariff!, sector: "BT_B" },
    };
    const screen = await render(<TariffAssessmentScreen />);
    expect(screen.queryByText("Einschätzung erklären")).toBeNull();
  });

  it("keeps core, salary and holiday worktime independent from missing legal rules", async () => {
    mockRuleResolver = FUTURE_HOLIDAY_MISSING_LEGAL_RESOLVER;
    mockEntries = [januaryShift()];

    const analysis = await render(<AnalysisScreen />);
    expect(analysis.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    expect(analysis.getByLabelText(/^Soll: (?!Nicht verfügbar)/)).toBeTruthy();
    expect(analysis.getByRole("button", { name: /^Gehalt, \d/ })).toBeTruthy();
    expect(analysis.getByText("Für die Prüfung fehlen Berechnungsdaten.")).toBeTruthy();

    const salary = await render(<SalaryScreen />);
    mockAnnualSection = "components";
    await salary.rerender(<SalaryDetailsScreen />);
    expect(salary.queryByText("Diagnosecode: RULE_PACKAGE_NOT_FOUND")).toBeNull();
    expect(salary.getByText("Grundentgelt")).toBeTruthy();
  });

  it("shows the provisional tariff basis in April premium and allowance details", async () => {
    mockRouteMonth = "2027-04";
    mockRuleResolver = FUTURE_HOLIDAY_TARIFF_EXPIRY_RESOLVER;
    mockEntries = [{ ...januaryShift(), id: "april-shift", date: "2027-04-04" }];

    const premiums = await render(<PremiumDetailsScreen />);
    expect(premiums.getByText("Vorläufig · Tarifstand März 2027")).toBeTruthy();
    expect(premiums.getByTestId("net-pay-service-details")).toBeTruthy();

    const assessment = await render(<TariffAssessmentScreen />);
    expect(assessment.getByText("Vorläufig · Tarifstand März 2027")).toBeTruthy();
    expect(assessment.getByLabelText("Schichtzulage selbst festlegen")).toBeTruthy();
  });

  it.each([
    ["WORK", "/worktime-details"],
    ["CHECK", "/compliance-details"],
    ["PAY", "/salary"],
  ])(
    "opens annual %s month details without changing the parent year",
    async (section, pathname) => {
      mockAnnualSection = section;
      const core = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
      mockAnnualReportValue = {
        ...core,
        complianceCoverageComplete: true,
        criticalCount: 1,
        months: core.months.map((month, index) => ({
          ...month,
          criticalCount: index === 0 ? 1 : 0,
        })),
      };
      const screen = await render(<AnnualDetailsScreen />);
      if (section === "PAY") {
        expect(screen.getByText("Brutto nach Auszahlungsmonat 2027")).toBeTruthy();
        expect(screen.getByRole("button", { name: /^Januar 2027, 123,45/ })).toBeTruthy();
        expect(screen.getByRole("button", { name: /^Februar 2027, Nicht verfügbar/ })).toBeTruthy();
      }
      await fireEvent.press(screen.getByRole("button", { name: /^Januar 2027,/ }));
      expect(router.push).toHaveBeenLastCalledWith({
        pathname,
        params: { month: "2027-01", ...(section === "CHECK" ? { area: "annual" } : {}) },
      });
      expect(mockActiveMonthCoordinator.setMonth).not.toHaveBeenCalled();
    },
  );

  it("opens annual net months in the independent net route", async () => {
    mockAnnualSection = "NET";
    mockAnnualReportValue = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
    const screen = await render(<AnnualDetailsScreen />);
    await fireEvent.press(screen.getByRole("button", { name: /^Januar 2027:/ }));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/net-pay",
      params: { month: "2027-01" },
    });
    expect(mockActiveMonthCoordinator.setMonth).not.toHaveBeenCalled();
  });

  it("opens the daily chart only via the monthly worktime card", async () => {
    mockRouteMonth = "2026-12";
    mockEntries = [{ ...januaryShift(), date: "2026-12-31" }];
    const screen = await render(<AnalysisScreen />);
    expect(screen.getByRole("button", { name: /^Stunden,/ })).toBeEnabled();
    expect(screen.queryByText(/^Grundlage:/)).toBeNull();
    expect(screen.getByLabelText(/^Soll:/)).toBeTruthy();
    expect(screen.getByLabelText(/^Ist:/)).toBeTruthy();
    expect(screen.getByLabelText(/^Stundensaldo:/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Stunden,/ }));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/worktime-details",
      params: { month: "2026-12", section: "MONTH_WORK" },
    });
    await screen.unmount();
    mockAnnualSection = "MONTH_WORK";
    const details = await render(<WorktimeDetailsScreen />);
    const chart = details.getByRole("adjustable", { name: "Monatsverlauf" });
    expect(chart.props.accessibilityValue.now).toBe(31);
    expect(chart.props.accessibilityValue.text).toContain("Ist 7:30 h");
    await act(async () => {
      chart.props.onAccessibilityAction({ nativeEvent: { actionName: "decrement" } });
    });
    expect(details.getByRole("adjustable").props.accessibilityValue.text).toContain("Ist 0:00 h");
    expect(details.getByText("Bis 30. Dezember")).toBeTruthy();
    await fireEvent(chart, "layout", { nativeEvent: { layout: { width: 320, height: 170 } } });
    const tap = () => getByGestureTestId("month-work-tap") as TapGesture;
    const pan = () => getByGestureTestId("month-work-pan") as PanGesture;
    await act(async () => {
      tap().handlers.onEnd?.({ x: 160 } as never, true);
    });
    expect(details.getByText("Bis 16. Dezember")).toBeTruthy();
    await act(async () => {
      pan().handlers.onStart?.({ x: 160 } as never);
      pan().handlers.onUpdate?.({ x: 350 } as never);
    });
    expect(details.getByText("Bis 31. Dezember")).toBeTruthy();
    await act(async () => {
      pan().handlers.onUpdate?.({ x: -10 } as never);
    });
    expect(details.getByText("Bis 1. Dezember")).toBeTruthy();
    await act(async () => {
      pan().handlers.onUpdate?.({ x: 83 } as never);
      pan().handlers.onEnd?.({ x: 83 } as never, true);
    });
    expect(details.getByText("Bis 9. Dezember")).toBeTruthy();
    await act(async () => {
      tap().handlers.onEnd?.({ x: 260 } as never, false);
    });
    expect(details.getByText("Bis 9. Dezember")).toBeTruthy();
    await details.unmount();
    mockAnnualSection = "WORK";
    const annual = await render(<WorktimeDetailsScreen />);
    expect(annual.queryByText("Monatsverlauf")).toBeNull();
    expect(mockActiveMonthCoordinator.setMonth).not.toHaveBeenCalled();
  });

  it("keeps shift counts and hours on the overview and supports existing deep links", async () => {
    mockRouteMonth = "2026-09";
    mockEntries = [{ ...januaryShift(), date: "2026-09-03" }];
    const overview = await render(<AnalysisScreen />);
    expect(overview.queryByRole("button", { name: "Schichten: Details öffnen" })).toBeNull();
    expect(overview.getByRole("header", { name: "Arbeitszeit" })).toBeTruthy();
    expect(overview.getByLabelText("Gesamt, Anzahl 1, Stunden 7:30 h")).toBeTruthy();
    expect(overview.getByText("D")).toBeTruthy();
    expect(overview.getByLabelText("Sonntagsdienst, Anzahl 1, Stunden 7:30 h")).toBeTruthy();
    expect(overview.queryByRole("tab", { name: "Schichten: Anzahl" })).toBeNull();
    await overview.unmount();
    mockActiveMonthCoordinator.setMonth.mockClear();
    mockAnnualSection = "SHIFTS";
    const details = await render(<WorktimeDetailsScreen />);
    expect(details.getByText("Deine Schichten")).toBeTruthy();
    expect(details.getByRole("button", { name: "Zurück zur Auswertung" })).toBeEnabled();
    expect(details.getByLabelText("Sonntagsdienst, Anzahl 1, Stunden 7:30 h")).toBeTruthy();
    expect(details.queryByText("Arbeitszeit")).toBeNull();
    expect(details.queryByRole("tab", { name: "Schichten: Anzahl" })).toBeNull();
    expect(mockActiveMonthCoordinator.setMonth).not.toHaveBeenCalled();
  });

  it("keeps annual shift details and their month destination separate from worktime", async () => {
    mockAnnualSection = "SHIFTS";
    mockAnnualCoreValue = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
    const screen = await render(<AnnualDetailsScreen />);
    expect(screen.getByLabelText("Sonntagsdienst, Anzahl 1, Stunden 7:30 h")).toBeTruthy();
    expect(screen.queryByText("Arbeitszeit")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Januar 2027: 7:30 h" }));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: "/worktime-details",
      params: { month: "2027-01", section: "SHIFTS" },
    });
    expect(mockActiveMonthCoordinator.setMonth).not.toHaveBeenCalled();
  });

  it("rejects incomplete annual links and allows closing", async () => {
    mockAnnualSection = "UNKNOWN";
    const screen = await render(<AnnualDetailsScreen />);
    expect(screen.getByText("Jahresdetails können nicht geöffnet werden")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Schließen" }));
    expect(router.back).toHaveBeenCalled();
  });

  it("keeps pending annual checks and salary out of detail results", async () => {
    mockAnnualCoreValue = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
    mockAnnualSection = "CHECK";
    const screen = await render(<AnnualDetailsScreen />);
    expect(screen.getByText("Die Jahresprüfung wird berechnet …")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zur Auswertung" })).toBeVisible();
    expect(screen.queryByText(/keine Auffälligkeiten erkannt/)).toBeNull();
    mockAnnualSection = "PAY";
    await screen.rerender(<AnnualDetailsScreen />);
    expect(screen.getByText("Das Jahresgehalt wird berechnet …")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Zurück zur Auswertung" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(mockActiveMonthCoordinator.setMonth).not.toHaveBeenCalled();
    expect(screen.queryByText("0,00 €")).toBeNull();
  });

  it.each(["WORK", "CHECK", "PAY", "NET", "PREMIUM", "SHIFTS"])(
    "pauses annual %s work on blur without disabling valid results",
    async (section) => {
      mockAnnualSection = section;
      mockAnnualReportValue = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
      const screen = await render(<AnnualDetailsScreen />);
      expect(mockAnnualActivation).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: true, active: true }),
      );
      mockFocused = false;
      await screen.rerender(<AnnualDetailsScreen />);
      expect(mockAnnualActivation).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: true, active: false }),
      );
      expect(screen.queryByText("Jahresauswertung wird berechnet …")).toBeNull();
      mockFocused = true;
      await screen.rerender(<AnnualDetailsScreen />);
      expect(mockAnnualActivation).toHaveBeenLastCalledWith(
        expect.objectContaining({ enabled: true, active: true }),
      );
    },
  );
  it.each([2026, 2027, 2028])(
    "limits foreground annual work to the selected year %i while neighbors remain mounted",
    async (year) => {
      mockRouteMonth = `${year}-01`;
      mockRoutePeriod = "YEAR";
      mockAnnualActivation.mockClear();
      const screen = await render(<AnalysisScreen />);
      await fireEvent(screen.getByTestId("report-period-pager"), "layout", {
        nativeEvent: { layout: { width: 390, height: 700 } },
      });

      const pages = new Map(mockAnnualActivation.mock.calls.map(([input]) => [input.year, input]));
      expect(pages.size).toBeGreaterThan(1);
      expect([...pages.values()].every((input) => input.enabled)).toBe(true);
      expect(
        [...pages.values()].filter((input) => input.active).map((input) => input.year),
      ).toEqual([year]);
    },
  );

  it("moves foreground annual work with year navigation and pauses all pages on blur", async () => {
    mockRoutePeriod = "YEAR";
    mockAnnualActivation.mockClear();
    const screen = await render(
      <mockFocusContext.Provider value={true}>
        <AnalysisScreen />
      </mockFocusContext.Provider>,
    );
    await fireEvent(screen.getByTestId("report-period-pager"), "layout", {
      nativeEvent: { layout: { width: 390, height: 700 } },
    });
    const initialOffset = screen.getByTestId("report-period-scroll").props.contentOffset.x;
    const foregroundYears = () => {
      const pages = new Map(mockAnnualActivation.mock.calls.map(([input]) => [input.year, input]));
      return [...pages.values()]
        .filter((input) => input.enabled && input.active)
        .map((input) => input.year);
    };
    expect(foregroundYears()).toEqual([2027]);

    await fireEvent.press(screen.getByLabelText(/Nächstes Jahr, aktuell/));
    await fireEvent(screen.getByTestId("report-period-scroll"), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: initialOffset + 390, y: 0 } },
    });
    expect(foregroundYears()).toEqual([2028]);
    await fireEvent.press(screen.getByLabelText(/Vorheriges Jahr, aktuell/));
    await fireEvent(screen.getByTestId("report-period-scroll"), "momentumScrollEnd", {
      nativeEvent: { contentOffset: { x: initialOffset, y: 0 } },
    });
    expect(foregroundYears()).toEqual([2027]);

    mockFocused = false;
    await screen.rerender(
      <mockFocusContext.Provider value={false}>
        <AnalysisScreen />
      </mockFocusContext.Provider>,
    );
    expect(foregroundYears()).toEqual([]);
    mockFocused = true;
    await screen.rerender(
      <mockFocusContext.Provider value={true}>
        <AnalysisScreen />
      </mockFocusContext.Provider>,
    );
    expect(foregroundYears()).toEqual([2027]);
  });

  it("retains a completed yearly report underneath a native detail page", async () => {
    mockAnnualCoreValue = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
    const screen = await render(
      <mockFocusContext.Provider value={true}>
        <AnalysisScreen />
      </mockFocusContext.Provider>,
    );
    await openAnalysisMode(screen, "Jahresauswertung öffnen");
    expect(screen.queryByText("Jahresauswertung wird berechnet …")).toBeNull();
    mockFocused = false;
    // The real hook now retains valid results while inactive (covered in its lifecycle tests).
    await screen.rerender(
      <mockFocusContext.Provider value={false}>
        <AnalysisScreen />
      </mockFocusContext.Provider>,
    );
    expect(mockAnnualActivation).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: true, active: false }),
    );
    expect(screen.queryByText("Jahresauswertung wird berechnet …")).toBeNull();
    expect(screen.getByTestId("analysis-year-toolbar")).toBeTruthy();
  });
  it("keeps year navigation and return to month available while calculating", async () => {
    const screen = await render(<AnalysisScreen />);
    await openAnalysisMode(screen, "Jahresauswertung öffnen");
    expect(screen.getByText("Jahresauswertung wird berechnet …")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Nächstes Jahr, aktuell/));
    expect(screen.getByTestId("analysis-year-toolbar")).toBeTruthy();
    await openAnalysisMode(screen, "Monatsauswertung öffnen");
    expect(screen.queryByText("Jahresauswertung wird berechnet …")).toBeNull();
  });

  it("renders current core content before the complete annual result", async () => {
    mockAnnualCoreValue = buildAnnualCoreReport(2027, [januaryShift()], mockProfile);
    const screen = await render(<AnalysisScreen />);
    await openAnalysisMode(screen, "Jahresauswertung öffnen");
    expect(screen.queryByText("Jahresauswertung wird berechnet …")).toBeNull();
    expect(screen.getByText("Arbeitszeit")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dienstplan-Check, Wird geprüft …" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gehalt, Wird berechnet …" })).toBeTruthy();
    expect(screen.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    expect(screen.getByText("1 Monat mit Einträgen")).toBeTruthy();
    mockAnnualCoreValue = { ...mockAnnualCoreValue, activeMonthCount: 2 };
    await screen.rerender(<AnalysisScreen />);
    expect(screen.getByText("2 Monate mit Einträgen")).toBeTruthy();
  });

  it("keeps annual rule coverage local after switching from a covered month", async () => {
    mockRouteMonth = "2026-08";
    const resolution = GENERATION_ONE_REVIEWED_RESOLVER.resolveHoliday("2027-01-01");
    if (resolution.ok) throw new Error("Expected missing 2027 holiday coverage.");
    const error = new RuleResolutionError(resolution.error);
    mockAnnualRuleFailure = { ok: false, error, failure: error.failure };
    const screen = await render(<AnalysisScreen />);

    await openAnalysisMode(screen, "Jahresauswertung öffnen");

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Jahresauswertung nicht verfügbar")).toBeTruthy();
    expect(screen.getByText("Diagnosecode: RULE_PACKAGE_NOT_FOUND")).toBeTruthy();
  });

  it("does not block annual core metrics when input optimization lacks legal rules", async () => {
    mockRuleResolver = FUTURE_HOLIDAY_MISSING_LEGAL_RESOLVER;
    mockEntries = [januaryShift()];
    const resolution = mockRuleResolver.resolveLegal("2027-01-01");
    if (resolution.ok) throw new Error("Expected missing 2027 legal coverage.");
    const error = new RuleResolutionError(resolution.error);
    mockAnnualInputFailure = { ok: false, error, failure: error.failure };
    mockAnnualReportValue = buildAnnualCoreReport(2027, mockEntries, mockProfile);
    const screen = await render(<AnalysisScreen />);

    await openAnalysisMode(screen, "Jahresauswertung öffnen");

    expect(await screen.findByTestId("analysis-year-toolbar")).toBeTruthy();
    expect(screen.getByLabelText("Ist: 7:30 h")).toBeTruthy();
    expect(screen.queryByText("Jahresauswertung nicht verfügbar")).toBeNull();
  });

  it("keeps the check accessible when annual preparation fails", async () => {
    mockRouteMonth = "2026-08";
    mockAnnualFatalError = new Error("unexpected annual render failure");
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const screen = await render(
      <AppErrorBoundary>
        <AnalysisScreen />
      </AppErrorBoundary>,
    );

    await openAnalysisMode(screen, "Jahresauswertung öffnen");

    expect(await screen.findByText("Jahresauswertung derzeit unvollständig")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dienstplan-Check öffnen" })).toBeTruthy();
    expect(screen.queryByText("Diagnosecode: APP_RENDER_FAILED")).toBeNull();
    consoleError.mockRestore();
  });

  it("rethrows unexpected computation errors", async () => {
    const unexpectedFailure = "unexpected analysis computation failure";
    mockRuleResolver = {
      ...GENERATION_ONE_REVIEWED_RESOLVER,
      resolveHoliday: () => {
        throw new Error(unexpectedFailure);
      },
    };

    await expect(render(<AnalysisScreen />)).rejects.toThrow(unexpectedFailure);
  });
});

it("opens earned premiums directly from their own card with the exact month", async () => {
  mockRouteMonth = "2026-09";
  mockRuleResolver = GENERATION_ONE_REVIEWED_RESOLVER;
  mockEntries = [];
  mockProfile = MOCK_TARIFF_PROFILE;
  mockTariffDecisions = noMonthlyAllowance("2026-09");
  const screen = await render(<AnalysisScreen />);
  expect(screen.queryByRole("button", { name: /^Zeitzuschläge:/ })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: /^Zuschläge erarbeitet,/ }));
  expect(router.push).toHaveBeenLastCalledWith({
    pathname: "/premium-details",
    params: { month: "2026-09" },
  });
  await screen.rerender(<PremiumDetailsScreen />);
  expect(
    screen.getByLabelText(
      "Keine Zeitzuschläge. In diesem Monat wurden keine Zeitzuschläge berechnet.",
    ),
  ).toBeTruthy();
});

async function openSalaryComponents(screen: Awaited<ReturnType<typeof render>>, month: string) {
  expect(screen.getByRole("header", { name: "Gehalt" })).toBeTruthy();
  expect(screen.getByRole("header", { name: "Zusammensetzung" })).toBeTruthy();
  expect(
    within(screen.getByTestId("salary-page-header")).getByText(formatMonthTitle(month)),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Gesamtbrutto:/ })).toBeNull();
}

async function expectStatementBase(
  screen: Awaited<ReturnType<typeof render>>,
  label: string,
  amount: RegExp,
) {
  await screen.rerender(<SalaryScreen />);
  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getAllByText(amount).length).toBeGreaterThan(0);
  expect(screen.getByTestId("salary-payroll-statement")).toBeTruthy();
}

/** A complete empty service month explicitly excludes a conditional monthly allowance. */
function noMonthlyAllowance(month: string): readonly MonthlyTariffDecision[] {
  return [
    {
      month,
      allowanceStatus: "NONE",
      revision: 1,
      confirmedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];
}

async function openSalaryServicesFromOverview(
  screen: Awaited<ReturnType<typeof render>>,
  month: string,
) {
  await screen.rerender(<AnalysisScreen />);
  await fireEvent.press(screen.getByRole("button", { name: /^Zuschläge erarbeitet,/ }));
  expect(router.push).toHaveBeenLastCalledWith({
    pathname: "/premium-details",
    params: { month },
  });
  await screen.rerender(<PremiumDetailsScreen />);
  expect(screen.getAllByText(formatMonthTitle(month)).length).toBeGreaterThan(0);
}

async function expectShiftCount(count: number) {
  const screen = await render(<WorktimeDetailsScreen />);
  expect(screen.getByLabelText(new RegExp("^Gesamt, Anzahl " + count + ", Stunden "))).toBeTruthy();
}
