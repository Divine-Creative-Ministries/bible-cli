/** Other app icons to choose from on iPhone and iPad. Each is a flat 1024 px picture in the app's asset catalog. */
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = (config, { icons }) => {
  const names = Object.keys(icons);
  config = withDangerousMod(config, [
    'ios',
    (c) => {
      const catalog = path.join(c.modRequest.platformProjectRoot, c.modRequest.projectName, 'Images.xcassets');
      for (const name of names) {
        const dir = path.join(catalog, `${name}.appiconset`);
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(path.join(c.modRequest.projectRoot, icons[name]), path.join(dir, 'icon.png'));
        fs.writeFileSync(path.join(dir, 'Contents.json'), `${JSON.stringify({ images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { version: 1, author: 'expo' } }, null, 2)}\n`);
      }
      return c;
    },
  ]);
  return withXcodeProject(config, (c) => {
    const target = c.modResults.getFirstTarget();
    const list = c.modResults.pbxXCConfigurationList()[target.firstTarget.buildConfigurationList];
    for (const { value } of list.buildConfigurations) {
      const { buildSettings } = c.modResults.pbxXCBuildConfigurationSection()[value];
      buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = `"${names.join(' ')}"`;
    }
    return c;
  });
};
