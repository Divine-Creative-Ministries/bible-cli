/**
 * Puts the Apple Watch app, and its complications, in the Xcode project.
 *
 * React Native doesn't run on a watch, so this one is written in Swift, in
 * `watch/`. Xcode reads the files from there: nothing is copied, and what you
 * change in Xcode changes in the repo. List this plugin before expo-widgets, so
 * it runs after that one has made the project's other target.
 *
 * Everything it adds has an id that starts the same way, so a second run takes
 * out what the first one put in and starts over.
 */
const { withXcodeProject } = require('expo/config-plugins');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const OURS = 'B1B1E0';
const idOf = (what) => OURS + createHash('md5').update(what).digest('hex').slice(0, 18).toUpperCase();
const q = (s) => `"${s}"`;

const TYPES = { '.swift': 'sourcecode.swift', '.xcassets': 'folder.assetcatalog', '.ttf': 'file', '.db': 'file', '.words': 'file', '.plist': 'text.plist.xml', '.entitlements': 'text.plist.entitlements' };
const WATCH_OS = '10.0';

module.exports = (config, { fonts, resources = [] }) =>
  withXcodeProject(config, (c) => {
    const root = c.modRequest.projectRoot;
    const ios = c.modRequest.platformProjectRoot;
    const { objects } = c.modResults.hash.project;
    const project = c.modResults.getFirstProject().firstProject;
    const main = c.modResults.getFirstTarget();
    const list = (all) => all ?? [];

    // ------------------------------------------------ what an earlier run left
    for (const section of Object.values(objects)) for (const key of Object.keys(section)) if (key.startsWith(OURS)) delete section[key];
    const notOurs = (all) => list(all).filter((x) => !x.value.startsWith(OURS));
    project.targets = notOurs(project.targets);
    main.firstTarget.buildPhases = notOurs(main.firstTarget.buildPhases);
    main.firstTarget.dependencies = notOurs(main.firstTarget.dependencies);
    const group = (id) => objects.PBXGroup[id];
    for (const id of [project.mainGroup, project.productRefGroup]) group(id).children = notOurs(group(id).children);

    // --------------------------------------------------------- small helpers
    const put = (isa, what, name, value) => {
      const id = idOf(`${isa} ${what}`);
      objects[isa] ??= {};
      objects[isa][id] = { isa, ...value };
      objects[isa][`${id}_comment`] = name;
      return { value: id, comment: name };
    };
    const files = new Map();
    const fileRef = (at) => {
      if (!files.has(at)) {
        const name = path.basename(at);
        files.set(at, put('PBXFileReference', at, name, { lastKnownFileType: TYPES[path.extname(at)] ?? 'text', name: q(name), path: q(path.relative(ios, at)), sourceTree: 'SOURCE_ROOT' }));
      }
      return files.get(at);
    };
    const phase = (isa, target, items, more = {}) =>
      put(isa, `${target} ${more.name ?? ''}`, more.name ? more.name.replaceAll('"', '') : isa.replace(/^PBX|BuildPhase$/g, ''), {
        buildActionMask: 2147483647,
        files: items.map(({ ref, settings }) => put('PBXBuildFile', `${target} ${ref.value} ${more.name ?? ''}`, `${ref.comment} in ${target}`, { fileRef: ref.value, fileRef_comment: ref.comment, ...(settings && { settings }) })),
        runOnlyForDeploymentPostprocessing: 0,
        ...more,
      });
    const dependsOn = (from, target) => {
      const proxy = put('PBXContainerItemProxy', `${from} ${target.comment}`, 'PBXContainerItemProxy', {
        containerPortal: c.modResults.hash.project.rootObject,
        containerPortal_comment: 'Project object',
        proxyType: 1,
        remoteGlobalIDString: target.value,
        remoteInfo: target.comment,
      });
      return put('PBXTargetDependency', `${from} ${target.comment}`, 'PBXTargetDependency', { target: target.value, target_comment: target.comment, targetProxy: proxy.value, targetProxy_comment: proxy.comment });
    };

    // -------------------------------------------------------------- the files
    const inFolder = (folder) => fs.readdirSync(path.join(root, 'watch', folder)).filter((f) => !f.startsWith('.')).sort().map((f) => path.join(root, 'watch', folder, f));
    const swift = (folder) => inFolder(folder).filter((f) => f.endsWith('.swift'));
    const typefaces = fonts.map((f) => path.resolve(root, f));
    const more = resources.map((f) => path.resolve(root, f));

    const addTarget = ({ name, folder, type, product, id, resources, embeds = [], settings }) => {
      const [info, entitlements] = ['.plist', '.entitlements'].map((end) => inFolder(folder).find((f) => f.endsWith(end)));
      [info, entitlements].forEach(fileRef);
      const productRef = put('PBXFileReference', `product ${name}`, product, { explicitFileType: product.endsWith('.app') ? 'wrapper.application' : q('wrapper.app-extension'), includeInIndex: 0, path: q(product), sourceTree: 'BUILT_PRODUCTS_DIR' });
      const configurations = ['Debug', 'Release'].map((mode) =>
        put('XCBuildConfiguration', `${name} ${mode}`, mode, {
          name: mode,
          buildSettings: {
            CLANG_ENABLE_MODULES: 'YES',
            CODE_SIGN_ENTITLEMENTS: q(path.relative(ios, entitlements)),
            CODE_SIGN_STYLE: 'Automatic',
            CURRENT_PROJECT_VERSION: q(c.ios?.buildNumber ?? '1'),
            ...(c.ios?.appleTeamId && { DEVELOPMENT_TEAM: c.ios.appleTeamId }),
            GENERATE_INFOPLIST_FILE: 'NO',
            INFOPLIST_FILE: q(path.relative(ios, info)),
            MARKETING_VERSION: q(c.ios?.version ?? c.version ?? '1.0'),
            PRODUCT_BUNDLE_IDENTIFIER: q(id),
            PRODUCT_NAME: q('$(TARGET_NAME)'),
            SDKROOT: 'watchos',
            SKIP_INSTALL: 'YES',
            SUPPORTED_PLATFORMS: q('watchos watchsimulator'),
            SWIFT_EMIT_LOC_STRINGS: 'NO',
            SWIFT_OPTIMIZATION_LEVEL: q(mode === 'Debug' ? '-Onone' : '-O'),
            SWIFT_VERSION: '5.0',
            TARGETED_DEVICE_FAMILY: 4,
            // prebuild gives every target the iPhone's families, and this has the last word
            [q('TARGETED_DEVICE_FAMILY[sdk=watch*]')]: 4,
            WATCHOS_DEPLOYMENT_TARGET: WATCH_OS,
            ...settings,
          },
        }),
      );
      const buildConfigurationList = put('XCConfigurationList', name, `Build configuration list for PBXNativeTarget "${name}"`, { buildConfigurations: configurations, defaultConfigurationIsVisible: 0, defaultConfigurationName: 'Release' });
      const target = put('PBXNativeTarget', name, name, {
        buildConfigurationList: buildConfigurationList.value,
        buildConfigurationList_comment: buildConfigurationList.comment,
        buildPhases: [
          phase('PBXSourcesBuildPhase', name, [...swift(folder), ...swift('Shared')].map((f) => ({ ref: fileRef(f) }))),
          phase('PBXFrameworksBuildPhase', name, []),
          phase('PBXResourcesBuildPhase', name, resources.map((f) => ({ ref: fileRef(f) }))),
          ...embeds.map((e) => phase('PBXCopyFilesBuildPhase', name, [{ ref: e.productRef, settings: { ATTRIBUTES: ['RemoveHeadersOnCopy'] } }], { dstPath: q(''), dstSubfolderSpec: 13, name: q('Embed Foundation Extensions') })),
        ],
        buildRules: [],
        dependencies: embeds.map((e) => dependsOn(name, e.target)),
        name,
        productName: name,
        productReference: productRef.value,
        productReference_comment: productRef.comment,
        productType: q(type),
      });
      project.targets.push(target);
      group(project.productRefGroup).children.push(productRef);
      return { target, productRef };
    };

    // ------------------------------------------------------------ the targets
    const app = c.ios.bundleIdentifier;
    const widgets = addTarget({
      name: 'BibleCLIWatchWidgets',
      folder: 'Widgets',
      type: 'com.apple.product-type.app-extension',
      product: 'BibleCLIWatchWidgets.appex',
      id: `${app}.watchkitapp.widgets`,
      resources: typefaces,
      settings: { APPLICATION_EXTENSION_API_ONLY: 'YES', LD_RUNPATH_SEARCH_PATHS: q('$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks @executable_path/../../../../Frameworks') },
    });
    const watch = addTarget({
      name: 'BibleCLIWatch',
      folder: 'App',
      type: 'com.apple.product-type.application',
      product: 'BibleCLIWatch.app',
      id: `${app}.watchkitapp`,
      resources: [path.join(root, 'watch/App/Assets.xcassets'), ...typefaces, ...more],
      embeds: [widgets],
      settings: { ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon', LD_RUNPATH_SEARCH_PATHS: q('$(inherited) @executable_path/Frameworks') },
    });

    // the iPhone app carries the watch's inside it
    main.firstTarget.buildPhases.push(phase('PBXCopyFilesBuildPhase', 'BibleCLI', [{ ref: watch.productRef, settings: { ATTRIBUTES: ['RemoveHeadersOnCopy'] } }], { dstPath: q('$(CONTENTS_FOLDER_PATH)/Watch'), dstSubfolderSpec: 16, name: q('Embed Watch Content') }));
    main.firstTarget.dependencies.push(dependsOn('BibleCLI', watch.target));

    group(project.mainGroup).children.push(put('PBXGroup', 'Watch', 'Watch', { children: [...files.values()], name: 'Watch', sourceTree: q('<group>') }));
    return c;
  });
