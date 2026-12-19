import { createContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { getMonthlyRustTransport } from "@/features/analysis/monthly-rust-transport";
import {
  createEditorRustPreview,
  type EditorPreview,
  type TimedEditorDraft,
} from "./editor-rust-preview";

// Undefined selects the legacy code. Null means that a
// native draft is pending or unavailable and must never reuse an older value.
export const EditorPreviewContext = createContext<EditorPreview | null | undefined>(undefined);

export function useEditorRustPreview(draft: TimedEditorDraft | null) {
  const template = draft?.mode === "TEMPLATE";
  const run = useMemo(
    () =>
      Platform.OS === "ios" ? createEditorRustPreview(getMonthlyRustTransport(), template) : null,
    [template],
  );
  const [result, setResult] = useState<{
    draft: TimedEditorDraft;
    value: EditorPreview | null;
  } | null>(null);
  const active = useRef<{
    draft: TimedEditorDraft;
    load: () => Promise<EditorPreview | null>;
  } | null>(null);
  useLayoutEffect(() => {
    if (!run || !draft) return;
    let current = true;
    let pending: Promise<EditorPreview | null> | null = null;
    const load = () => {
      pending ??= run(draft, () => current)
        .catch(() => null)
        .then((value) => {
          if (current) setResult({ draft, value });
          if (!value) pending = null;
          return value;
        });
      return pending;
    };
    active.current = { draft, load };
    void load();
    return () => {
      current = false;
      active.current = null;
    };
  }, [draft, run]);
  if (!run || !draft) return undefined;
  return {
    value: result?.draft === draft ? result.value : null,
    failed: result?.draft === draft && !result.value,
    async checkOvertime() {
      const request = active.current;
      if (request?.draft !== draft) return null;
      const value = await request.load();
      return request === active.current ? (value?.overtimeExceedsNet ?? null) : null;
    },
  };
}
