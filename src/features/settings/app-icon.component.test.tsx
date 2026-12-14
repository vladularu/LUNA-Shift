import { expect, it, jest } from "@jest/globals";
import { requireOptionalNativeModule } from "expo";

import { getCurrentIcon, setIcon, supportsAlternateIcons } from "./app-icon";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));

it("leaves older iOS binaries on LS without exposing the picker", async () => {
  jest.mocked(requireOptionalNativeModule).mockReturnValue(null);
  expect(await supportsAlternateIcons()).toBe(false);
  expect(await getCurrentIcon()).toBe("ls");
  await expect(setIcon("moon")).rejects.toThrow("nicht verfügbar");
});

it("reads the icon directly from UIKit and propagates rejected changes", async () => {
  const write = jest.fn<() => Promise<void>>().mockRejectedValue(new Error("denied"));
  jest.mocked(requireOptionalNativeModule).mockReturnValue({
    supportsAlternateIcons: async () => true,
    getCurrentIcon: async () => "moon",
    setIcon: write,
  });
  expect(await supportsAlternateIcons()).toBe(true);
  expect(requireOptionalNativeModule).toHaveBeenCalledWith("LunaAppIcon");
  await expect(setIcon("calendar")).rejects.toThrow("denied");
  expect(write).toHaveBeenCalledWith("calendar");
  expect(await getCurrentIcon()).toBe("moon");
});
