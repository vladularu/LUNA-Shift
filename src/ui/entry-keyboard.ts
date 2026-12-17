import { useLayoutEffect, useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";

// One listener pair, including when a native sheet is presented above a page.
let systemVisible = false;
let editors = 0;
const listeners = new Set<() => void>();
let stop: (() => void) | undefined;

function notify() {
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) {
    systemVisible = Keyboard.isVisible();
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        systemVisible = true;
        notify();
      },
    );
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      systemVisible = false;
      notify();
    });
    stop = () => {
      show.remove();
      hide.remove();
    };
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      stop?.();
      stop = undefined;
    }
  };
}
const visible = () => systemVisible || editors > 0;
export function useEntryKeyboardVisible() {
  return useSyncExternalStore(subscribe, visible, () => false);
}
export function useNumberEditorVisibility() {
  useLayoutEffect(() => {
    editors++;
    notify();
    return () => {
      editors--;
      notify();
    };
  }, []);
}
