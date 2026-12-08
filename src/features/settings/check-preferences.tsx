import { WorkingTimeYouthProtectionContext } from "@/application/working-time-provider";
import { useSQLiteContext } from "expo-sqlite";
import { WorkplaceDatabase, WorkplaceCalculationSettings } from "@/features/workplace/store";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import {
  loadYouthProtectionPreference,
  saveYouthProtectionPreference,
} from "@/infrastructure/database/preferences-repository";

interface CheckPreferences {
  readonly youthEnabled: boolean | null;
  readonly saveYouth: (enabled: boolean) => Promise<void>;
  readonly error: string | null;
  readonly saving: boolean;
  readonly retry: () => void;
}
// Standalone report renderers remain fail-open: never hide legal/unknown findings.
const Context = createContext<CheckPreferences>({
  youthEnabled: false,
  saveYouth: async () => {
    throw new Error("Prüfungseinstellungen nicht bereit.");
  },
  error: null,
  saving: false,
  retry: () => {},
});
export const useCheckPreferences = () => useContext(Context);

export function CheckPreferencesProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const [youthEnabled, setYouthEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const busy = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    setError(null);
    setYouthEnabled(null);
    void loadYouthProtectionPreference(db).then(
      (youth) => {
        if (active) setYouthEnabled(youth);
      },
      () => {
        if (active) setError("Prüfungseinstellungen konnten nicht geladen werden.");
      },
    );
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [db, revision]);
  async function saveYouth(value: boolean) {
    if (busy.current || youthEnabled === null) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await saveYouthProtectionPreference(db, value);
      if (mounted.current) setYouthEnabled(value);
    } catch {
      if (mounted.current) setError("Nicht gespeichert. Bitte betätige den Schalter erneut.");
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }
  return (
    <Context.Provider
      value={{
        youthEnabled,
        error,
        saving,
        saveYouth,
        retry: () => setRevision((value) => value + 1),
      }}
    >
      <WorkingTimeYouthProtectionContext value={{ youthEnabled, error }}>
        <WorkplaceDatabase.Provider value={db}>
          <WorkplaceCalculationSettings>{children}</WorkplaceCalculationSettings>
        </WorkplaceDatabase.Provider>
      </WorkingTimeYouthProtectionContext>
    </Context.Provider>
  );
}
