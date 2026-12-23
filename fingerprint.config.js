// What decides that an installed app can't take an update (lib: @expo/fingerprint). The version, the build
// number and the npm scripts move without the native code changing: left out, or no update would ever arrive.
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  sourceSkips: ['ExpoConfigVersions', 'ExpoConfigRuntimeVersionIfString', 'ExpoConfigExtraSection', 'PackageJsonScriptsAll'],
};
