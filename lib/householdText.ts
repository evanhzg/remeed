// Words of the shared household stock (lib/household.ts).
import { dateLocale, isFr, num, tpk, unitFor } from './i18n';
import { whenOf } from './household';
import { boxWord } from './packs';
import type { Item } from './predict';
import type { Move } from './store';

const en = {
  mine: 'Mine',
  at: (name: string): string => `${name}'s`,
  sides: 'Whose stock',
  viewOnly: 'You can look at this stock. To change it, ask for the right to add.',
  offline: 'No connection. This stock is read online: it comes back with the network.',
  failed: 'This stock could not be loaded.',
  retry: 'Try again',
  noAccess: 'This stock is no longer shared with you.',
  gone: 'This item is no longer there, or no longer shared.',
  notSaved: 'Not saved: no connection. The quantity shown is the last one known.',
  notDone: 'Not saved. Try again.',
  loading: 'Loading…',
  empty: 'Nothing in this stock yet.',
  addTo: (name: string): string => `Add to ${name}'s stock`,
  addedTo: (item: string, name: string): string => `${item} added to ${name}'s stock`,
  changedBy: (item: string, delta: number, unit: string): string => `${item}: ${delta > 0 ? '+' : '−'}${num(Math.abs(delta))} ${unitFor(Math.abs(delta), unit)}`,
  onList: 'On the list',
  noList: (name: string): string => `${name} has no list for this item.`,
  count: 'Quantity counted',
  threshold: 'Warn me at',
  thresholdHint: 'For everyone in this circle who follows the stock.',
  save: 'Save',
  saved: 'Saved.',
  open: 'Open the stock',
  you: 'You',
  someone: 'Someone in the circle',
  when: { today: 'today', yesterday: 'yesterday' },
  keep: 'Keep to myself',
  kept: 'Kept to yourself',
  keepHint: 'The people in your circle no longer see this item, its history or its discussion, and get no notification about it. Its reminders, and its name on a shared list, stay visible.',
  shownHint: 'The people you share your stock with see this item.',
};

const fr: typeof en = {
  mine: 'Le mien',
  at: (name) => `Chez ${name}`,
  sides: 'Quel stock',
  viewOnly: "Vous pouvez consulter ce stock. Pour le modifier, demandez le droit d’ajouter.",
  offline: 'Pas de connexion. Ce stock se lit en ligne : il revient avec le réseau.',
  failed: "Ce stock n’a pas pu être chargé.",
  retry: 'Réessayer',
  noAccess: "Ce stock n’est plus partagé avec vous.",
  gone: "Cet article n’est plus là, ou n’est plus partagé.",
  notSaved: 'Pas enregistré : pas de connexion. La quantité affichée est la dernière connue.',
  notDone: 'Pas enregistré. Réessayez.',
  loading: 'Chargement…',
  empty: "Rien dans ce stock pour l’instant.",
  addTo: (name) => `Ajouter chez ${name}`,
  addedTo: (item, name) => `${item} ajouté chez ${name}`,
  changedBy: (item, delta, unit) => `${item} : ${delta > 0 ? '+' : '−'}${num(Math.abs(delta))} ${unitFor(Math.abs(delta), unit)}`,
  onList: 'Sur la liste',
  noList: (name) => `${name} n’a pas de liste pour cet article.`,
  count: 'Quantité comptée',
  threshold: 'Prévenir à partir de',
  thresholdHint: 'Pour toutes les personnes du cercle qui suivent ce stock.',
  save: 'Enregistrer',
  saved: 'Enregistré.',
  open: 'Ouvrir le stock',
  you: 'Vous',
  someone: 'Une personne du cercle',
  when: { today: "aujourd’hui", yesterday: 'hier' },
  keep: 'Garder pour moi',
  kept: 'Gardé pour vous',
  keepHint: "Les personnes de votre cercle ne voient plus cet article, son historique ni sa discussion, et ne reçoivent aucune notification à son sujet. Ses rappels, et son nom sur une liste partagée, restent visibles.",
  shownHint: 'Les personnes avec qui vous partagez votre stock voient cet article.',
};

export const thh = isFr ? fr : en;

/** "Ana, +1 boîte, hier" */
export function moveLine(who: string, m: Pick<Move, 'delta' | 'boxes' | 'at'>, item: Pick<Item, 'box'>, now = Date.now()): string {
  const day = whenOf(m.at, now);
  const when = day === 'before' ? new Date(m.at).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', ...(new Date(m.at).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) }) : thh.when[day];
  const what = m.boxes ? `+${m.boxes} ${boxWord(item.box?.label, m.boxes, tpk.words)}` : `${m.delta > 0 ? '+' : '−'}${num(Math.abs(m.delta))}`;
  return `${who}, ${what}, ${when}`;
}
