import { isFr, num, unitFor } from './i18n';

const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '±0');

const en = {
  undo: 'Undo',
  stock: (name: string, n: number, unit: string) => `${name}: ${signed(n)} ${unitFor(n, unit)}`,
  changed: (name: string) => `${name}: changed`,
  counted: (name: string, n: number, unit: string) => `${name}: ${num(n)} ${unitFor(n, unit)} counted`,
  yesterday: 'It was yesterday',
  deleted: (name: string) => `${name} deleted`,
  cleared: (n: number) => `${n} ticked cleared`,
  trip: 'Trip deleted',
  result: 'Result deleted',
  question: 'Question removed',
  setCount: 'Set the count',
  dropLine: 'Undo this line',
  changedOn: 'Changed on',
  line: (when: string) => `History line, ${when}`,
  why: { use: 'Used', restock: 'Added', change: 'Changed', correct: 'Recounted' },
};

const fr: typeof en = {
  undo: 'Annuler',
  stock: (name, n, unit) => `${name} : ${signed(n)} ${unitFor(n, unit)}`,
  changed: (name) => `${name} : changé`,
  counted: (name, n, unit) => `${name} : ${num(n)} ${unitFor(n, unit)} comptés`,
  yesterday: 'C’était hier',
  deleted: (name) => `${name} : supprimé`,
  cleared: (n) => (n > 1 ? `${n} cochés vidés` : '1 coché vidé'),
  trip: 'Voyage supprimé',
  result: 'Résultat supprimé',
  question: 'Question retirée',
  setCount: 'Corriger le nombre',
  dropLine: 'Annuler cette ligne',
  changedOn: 'Changé le',
  line: (when) => `Ligne d’historique, ${when}`,
  why: { use: 'Utilisé', restock: 'Ajouté', change: 'Changé', correct: 'Recompté' },
};

export const tun = isFr ? fr : en;
