// The roadmap screen exists only in a preview build (dev.remeed.fr, built with PREVIEW set).
// Everywhere else its route is hidden from Metro and lib/devEntry.ts is the empty one, so
// neither the screen, its data nor its words reach the bundle (scripts/stamp-sw.js checks it).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (process.env.PREVIEW) {
  // "x.preview.ts" then wins over "x.ts".
  config.resolver.sourceExts = ['preview.ts', ...config.resolver.sourceExts];
} else {
  config.resolver.blockList = [config.resolver.blockList ?? []].flat().concat(/[\\/]app[\\/]roadmap\.tsx$/);
}

// Web: text sizes in rem (lib/rnwUnits.js).
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName.endsWith('/normalizeValueWithProperty') && /[\\/]react-native-web[\\/]/.test(context.originModulePath)) {
    return { type: 'sourceFile', filePath: require.resolve('./lib/rnwUnits.js') };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
