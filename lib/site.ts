/**
 * Where the web app sits on its site: '' at the root (remeed.fr, dev.remeed.fr), '/b/<branch>' for
 * a branch's own preview on dev.remeed.fr (.github/workflows/preview-branch.yml). Set at build time
 * (app.config.js, experiments.baseUrl); Expo writes it into the bundle.
 * Expo Router adds it to its own links. Anything else that names one of the app's pages or files
 * by its path goes through `inApp` or `SITE`. The account's server and the preview's /_live/ stay
 * at the site's root.
 */
export const BASE = (process.env.EXPO_BASE_URL ?? '').replace(/\/+$/, '');

/** A file from public/ or one of the app's pages, by its path from the app's root ("/flat/badge.png"). */
export const inApp = (path: string) => BASE + path;

/** The app's address, for links that leave the page (invitations, sign-in, the widget). */
// Without react-native: lib/barcodes.ts and its tests use this file. The phone's app has no window.location.
export const SITE = typeof window !== 'undefined' && window.location?.origin ? window.location.origin + BASE : 'https://remeed.fr';
