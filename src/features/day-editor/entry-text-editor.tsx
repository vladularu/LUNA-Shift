import type { EntryTextKind } from "./entry-text-editor-session";
import { TextEditor } from "@/ui/text-editor";
export function EntryTextEditor({
  kind,
  ...props
}: {
  readonly kind: EntryTextKind;
  readonly value: string;
  readonly onCancel: () => void;
  readonly onConfirm: (v: string) => void;
}) {
  const note = kind === "note";
  return (
    <TextEditor
      {...props}
      title={note ? "Notizen" : "Titel"}
      placeholder={note ? "Notizen" : "Ohne Titel"}
      multiline={note}
      required={!note}
      maxLength={note ? undefined : 60}
    />
  );
}
