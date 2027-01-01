// Expo's default Metro config (monorepo-aware since SDK 52) plus:
//  - .db assets: the BSB pack ships inside the app bundle
//  - .words assets: when each word of a recording is said (watch/App/Times)
//  - bible-core is consumed as TS source whose relative imports use the
//    NodeNext ".js" suffix; resolve those to the .ts file.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('db', 'words');

const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.startsWith('.') && moduleName.endsWith('.js') && /bible-core[\\/]src/.test(context.originModulePath)) {
    moduleName = moduleName.slice(0, -3) + '.ts';
  }
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
