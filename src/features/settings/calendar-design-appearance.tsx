import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { AppState } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import type { AppearanceMode } from "@/domain/appearance";
import { AppearanceContext } from "@/theme/appearance-context";
import { MOTION } from "@/theme/motion";

// Only the visible route (including its header and footer) changes palette
// during the fade. Keep navigation, widgets and offscreen tabs out of it.
export function CalendarDesignAppearance({ children }: PropsWithChildren) {
  const app = useContext(AppearanceContext);
  const commit = app?.setMode;
  const reduced = useReducedMotion();
  const [preview, setPreview] = useState<AppearanceMode | null>(null);
  const pending = useRef<AppearanceMode | null>(null);
  const flush = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    if (next !== null) commit?.(next);
  }, [commit]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && pending.current !== null) {
        flush();
        setPreview(null);
      }
    });
    return () => {
      sub.remove();
      flush();
    };
  }, [flush]);

  useEffect(() => {
    if (preview === null) return;
    const timer = setTimeout(() => {
      flush();
      setPreview(null);
    }, MOTION.duration.scene);
    return () => clearTimeout(timer);
  }, [preview, flush]);

  if (!app) return children;
  function select(mode: AppearanceMode) {
    pending.current = null;
    // System must release the iOS override to discover the actual colour scheme.
    if (mode === app?.mode || reduced || mode === "system") {
      setPreview(null);
      if (mode !== app?.mode) commit?.(mode);
      return;
    }
    pending.current = mode;
    setPreview(mode);
  }
  return (
    <AppearanceContext value={{ ...app, mode: preview ?? app.mode, setMode: select }}>
      {children}
    </AppearanceContext>
  );
}
