const { cp } = require("node:fs/promises");
const path = require("node:path");
const { IOSConfig, withXcodeProject } = require("expo/config-plugins");

const alternates = ["LunaMoon", "LunaCalendar"];

module.exports = function withAlternateAppIcons(config) {
  return withXcodeProject(config, async (mod) => {
    const { projectRoot, platformProjectRoot, projectName } = mod.modRequest;
    const project = mod.modResults;
    const [targetUuid, target] = IOSConfig.Target.findNativeTargetByName(project, projectName);
    const configurations = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      target.buildConfigurationList,
    );
    for (const [, { buildSettings }] of configurations) {
      buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = `"${alternates.join(" ")}"`;
    }

    // Expo's ios.icon mod already copies and registers LunaLS.icon as the primary icon.
    for (const name of alternates) {
      const filename = `${name}.icon`;
      await cp(
        path.join(projectRoot, "assets", "app-icons", filename),
        path.join(platformProjectRoot, projectName, filename),
        { recursive: true },
      );
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: `${projectName}/${filename}`,
        groupName: projectName,
        project,
        isBuildFile: true,
        targetUuid,
      });
    }

    // node-xcode doesn't know the Icon Composer extension, including on Expo's primary file.
    const paths = ["LunaLS", ...alternates].map((name) => `${projectName}/${name}.icon`);
    for (const file of Object.values(project.pbxFileReferenceSection())) {
      if (
        file.lastKnownFileType === "unknown" &&
        paths.includes(IOSConfig.XcodeUtils.unquote(file.path))
      ) {
        file.lastKnownFileType = "folder.iconcomposer.icon";
      }
    }
    return mod;
  });
};
