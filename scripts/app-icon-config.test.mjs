import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { IOSConfig } = require("expo/config-plugins");
const { withIosIcons } = require("@expo/prebuild-config/build/plugins/icons/withIosIcons");
const withWidget = require("expo-widgets/plugin/build/ios/xcode/withTargetXcodeProject").default;
const withAlternateAppIcons = require("../plugins/with-alternate-app-icons");
const xcode = require("xcode");
const { expo } = require("../app.json");
const names = ["LunaLS", "LunaMoon", "LunaCalendar"];

test("Expo builds the icon references on the iOS app only and preserves them on repeat", async (t) => {
  assert.equal(expo.ios.icon, "./assets/app-icons/LunaLS.icon");
  assert.ok(expo.plugins.includes("./plugins/with-alternate-app-icons"));
  const projectRoot = await mkdtemp(join(tmpdir(), "luna-icon-test-"));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const projectName = "HelloWorld";
  const platformProjectRoot = join(projectRoot, "ios");
  const source = join(platformProjectRoot, projectName);
  await mkdir(source, { recursive: true });
  await writeFile(join(source, "AppDelegate.swift"), "");
  for (const name of names) {
    const dir = join(projectRoot, "assets", "app-icons", name + ".icon");
    await mkdir(join(dir, "Assets"), { recursive: true });
    await writeFile(join(dir, "icon.json"), "{}");
    await writeFile(join(dir, "Assets", "sample.svg"), name);
  }

  // Exercise the real SDK template with an actual expo-widgets target.
  const template = join(dirname(require.resolve("expo/package.json")), "template.tgz");
  const pbx = join(platformProjectRoot, "project.pbxproj");
  await writeFile(
    pbx,
    execFileSync("tar", ["-xOf", template, "package/ios/HelloWorld.xcodeproj/project.pbxproj"]),
  );
  const project = xcode.project(pbx).parseSync();
  const request = { projectName, platformProjectRoot, projectRoot, platform: "ios" };
  const mod = (config, modName) =>
    config.mods.ios[modName]({
      ...config,
      modRequest: { ...request, modName },
      modResults: project,
    });
  const widget = withWidget(
    { ...expo },
    {
      targetName: "ExpoWidgetsTarget",
      bundleIdentifier: "com.lunashift.app.widgets",
      deploymentTarget: "16.4",
      getFileUris: () => [],
    },
  );
  await mod(widget, "xcodeproj");
  const config = withIosIcons(withAlternateAppIcons({ ...expo }));
  await mod(config, "dangerous");
  await mod(config, "xcodeproj");
  await mod(withAlternateAppIcons({ ...expo }), "xcodeproj");
  await writeFile(pbx, project.writeSync());
  const generated = xcode.project(pbx).parseSync();
  const objects = generated.hash.project.objects;

  for (const name of names) {
    const folder = join(source, name + ".icon");
    assert.equal(await readFile(join(folder, "icon.json"), "utf8"), "{}");
    assert.equal(await readFile(join(folder, "Assets", "sample.svg"), "utf8"), name);
  }
  for (const targetName of [projectName, "ExpoWidgetsTarget"]) {
    const [, target] = IOSConfig.Target.findNativeTargetByName(generated, targetName);
    const configs = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      generated,
      target.buildConfigurationList,
    );
    assert.equal(configs.length, 2);
    for (const [, { buildSettings }] of configs) {
      if (targetName === projectName) {
        assert.equal(buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME, "LunaLS");
        assert.equal(
          buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES,
          '"LunaMoon LunaCalendar"',
        );
      } else {
        assert.equal(buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES, undefined);
      }
    }
    const icons = target.buildPhases
      .flatMap(({ value }) => objects.PBXResourcesBuildPhase[value]?.files ?? [])
      .map(({ value }) => objects.PBXFileReference[objects.PBXBuildFile[value].fileRef])
      .filter((file) => file?.path?.includes(".icon"));
    const expected =
      targetName === projectName ? names.map((name) => projectName + "/" + name + ".icon") : [];
    assert.deepEqual(
      icons.map((file) => IOSConfig.XcodeUtils.unquote(file.path)).sort(),
      expected.sort(),
    );
    for (const icon of icons) assert.equal(icon.lastKnownFileType, "folder.iconcomposer.icon");
  }
});
