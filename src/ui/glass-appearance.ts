import { createContext, useContext, useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";

export const GlassSurfaceVisibilityContext = createContext(true);

let reduceTransparency = true;
let stopObserving: (() => void) | undefined;
const listeners = new Set<() => void>();

function currentTransparencyPreference() {
  return reduceTransparency;
}

function observeTransparency(listener: () => void) {
  listeners.add(listener);
  if (!stopObserving) {
    let active = true;
    const update = (enabled: boolean) => {
      if (!active || enabled === reduceTransparency) return;
      reduceTransparency = enabled;
      listeners.forEach((notify) => notify());
    };
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", update);
    void AccessibilityInfo.isReduceTransparencyEnabled()
      .then(update)
      .catch(() => update(true));
    stopObserving = () => {
      active = false;
      subscription.remove();
      reduceTransparency = true;
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopObserving?.();
      stopObserving = undefined;
    }
  };
}

export function useGlassAppearance() {
  const visible = useContext(GlassSurfaceVisibilityContext);
  const reduceTransparency = useSyncExternalStore(
    observeTransparency,
    currentTransparencyPreference,
    currentTransparencyPreference,
  );
  return {
    reduceTransparency,
    nativeGlass:
      Platform.OS === "ios" &&
      isGlassEffectAPIAvailable() &&
      isLiquidGlassAvailable() &&
      visible &&
      !reduceTransparency,
  };
}
