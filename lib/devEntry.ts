/** A page that only a preview build has. None here: lib/devEntry.preview.ts replaces this file there (metro.config.js). */
export type DevEntry = { path: '/roadmap'; title: string; hint: string };

export const devEntry: DevEntry | null = null;
