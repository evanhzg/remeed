// Preview builds only (metro.config.js). Its words are here, not in lib/i18n.ts, to stay out of the real app.
import type { DevEntry } from './devEntry';
import { isFr } from './i18n';

export type { DevEntry };

export const devEntry: DevEntry | null = {
  path: '/roadmap',
  title: 'Roadmap',
  hint: isFr ? 'Où en est le travail, et quoi tester' : 'Where the work stands, and what to test',
};
