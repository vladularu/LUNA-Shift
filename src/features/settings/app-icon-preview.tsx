import { appIconAppearances, appIconGlassGradient } from "@/theme/app-icon";
import { Image, View, type ImageSourcePropType } from "react-native";

import type { AppIconId } from "./app-icon";

const glyphs: Record<AppIconId, ImageSourcePropType> = {
  ls: require("../../../assets/app-icons/LunaLS.icon/Assets/LunaLS.png"),
  moon: require("../../../assets/app-icons/LunaMoon.icon/Assets/LunaMoon.png"),
  calendar: require("../../../assets/app-icons/LunaCalendar.icon/Assets/LunaCalendar.png"),
};

const tinted: Record<AppIconId, ImageSourcePropType> = {
  ls: glyphs.ls,
  moon: require("../../../assets/app-icons/LunaMoon-tinted.png"),
  calendar: require("../../../assets/app-icons/LunaCalendar-tinted.png"),
};

type Props = {
  id: AppIconId;
  appearance: keyof typeof appIconAppearances;
  size: number;
};

export function AppIconPreview({ id, appearance, size }: Props) {
  const { ink, backgroundColor: defaultBackground } = appIconAppearances[appearance];
  const glass = appearance === "clearLight" || appearance === "clearDark";
  const backgroundColor =
    id === "ls" && glass ? appIconAppearances[appearance].lsBackgroundColor : defaultBackground;
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.23,
        borderCurve: "continuous",
        overflow: "hidden",
        backgroundColor,
        experimental_backgroundImage: glass ? appIconGlassGradient : undefined,
      }}
    >
      <Image
        accessible={false}
        source={appearance === "tinted" ? tinted[id] : glyphs[id]}
        resizeMode="contain"
        style={{ width: size, height: size, tintColor: id === "ls" ? ink : undefined }}
      />
    </View>
  );
}
