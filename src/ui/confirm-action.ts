import { Alert, Platform } from "react-native";

export function confirmDestructiveAction({
  title,
  message,
  confirmLabel = "Löschen",
  onConfirm,
  onCancel,
}: {
  readonly title: string;
  readonly message?: string;
  readonly confirmLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel?: () => void;
}) {
  if (Platform.OS === "web") {
    const prompt = message ? `${title}\n\n${message}` : title;
    if (typeof globalThis.confirm === "function" && globalThis.confirm(prompt)) {
      onConfirm();
    } else {
      onCancel?.();
    }
    return;
  }

  const buttons = [
    { text: "Abbrechen", style: "cancel" as const, ...(onCancel && { onPress: onCancel }) },
    { text: confirmLabel, style: "destructive" as const, onPress: onConfirm },
  ];
  if (Platform.OS === "android" && onCancel) {
    Alert.alert(title, message, buttons, { cancelable: true, onDismiss: onCancel });
  } else {
    Alert.alert(title, message, buttons);
  }
}
