// Words of the Lists tab and of a list: what is left, and what it costs.
import { isFr } from './i18n';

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
  addedMany: (n: number): string => `${n} items added`,
  mergedInto: (name: string, qty: string): string => `${name} was already there: now ${qty}`,
  // A to-do list speaks of tasks.
  addTask: 'Add a task',
  taskPlaceholder: 'Call the plumber, pay the rent…',
  task: 'Task',
  toDo: 'To do',
  doneTasks: (n: number): string => `Done · ${n}`,
  allDone: 'Nothing left to do.',
  tasksLeft: (n: number): string => (n === 0 ? 'Nothing left to do' : n === 1 ? '1 task left' : `${n} tasks left`),
};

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
  addedMany: (n) => `${n} articles ajoutés`,
  mergedInto: (name, qty) => `${name} y était déjà : maintenant ${qty}`,
  addTask: 'Ajouter une tâche',
  taskPlaceholder: 'Appeler le plombier, payer le loyer…',
  task: 'Tâche',
  toDo: 'À faire',
  doneTasks: (n) => `Fait · ${n}`,
  allDone: 'Plus rien à faire.',
  tasksLeft: (n) => (n === 0 ? 'Plus rien à faire' : n === 1 ? '1 tâche restante' : `${n} tâches restantes`),
};

export const tlx = isFr ? fr : en;
