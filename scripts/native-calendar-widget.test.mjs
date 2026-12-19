import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);
const native = require("../plugins/with-native-calendar-widget.js");
const sdkSource = require("expo-widgets/plugin/build/ios/withWidgetSourceFiles.js").default;
const sdkTarget = require("expo-widgets/plugin/build/ios/xcode/withTargetXcodeProject.js").default;
const xcode = require("xcode");
const plist = require("@expo/plist").default;
const app = require("../app.json").expo;
const artwork = require("../src/theme/shift-symbol-artwork.json");
const widgets = app.plugins.find((entry) => Array.isArray(entry) && entry[0] === "expo-widgets")[1]
  .widgets;
const widget = widgets[0];

function configured(
  scheme = "pflegeshift-internal",
  bundleIdentifier = "com.pflegeshift.app.internal",
) {
  return { ...app, scheme, ios: { ...app.ios, bundleIdentifier } };
}

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "luna-native-widget-"));
  const absolute = resolve(directory);
  assert.ok(absolute.startsWith(resolve(tmpdir()) + sep));
  assert.ok(basename(absolute).startsWith("luna-native-widget-"));
  t.after(async () => {
    // Delete only this verified, dedicated test directory with one filesystem API.
    assert.ok(
      resolve(directory) === absolute && basename(absolute).startsWith("luna-native-widget-"),
    );
    await rm(absolute, { recursive: true, force: true });
  });
  return absolute;
}

function projectFixture(directory) {
  const project = xcode.project(join(directory, "project.pbxproj"));
  project.hash = {
    project: {
      objects: {
        PBXProject: {
          PROJECT: {
            attributes: {},
            mainGroup: "ROOT",
            targets: [{ value: "APP", comment: "App" }],
          },
        },
        PBXNativeTarget: { APP: { name: "App", buildPhases: [] } },
        PBXGroup: {
          ROOT: { children: [{ value: "PRODUCTS", comment: "Products" }] },
          PRODUCTS: { name: "Products", children: [] },
        },
        PBXFileReference: {},
        PBXBuildFile: {},
        XCBuildConfiguration: {},
        XCConfigurationList: {},
      },
    },
  };
  project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", "APP");
  return project;
}

for (const [scheme, bundle, group = "group." + bundle] of [
  ["pflegeshift-internal", "com.pflegeshift.app.internal"],
  ["lunashift-design", "com.lunashift.app.design"],
  ["pflegeshift", "com.lunashift.app", "group.com.lunashift.app.widgets.72c9t74sn2"],
]) {
  test(`replaces the real SDK-generated source in the Xcode phase for ${scheme}`, async (t) => {
    const directory = await fixture(t);
    const ios = join(directory, "ios");
    let generated;
    let config = sdkSource(configured(scheme, bundle), {
      widgets,
      targetName: "ExpoWidgetsTarget",
      groupIdentifier: group,
      onFilesGenerated: (files) => {
        generated = files;
      },
    });
    config = sdkTarget(config, {
      targetName: "ExpoWidgetsTarget",
      bundleIdentifier: bundle + ".widgets",
      deploymentTarget: "16.4",
      getFileUris: () => generated,
    });
    config = native(config);
    const request = {
      projectRoot: directory,
      platformProjectRoot: ios,
      platformName: "ios",
      modName: "dangerous",
    };
    const result = await config.mods.ios.dangerous({ ...config, modRequest: request });
    const destination = join(ios, "ExpoWidgetsTarget", "LUNAShiftCalendar.swift");
    assert.ok((await readFile(destination, "utf8")).includes("WidgetsEntryView(entry: entry)"));
    const project = projectFixture(directory);
    const runXcodeMod = () =>
      result.mods.ios.xcodeproj({
        ...result,
        modResults: project,
        modRequest: { ...request, modName: "xcodeproj" },
      });
    await runXcodeMod();
    const source = await readFile(destination, "utf8");
    assert.ok(source.includes("LUNA_NATIVE_CALENDAR_RENDERER"));
    assert.ok(source.includes('lunaDefaultURL = "' + scheme + ':///"'));
    assert.ok(source.includes("LUNACalendarProvider()"));
    assert.ok(source.includes("LUNACalendarEntryView(entry: entry)"));
    // Both grids must use the asset renderer. Old timelines omit symbolMode.
    assert.match(source, /private var symbolMode: Bool \{ data\.symbolMode == true \}/);
    for (const cell of ["serviceCell", "monthCell"]) {
      const body = source.split("private func " + cell + "(")[1]?.split("\n  }")[0];
      assert.ok(body, cell);
      assert.match(
        body,
        /if symbolMode(?: \|\| shift.sickOutage == true)? \{\s+shiftBadge\(shift,/,
      );
      assert.ok(body.includes("day.visibleShifts"));
      assert.ok(body.includes("alignment: .center"));
      assert.doesNotMatch(body, /dayNumber\(day[^\n]*alignment: .leading/);
      if (cell === "monthCell") {
        assert.ok(body.includes("day.visibleShifts.prefix(2)"));
        assert.ok(body.includes("ForEach(shifts.indices"));
        assert.ok(body.includes("shift.sickOutage == true"));
        assert.ok(body.includes("day.overflow > 0"));
      } else {
        assert.ok(body.includes("overflowDots(day)"));
        assert.ok(body.includes("ForEach(0..<2"));
        assert.ok(body.includes("appointmentLabel("));
      }
      assert.ok(body.includes("spokenLabel(day)"));
    }
    assert.ok(source.includes("LUNAShiftGlyph(symbolID: shift.symbolId"));
    assert.ok(source.includes("shift.symbolColor ??"));
    assert.ok(source.includes("LUNAWeekLayout(days: row"));
    assert.ok(source.includes("let companion: LUNAWidgetShift?"));
    assert.ok(source.includes("[first, companion]"));
    assert.ok(source.includes("shift.sickOutage == true"));
    assert.ok(source.includes("shared ? (colors?.detail ?? shift.color)"));
    assert.ok(source.includes("colors?.onDetail ?? shift.textColor"));
    assert.ok(source.includes("min(2, diameter / 12)"));
    assert.ok(source.includes("dash: tinted ? [2, 1] : []"));
    assert.ok(source.includes("geplant war \\(plannedTitle)"));
    assert.doesNotMatch(source, /WidgetsEntryView|AppContext|JSContext|evaluateLayout/);
    assert.doesNotMatch(source, /__LUNA_(DEFAULT_URL|DISPLAY_NAME|DESCRIPTION)__/);
    const shiftChip = source.match(/^  private func shiftChip\([\s\S]*?^  }$/m)?.[0];
    assert.ok(shiftChip);
    const shiftRowBackgrounds = shiftChip.match(/\.background\([^\n]+/g) ?? [];
    assert.equal(shiftRowBackgrounds.length, 2, "check both the label and detail rows");
    for (const background of shiftRowBackgrounds)
      assert.match(
        background,
        /^\.background\(tinted \? primary\.opacity\(.+\) : Color\.lunaHex\(/,
      );
    assert.ok(shiftRowBackgrounds[0].includes("shared ? 0.08 : 0.20"));
    assert.ok(shiftRowBackgrounds[1].includes("primary.opacity(0.08)"));
    assert.ok(shiftChip.includes("shape.strokeBorder"));
    assert.ok(generated.includes(destination), "the existing Sources entry remains valid");
    const info = plist.parse(await readFile(join(ios, "ExpoWidgetsTarget", "Info.plist"), "utf8"));
    assert.equal(info.ExpoWidgetsAppGroupIdentifier, group);
    const entitlement = plist.parse(
      await readFile(join(ios, "ExpoWidgetsTarget", "ExpoWidgetsTarget.entitlements"), "utf8"),
    );
    assert.deepEqual(entitlement["com.apple.security.application-groups"], [group]);
    const index = await readFile(join(ios, "ExpoWidgetsTarget", "index.swift"), "utf8");
    assert.ok(index.includes("LUNAShiftCalendar()"));
    assert.ok(index.includes("LUNAShiftMonth()"));
    assert.ok(index.includes("LUNAShiftNextDuty()"));
    const monthSource = await readFile(
      join(ios, "ExpoWidgetsTarget", "LUNAShiftMonth.swift"),
      "utf8",
    );
    assert.ok(monthSource.includes("LUNACalendarEntryView(entry: entry, month: true)"));
    assert.ok(monthSource.includes(".supportedFamilies([.systemSmall])"));
    assert.doesNotMatch(monthSource, /WidgetsEntryView|__LUNA_/);
    const nextDutyPath = join(ios, "ExpoWidgetsTarget", "LUNAShiftNextDuty.swift");
    assert.ok(generated.includes(nextDutyPath));
    const nextDutySource = await readFile(nextDutyPath, "utf8");
    assert.ok(
      nextDutySource.includes(".supportedFamilies([.accessoryCircular, .accessoryRectangular])"),
    );
    assert.ok(nextDutySource.includes('props["nextShiftTimeline"]'));
    assert.ok(nextDutySource.includes(".widgetURL(entry.destination)"));
    assert.ok(nextDutySource.includes('"Nächster Dienst"'));
    assert.ok(nextDutySource.includes('UIImage(named: "LUNAShiftSymbol-'));
    assert.ok(nextDutySource.includes("LUNAShiftGlyph(symbolID: shift.symbol"));
    assert.ok(nextDutySource.includes(".privacySensitive(entry.shift != nil)"));
    assert.ok(nextDutySource.includes("if shift.daysAway > 0"));
    assert.match(nextDutySource, /shiftIcon\(shift, size: 24\)/);
    assert.match(nextDutySource, /Text\(caption\)\s+\.font\(\.system\(size: 13,/);
    assert.match(nextDutySource, /shiftIcon\(shift, size: 26\)\s+\.frame\(width: 40, height: 40\)/);
    assert.match(
      nextDutySource,
      /Text\(shift\.title\)\s+\.font\(\.system\(size: 19,[^\n]+\n\s+\.truncationMode\(\.tail\)/,
    );
    assert.match(nextDutySource, /Text\(shift\.displayTime\)\s+\.font\(\.system\(size: 14,/);
    assert.doesNotMatch(nextDutySource, /WidgetsEntryView|__LUNA_/);
    assert.ok(source.includes(".supportedFamilies([.systemSmall, .systemMedium, .systemLarge])"));
    assert.ok(source.includes("Link(destination: URL(string: day.url)"));
    assert.ok(source.includes("let ownerName, ownerColor: String?"));
    const catalog = "LUNAShiftSymbols.xcassets";
    for (const [id, path] of Object.entries(artwork)) {
      const svg = await readFile(
        join(ios, "ExpoWidgetsTarget", catalog, `LUNAShiftSymbol-${id}.imageset`, "symbol.svg"),
        "utf8",
      );
      assert.ok(svg.includes(`fill-rule="evenodd" d="${path}"`));
    }
    const widgetTarget = project.findTargetKey("ExpoWidgetsTarget");
    const resources = project.pbxResourcesBuildPhaseObj(widgetTarget).files;
    assert.equal(resources.length, 1);
    const file = project.pbxBuildFileSection()[resources[0].value];
    assert.equal(project.pbxFileReferenceSection()[file.fileRef].path, JSON.stringify(catalog));
    assert.equal(
      project.pbxFileReferenceSection()[file.fileRef].lastKnownFileType,
      "folder.assetcatalog",
    );
    assert.deepEqual(project.pbxResourcesBuildPhaseObj("APP").files, []);
    await runXcodeMod();
    assert.equal(project.pbxResourcesBuildPhaseObj(widgetTarget).files.length, 1);
    assert.equal(
      await readFile(destination, "utf8"),
      source,
      "repeated prebuild application is idempotent",
    );
  });
}

test("rejects missing/configurable calendars, changed families and invalid schemes", () => {
  for (const bad of [
    { ...configured(), plugins: [] },
    { ...configured(), scheme: "bad\nURL" },
    { ...configured(), plugins: [["expo-widgets", { widgets: [{ ...widget, ios: null }] }]] },
    {
      ...configured(),
      plugins: [["expo-widgets", { widgets: [{ ...widget, ios: { configuration: {} } }] }]],
    },
    {
      ...configured(),
      plugins: [
        ["expo-widgets", { widgets: [{ ...widget, ios: { supportedFamilies: ["systemSmall"] } }] }],
      ],
    },
    {
      ...configured(),
      plugins: [
        [
          "expo-widgets",
          { widgets: [{ ...widget, ios: { ...widget.ios, contentMarginsDisabled: true } }] },
        ],
      ],
    },
  ])
    assert.throws(() => native.widgetOptions(bad), /Native LUNA widget/);
});

test("fails closed rather than shipping a partially replaced or missing widget file", async (t) => {
  const directory = await fixture(t);
  const ios = join(directory, "ios");
  const config = sdkSource(configured(), {
    widgets,
    targetName: "ExpoWidgetsTarget",
    groupIdentifier: "group.test",
    onFilesGenerated: () => {},
  });
  await config.mods.ios.dangerous({
    ...config,
    modRequest: { projectRoot: directory, platformProjectRoot: ios },
  });
  const destination = join(ios, "ExpoWidgetsTarget", "LUNAShiftCalendar.swift");
  await writeFile(destination, "unexpected source");
  await assert.rejects(
    native.replaceWidgetSource(ios, native.widgetOptions(configured())),
    /source changed/,
  );
  assert.equal(await readFile(destination, "utf8"), "unexpected source");
  await assert.rejects(
    native.replaceWidgetSource(join(directory, "missing"), native.widgetOptions(configured())),
    /ENOENT/,
  );
});

test("keeps the native source and plugin in runtime fingerprinting", () => {
  const config = require("../fingerprint.config.js");
  for (const file of [
    "plugins/with-native-calendar-widget.js",
    "plugins/luna-calendar-widget/LUNAShiftCalendar.swift",
    "plugins/luna-calendar-widget/LUNAShiftMonth.swift",
    "plugins/luna-calendar-widget/LUNAShiftNextDuty.swift",
    "src/theme/shift-symbol-artwork.json",
  ]) {
    assert.ok(config.extraSources.some((source) => source.filePath === file));
  }
  const sdkIndex = app.plugins.findIndex(
    (entry) => Array.isArray(entry) && entry[0] === "expo-widgets",
  );
  assert.equal(app.plugins[sdkIndex + 1], "./plugins/with-native-calendar-widget");
});

test("escapes Swift literals including interpolation and Unicode control escapes", () => {
  const rendered = native.renderSource(
    "__LUNA_DEFAULT_URL__ __LUNA_DISPLAY_NAME__ __LUNA_DESCRIPTION__",
    {
      url: "pflegeshift://",
      displayName: 'Text \" \\(interpolation)',
      description: "control\u0001",
    },
  );
  assert.ok(rendered.includes('"pflegeshift://"'));
  assert.ok(rendered.includes("\\u{0001}"));
  assert.ok(rendered.includes("\\\\(interpolation)"));
});

test("validates the month source before touching the calendar source", async (t) => {
  const directory = await fixture(t),
    ios = join(directory, "ios");
  const config = sdkSource(configured(), {
    widgets,
    targetName: "ExpoWidgetsTarget",
    groupIdentifier: "group.test",
    onFilesGenerated: () => {},
  });
  await config.mods.ios.dangerous({
    ...config,
    modRequest: { projectRoot: directory, platformProjectRoot: ios },
  });
  const calendar = join(ios, "ExpoWidgetsTarget", "LUNAShiftCalendar.swift");
  const before = await readFile(calendar, "utf8");
  await writeFile(
    join(ios, "ExpoWidgetsTarget", "LUNAShiftMonth.swift"),
    "unexpected month source",
  );
  await assert.rejects(
    native.replaceWidgetSource(ios, native.widgetOptions(configured())),
    /source changed/,
  );
  assert.equal(await readFile(calendar, "utf8"), before);
});
