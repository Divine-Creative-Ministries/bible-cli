/**
 * Pictures for our Android widgets: the ones they draw, by resource name, along
 * with everything in `folder` by its own name, and how each looks in the widget picker, which otherwise shows a blank card. It also has
 * them drawn again every hour, so one follows the phone into the dark even when
 * nobody opens the app. List it before expo-widgets, which writes the files this
 * adds to.
 */
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const HOUR = 3_600_000;

module.exports = (config, { previews, pictures, folder }) =>
  withDangerousMod(config, [
    'android',
    (c) => {
      const res = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res');
      fs.mkdirSync(path.join(res, 'drawable-nodpi'), { recursive: true });
      const add = (name, picture) => fs.copyFileSync(path.join(c.modRequest.projectRoot, picture), path.join(res, 'drawable-nodpi', `${name}.png`));
      for (const [name, picture] of Object.entries(pictures)) add(name, picture);
      // the line drawings are for a tinted iPhone
      const more = fs.readdirSync(path.join(c.modRequest.projectRoot, folder)).filter((f) => f.endsWith('.png') && !f.endsWith('_line.png'));
      for (const f of more) add(path.basename(f, '.png'), path.join(folder, f));
      for (const [widget, picture] of Object.entries(previews)) {
        const name = widget.toLowerCase();
        const file = path.join(res, 'xml', `${name}_info.xml`);
        const xml = fs.readFileSync(file, 'utf8');
        const next = xml
          .replace(/android:updatePeriodMillis="\d+"/, `android:updatePeriodMillis="${HOUR}"`)
          .replace(/\s*android:previewImage="[^"]*"/, '')
          .replace('android:widgetCategory', `android:previewImage="@drawable/${name}_preview"\n  android:widgetCategory`);
        if (!next.includes('previewImage')) throw new Error(`Couldn't add a preview to ${name}_info.xml`);
        fs.writeFileSync(file, next);
        add(`${name}_preview`, picture);
      }
      return c;
    },
  ]);
