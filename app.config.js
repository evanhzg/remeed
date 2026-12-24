// app.json, with the version worked out from git history (scripts/version.js) and, for the iPhone and
// Android app, which one of its three forms is being made (docs/NATIVE.md). Each has its own ID, so a
// test build sits beside the real one on the same phone. The web build and Expo Go use the first.
const { appVersion } = require('./scripts/version');

const VARIANTS = {
  production: { name: 'remeed', id: 'fr.remeed.app', scheme: 'remeed' },
  preview: { name: 'remeed test', id: 'fr.remeed.app.preview', scheme: 'remeed-preview' },
  development: { name: 'remeed dev', id: 'fr.remeed.app.dev', scheme: 'remeed-dev' },
};

module.exports = ({ config }) => {
  const { version, build } = appVersion();
  const variant = process.env.APP_VARIANT;
  if (variant && !VARIANTS[variant]) throw new Error(`APP_VARIANT: ${Object.keys(VARIANTS).join(', ')}, not "${variant}"`);
  const { name, id, scheme } = VARIANTS[variant || 'production'];
  return {
    ...config,
    name,
    scheme,
    // Apple takes numbers only.
    version: variant ? version.replace(/-dev$/, '') : version,
    // An update reaches the apps whose native code is the same, whatever their version (fingerprint.config.js).
    // Expo Go only opens what is made for its SDK.
    runtimeVersion: { policy: variant ? 'fingerprint' : 'sdkVersion' },
    ios: { ...config.ios, bundleIdentifier: id, buildNumber: String(build) },
    android: {
      ...config.android,
      package: id,
      versionCode: build,
      // Asked for by libraries, never used here. The error screen of a development build needs the first.
      blockedPermissions: [...(variant === 'development' ? [] : ['android.permission.SYSTEM_ALERT_WINDOW']), 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
    },
    extra: { ...config.extra, build },
  };
};
