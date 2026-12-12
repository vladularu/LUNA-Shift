import { Platform, useWindowDimensions } from "react-native";

import { IOS_TEXT_SCALE } from "@/theme/typography";

// Use one effective scale for both text metrics and responsive layout decisions.
export function lunaFontScale(raw: number): number {
  if (Platform.OS !== "ios") return raw;
  return Number.isFinite(raw)
    ? Math.max(IOS_TEXT_SCALE.min, Math.min(raw, IOS_TEXT_SCALE.max))
    : IOS_TEXT_SCALE.min;
}

export function useLunaWindowDimensions() {
  const dimensions = useWindowDimensions();
  const fontScale = lunaFontScale(dimensions.fontScale);
  return fontScale === dimensions.fontScale ? dimensions : { ...dimensions, fontScale };
}
