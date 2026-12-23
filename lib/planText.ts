// Words of the Plan page: how it is shown, and what is under way.
import { isFr } from './i18n';

const en = {
  view: 'View',
  rows: 'Lines',
  grid: 'Grid',
  lists: (n: number): string => `${n} list${n > 1 ? 's' : ''}`,
  fold: (name: string): string => `Fold ${name}`,
  unfold: (name: string): string => `Unfold ${name}`,
  stages: { doing: 'Under way', todo: 'To start', done: 'Reached' },
  underWay: (pct: number): string => `under way · ${pct}%`,
  pct: (pct: number): string => `${pct}%`,
  suggestHint: 'One tap turns it on. You can change it later.',
};

const fr: typeof en = {
  view: 'Affichage',
  rows: 'En lignes',
  grid: 'En grille',
  lists: (n) => `${n} liste${n > 1 ? 's' : ''}`,
  fold: (name) => `Replier ${name}`,
  unfold: (name) => `Déplier ${name}`,
  stages: { doing: 'En cours', todo: 'À commencer', done: 'Atteints' },
  underWay: (pct) => `en cours · ${pct} %`,
  pct: (pct) => `${pct} %`,
  suggestHint: 'Un appui suffit pour activer. Tout reste modifiable.',
};

export const tplan = isFr ? fr : en;
