/**
 * Their name for ours, everywhere the app says it.
 *
 * T3 Code's code is free to use, its name and marks aren't, so an app built
 * from it has to go by its own. Where we say what it's built from, our files
 * and what edits.mjs puts in theirs write {{T3 Code}}, which this leaves alone.
 */
const WHERE = ['apps/web', 'apps/desktop', 'apps/server/src', 'packages', 'scripts/build-desktop-artifact.ts', 'scripts/lib'];

export const NAME = 'Bible CLI';
export const ID = 'org.biblecli.desktop';
export const SCHEME = 'biblecli';
/** the folder the window keeps its own things in, next to other apps' */
const PROFILE = 'bible-cli';

/** Everywhere. */
const ALL = [
  [/(?<!\{\{)T3 Code/g, NAME],
  [/com\.t3tools\.(t3code|T3Code)/g, ID],
  [/\bt3code(-dev)?:\/\//g, `${SCHEME}$1://`],
  [/https:\/\/t3\.codes\/privacy-policy\b/g, 'https://biblecli.org/privacy'],
  [/https:\/\/t3\.codes\/(download|mobile)\b/g, 'https://biblecli.org'],
];
/** In one file each: words that mean something else in others. */
const IN = {
  'apps/desktop/src/electron/ElectronProtocol.ts': [[/_SCHEME = "t3code(-dev)?"/g, `_SCHEME = "${SCHEME}$1"`]],
  'apps/desktop/src/app/DesktopUserData.ts': [
    ['"t3code-dev"', `"${PROFILE}-dev"`],
    ['"t3code-v2"', `"${PROFILE}"`],
    ['"t3code", "Local State"', `"${PROFILE}", "Local State"`],
  ],
  'apps/desktop/src/compileCache.ts': [['"t3code"', `"${PROFILE}"`]],
  'apps/server/src/cliCompileCache.ts': [['"t3code"', `"${PROFILE}"`]],
  'apps/server/src/cloud/bootService.ts': [['BOOT_SERVICE_NAME = "t3code"', `BOOT_SERVICE_NAME = "${PROFILE}"`], ['localAppData, "t3code"', `localAppData, "${PROFILE}"`]],
  'apps/server/src/serviceLauncher.ts': [['localAppData, "t3code"', `localAppData, "${PROFILE}"`]],
  'apps/desktop/scripts/electron-launcher.mjs': [['["t3code-dev"] : ["t3code"]', `["${SCHEME}-dev"] : ["${SCHEME}"]`]],
  // when it can't start, people are sent to us, not to them
  'apps/web/src/lib/bootError.ts': [['https://github.com/pingdotgg/t3code/issues/new', 'https://biblecli.org']],
  'apps/desktop/src/app/DesktopStartupRecovery.ts': [['https://github.com/pingdotgg/t3code/releases', 'https://biblecli.org']],
  'packages/shared/src/codexAuthHandoff.ts': [[/"t3code(-dev)?(:?)"/g, `"${SCHEME}$1$2"`]],
  'packages/shared/src/providerAuthReturnUrl.ts': [[/"t3code(-dev)?:"/g, `"${SCHEME}$1:"`]],
  'packages/shared/src/promptLinks.ts': [['scheme = "t3code"', `scheme = "${SCHEME}"`]],
  'scripts/build-desktop-artifact.ts': [
    ['schemes: ["t3code", "t3code-dev"]', `schemes: ["${SCHEME}"]`],
    ['executableName: "t3code"', `executableName: "${PROFILE}"`],
    ['name: "t3code"', `name: "${PROFILE}"`],
  ],
};

/** Which of their files say it. `grep` looks for words in folders of theirs. */
export function renamed(list, grep) {
  const said = grep('T3 Code|com\\.t3tools\\.(t3code|T3Code)|t3code(-dev)?://|t3\\.codes/(privacy-policy|download|mobile)', WHERE);
  // their notes to each other, and pictures of words
  return [...new Set([...said.filter((p) => !/\.(md|snap|svg)$/.test(p)), ...Object.keys(IN).filter((p) => list.includes(p))])];
}
export function rename(text, path) {
  let out = text;
  for (const [from, to] of IN[path] ?? []) {
    const next = out.replaceAll(from, to);
    if (next === out) throw new Error(`rename.mjs: ${path} doesn’t say ${from} any more`);
    out = next;
  }
  if (WHERE.some((w) => path === w || path.startsWith(`${w}/`))) for (const [from, to] of ALL) out = out.replaceAll(from, to);
  return out;
}
