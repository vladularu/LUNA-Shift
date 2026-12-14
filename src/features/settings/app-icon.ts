import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type AppIconId = "ls" | "moon" | "calendar";

interface AppIconModule {
  supportsAlternateIcons(): Promise<boolean>;
  getCurrentIcon(): Promise<AppIconId>;
  setIcon(id: AppIconId): Promise<void>;
}

function nativeIconModule() {
  return Platform.OS === "ios" ? requireOptionalNativeModule<AppIconModule>("LunaAppIcon") : null;
}

export async function supportsAlternateIcons(): Promise<boolean> {
  return nativeIconModule()?.supportsAlternateIcons() ?? false;
}

export async function getCurrentIcon(): Promise<AppIconId> {
  return nativeIconModule()?.getCurrentIcon() ?? "ls";
}

export async function setIcon(id: AppIconId): Promise<void> {
  const native = nativeIconModule();
  if (!native) throw new Error("App-Symbole sind in dieser Version nicht verfügbar.");
  await native.setIcon(id);
}
