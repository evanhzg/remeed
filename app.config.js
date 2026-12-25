// app.json, with the version worked out from git history (scripts/version.js).
const { appVersion } = require('./scripts/version');

module.exports = ({ config }) => {
  const { version, build } = appVersion();
  return {
    ...config,
    version,
    ios: { ...config.ios, buildNumber: String(build) },
    android: { ...config.android, versionCode: build },
    extra: { ...config.extra, build },
    // A branch's own preview on dev.remeed.fr lives in /b/<branch> (.github/workflows/preview-branch.yml).
    // scripts/stamp-sw.js moves what Expo leaves at the root (public/, the service worker) along with it.
    ...(process.env.PREVIEW_BASE ? { experiments: { ...config.experiments, baseUrl: process.env.PREVIEW_BASE } } : {}),
  };
};
