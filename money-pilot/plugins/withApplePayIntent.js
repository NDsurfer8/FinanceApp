// Adds the "Add Apple Pay purchase" Shortcuts action to the app itself
// (native/ios/apple-pay). An App Intent is listed in Shortcuts only when it
// is built into the app target, so the Swift files are copied next to the
// app's own and added to its sources on every prebuild.
const fs = require("fs");
const path = require("path");
const { IOSConfig, withXcodeProject } = require("expo/config-plugins");

const FILES = ["ApplePayPurchase.swift", "AddApplePayPurchaseIntent.swift"];

const withApplePayIntent = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const { projectRoot, platformProjectRoot } = cfg.modRequest;
    const name = IOSConfig.XcodeUtils.getProjectName(projectRoot);
    const from = path.join(projectRoot, "native", "ios", "apple-pay");
    const to = path.join(platformProjectRoot, name);
    for (const file of FILES) {
      fs.copyFileSync(path.join(from, file), path.join(to, file));
      const filepath = `${name}/${file}`;
      if (!project.hasFile(filepath)) {
        IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: name, project });
      }
    }
    return cfg;
  });

module.exports = withApplePayIntent;
