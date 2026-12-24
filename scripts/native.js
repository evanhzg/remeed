// The iPhone and Android app, made and updated with Expo's cloud (docs/NATIVE.md).
//
//   npm run native -- build preview android            → an APK to install, with a link
//   npm run native -- build preview-simulator ios      → for a Mac's simulator
//   npm run native -- update preview "What changed"    → to the installed test apps, without a new build
//   npm run native -- expo-go "What changed"           → to Expo Go, on an iPhone or Android phone
//
// Anything after that goes to eas-cli as it is.

const { spawnSync } = require('node:child_process');
const { rmSync, writeFileSync } = require('node:fs');
const { appVersion, SENT } = require('./version');

const eas = (args, env = {}) => {
  const r = spawnSync('npx', ['--yes', 'eas-cli@latest', ...args], { stdio: 'inherit', env: { ...process.env, ...env } });
  return r.status ?? 1;
};
const usage = () => {
  console.error('native: build <profile> <android|ios> | update <preview|production> "message" | expo-go "message"');
  return 1;
};

function main([what, ...rest]) {
  if (what === 'build') {
    const [profile, platform, ...more] = rest;
    if (!profile || !['android', 'ios'].includes(platform)) return usage();
    const { version, build } = appVersion();
    if (!build) throw new Error('version: this computer lacks the git history (git fetch --unshallow)');
    // The build machine has no history to count: it reads this (scripts/version.js). .easignore lets it through.
    writeFileSync(SENT, JSON.stringify({ version, build }));
    try {
      return eas(['build', '--profile', profile, '--platform', platform, ...more]);
    } finally {
      rmSync(SENT, { force: true });
    }
  }
  if (what === 'update') {
    const [channel, message, ...more] = rest;
    if (!['preview', 'production'].includes(channel) || !message) return usage();
    return eas(['update', '--channel', channel, '--environment', channel, '--message', message, ...more], { APP_VARIANT: channel });
  }
  if (what === 'expo-go') {
    const [message, ...more] = rest;
    if (!message) return usage();
    // No variant: made for Expo Go's own SDK (app.config.js).
    return eas(['update', '--channel', 'expo-go', '--environment', 'preview', '--message', message, ...more], { APP_VARIANT: '' });
  }
  return usage();
}

process.exitCode = main(process.argv.slice(2));
