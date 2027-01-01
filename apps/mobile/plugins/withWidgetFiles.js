/**
 * Gives the widgets the app's own typefaces, and the pictures in `pictures` by name.
 * A widget runs apart from the app, so it needs its own copies. A picture kept
 * this way also works in a live card that starts while the app is closed. List
 * this one before expo-widgets: the last plugin listed is the first to write,
 * and this adds to what that one makes.
 */
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins');
const plist = require('@expo/plist').default;
const fs = require('fs');
const path = require('path');

const TARGET = 'ExpoWidgetsTarget';

const CATALOG = 'Pictures.xcassets';
const INFO = { author: 'expo', version: 1 };

module.exports = (config, { fonts, pictures }) => {
  const files = fonts.map((f) => path.basename(f));
  config = withDangerousMod(config, [
    'ios',
    (c) => {
      const root = c.modRequest.projectRoot;
      const dir = path.join(c.modRequest.platformProjectRoot, TARGET);
      const info = path.join(dir, 'Info.plist');
      if (!fs.existsSync(info)) throw new Error('withWidgetFiles has to be listed before expo-widgets');
      for (const f of fonts) fs.copyFileSync(path.join(root, f), path.join(dir, path.basename(f)));
      fs.writeFileSync(info, plist.build({ ...plist.parse(fs.readFileSync(info, 'utf8')), UIAppFonts: files }));
      // a widget finds a picture by name only in an asset catalog
      const write = (folder, contents) => {
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, 'Contents.json'), `${JSON.stringify({ ...contents, info: INFO }, null, 2)}\n`);
      };
      write(path.join(dir, CATALOG), {});
      for (const f of fs.readdirSync(path.join(root, pictures)).filter((x) => x.endsWith('.png'))) {
        const set = path.join(dir, CATALOG, `${path.basename(f, '.png')}.imageset`);
        write(set, { images: [{ filename: f, idiom: 'universal' }] });
        fs.copyFileSync(path.join(root, pictures, f), path.join(set, f));
      }
      return c;
    },
  ]);
  return withXcodeProject(config, (c) => {
    const project = c.modResults;
    const target = project.findTargetKey(TARGET);
    if (!target) throw new Error('withWidgetFiles has to be listed before expo-widgets');
    const missing = [...files, CATALOG].map((f) => `${TARGET}/${f}`).filter((f) => !project.hasFile(f));
    if (missing.length) project.addBuildPhase(missing, 'PBXResourcesBuildPhase', 'Resources', target);
    return c;
  });
};
