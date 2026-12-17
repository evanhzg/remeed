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
  };
};
