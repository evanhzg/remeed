// Words of the Lists tab and of a list: what is left, and what it costs.
import { listDate } from './dates';
import { dateLocale, HM, isFr } from './i18n';

const en = {
  toGet: (n: number): string => `${n} to get`,
  toGetOf: (n: number, total: number): string => `${n} to get of ${total}`,
  leftOf: (n: number, total: number): string => `${n} left of ${total}`,
  allTaken: 'Nothing left to get',
  taken: (n: number): string => `Taken · ${n}`,
  basket: (taken: string, left: string): string => `In the basket ${taken} · ${left} to go`,
  unpriced: (n: number): string => `${n} without a price`,
  price: 'Price (optional)',
  priceBad: 'Price not understood: write it like 1.20.',
  each: (price: string): string => `${price} each`,
  addedMany: (n: number): string => (n === 1 ? '1 item added' : `${n} items added`),
  mergedInto: (name: string, qty: string): string => `${name} was already there: now ${qty}`,
  // A to-do list speaks of tasks.
  addTask: 'Add a task',
  taskPlaceholder: 'Call the plumber, pay the rent…',
  task: 'Task',
  toDo: 'To do',
  doneTasks: (n: number): string => `Done · ${n}`,
  allDone: 'Nothing left to do.',
  tasksLeft: (n: number): string => (n === 0 ? 'Nothing left to do' : n === 1 ? '1 task left' : `${n} tasks left`),
  // Reusing a list.
  putAllBack: 'Put all back to get',
  markAllToDo: 'Mark all as to do',
  putBackMany: (n: number): string => (n === 1 ? '1 item back to get' : `${n} items back to get`),
  toDoMany: (n: number): string => (n === 1 ? '1 task back to do' : `${n} tasks back to do`),
  seeAll: (n: number): string => `See all (${n})`,
  seeAllLabel: (n: number): string => `See all ${n} usual items`,
  usual: 'Usual items',
  usualTasks: 'Usual tasks',
  usualHint: 'Ticked: what was cleared last time.',
  addN: (n: number): string => (n === 0 ? 'Add' : `Add ${n}`),
  // Who did what, on a list someone else sees.
  addedBy: (name: string, _task: boolean): string => `added by ${name}`,
  takenBy: (name: string | undefined, when: string, task: boolean): string => `${task ? 'done' : 'taken'}${name ? ` by ${name}` : ''} · ${when}`,
  sharedWith: (names: string): string => `Shared with ${names}`,
  and: 'and',
  // Lists others share with me.
  sharedWithMe: 'Shared with me',
  whose: (name: string): string => `${name}'s`,
  ownersList: (name: string): string => `${name}'s list`,
  viewOnly: (name: string): string => `${name} lets you see this list`,
  offline: (when: string, _day: boolean): string => `Offline · as of ${when} · changes need a connection`,
  notShared: 'This list is no longer shared with you.',
  openInMine: 'Open in my lists',
};

/** "de Lucas", "d’Ana". */
const deName = (name: string) => (/^[aeiouyhàâäéèêëîïôöùûüœæ]/i.test(name) ? `d’${name}` : `de ${name}`);

const fr: typeof en = {
  toGet: (n) => `${n} à prendre`,
  toGetOf: (n, total) => `${n} à prendre sur ${total}`,
  leftOf: (n, total) => `${n} restant${n > 1 ? 's' : ''} sur ${total}`,
  allTaken: 'Plus rien à prendre',
  taken: (n) => `Pris · ${n}`,
  basket: (taken, left) => `Dans le panier ${taken} · reste ${left}`,
  unpriced: (n) => `${n} sans prix`,
  price: 'Prix (facultatif)',
  priceBad: 'Prix non compris : écrivez-le comme 1,20.',
  each: (price) => `${price} l’unité`,
  addedMany: (n) => (n === 1 ? '1 article ajouté' : `${n} articles ajoutés`),
  mergedInto: (name, qty) => `${name} y était déjà : maintenant ${qty}`,
  addTask: 'Ajouter une tâche',
  taskPlaceholder: 'Appeler le plombier, payer le loyer…',
  task: 'Tâche',
  toDo: 'À faire',
  doneTasks: (n) => `Fait · ${n}`,
  allDone: 'Plus rien à faire.',
  tasksLeft: (n) => (n === 0 ? 'Plus rien à faire' : n === 1 ? '1 tâche restante' : `${n} tâches restantes`),
  putAllBack: 'Tout remettre à prendre',
  markAllToDo: 'Tout remettre à faire',
  putBackMany: (n) => (n === 1 ? '1 article remis à prendre' : `${n} articles remis à prendre`),
  toDoMany: (n) => (n === 1 ? '1 tâche remise à faire' : `${n} tâches remises à faire`),
  seeAll: (n) => `Tout voir (${n})`,
  seeAllLabel: (n) => `Voir les ${n} articles habituels`,
  usual: 'Articles habituels',
  usualTasks: 'Tâches habituelles',
  usualHint: 'Cochés : ce qui a été vidé la dernière fois.',
  addN: (n) => (n === 0 ? 'Ajouter' : `Ajouter ${n}`),
  addedBy: (name, task) => `${task ? 'ajoutée' : 'ajouté'} par ${name}`,
  takenBy: (name, when, task) => `${task ? 'faite' : 'pris'}${name ? ` par ${name}` : ''} · ${when}`,
  sharedWith: (names) => `Partagée avec ${names}`,
  and: 'et',
  sharedWithMe: 'Partagées avec moi',
  whose: (name) => deName(name),
  ownersList: (name) => `Liste ${deName(name)}`,
  viewOnly: (name) => `${name} vous laisse voir cette liste`,
  offline: (when, day) => `Hors ligne · vu ${day ? 'le' : 'à'} ${when} · les changements demandent une connexion`,
  notShared: 'Cette liste n’est plus partagée avec vous.',
  openInMine: 'Ouvrir dans mes listes',
};

/** "Manon", "Manon and Zoé", "Manon, Zoé and Lucas". */
export const nameList = (names: string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${tlx.and} ${names[names.length - 1]}`);

export const tlx = isFr ? fr : en;

/** Today or not. */
export const sameDay = (at: number, now = Date.now()) => new Date(at).toDateString() === new Date(now).toDateString();

/** When an entry was taken: its time today, else its date. */
export const takenWhen = (at: number, now = Date.now()): string => (sameDay(at, now) ? new Date(at).toLocaleTimeString(dateLocale, HM) : listDate(at, now));
