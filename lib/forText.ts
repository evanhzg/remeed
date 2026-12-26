// Words of "For whom" (R068): the people looked after, the For row and the name pill.
import { isFr } from './i18n';

const en = {
  me: 'Me',
  forLabel: 'For',
  /** On someone else's stock: no name on it. */
  noName: 'No name',
  forOf: (name: string) => `For ${name}`,
  addChip: 'Person',
  addA11y: 'Add a person or pet',
  newTitle: 'A person or pet',
  editTitle: (name: string) => name,
  name: 'First name',
  kinds: { person: 'Person', pet: 'Pet' },
  kindLabel: 'Who is it?',
  color: 'Colour',
  add: 'Add',
  save: 'Save',
  full: 'Up to 12 people and pets.',
  rowNone: 'Me only',
  rowCount: (n: number) => (n === 1 ? 'Me and 1 other' : `Me and ${n} others`),
  intro: 'The people and pets you look after. Choose who stock, reminders and lists are for. People in your circle see the name on what they already see, never this list.',
  main: 'Main person',
  mainHint: 'The health log, the check-in and the emergency card are theirs. Rename them if remeed is for someone you look after, for example "Noah".',
  mainName: 'Their first name (empty: "Me")',
  others: 'People and pets',
  none: 'No one yet.',
  conditions: 'On their report',
  conditionsHint: "Only the names of their conditions, on their report. The health log stays the main person's.",
  remove: 'Remove',
  removeAsk: (name: string, items: number, reminders: number) =>
    items + reminders === 0
      ? `Remove ${name}? Nothing has their name yet.`
      : `Remove ${name}? ${[items ? (items === 1 ? '1 item' : `${items} items`) : '', reminders ? (reminders === 1 ? '1 reminder' : `${reminders} reminders`) : ''].filter(Boolean).join(' and ')} keep${items + reminders === 1 ? 's' : ''} going, without the name.`,
  removeYes: (name: string) => `Remove ${name}`,
  keep: 'Keep',
  removed: (name: string) => `${name} removed`,
};

const fr: typeof en = {
  me: 'Moi',
  forLabel: 'Pour',
  noName: 'Sans nom',
  forOf: (name) => `Pour ${name}`,
  addChip: 'Personne',
  addA11y: 'Ajouter une personne ou un animal',
  newTitle: 'Une personne ou un animal',
  editTitle: (name) => name,
  name: 'Prénom',
  kinds: { person: 'Personne', pet: 'Animal' },
  kindLabel: 'Qui est-ce ?',
  color: 'Couleur',
  add: 'Ajouter',
  save: 'Enregistrer',
  full: 'Jusqu’à 12 personnes et animaux.',
  rowNone: 'Moi seulement',
  rowCount: (n) => (n === 1 ? 'Moi et 1 autre' : `Moi et ${n} autres`),
  intro: 'Les personnes et les animaux dont vous vous occupez. Choisissez pour qui sont le stock, les rappels et les listes. Votre cercle voit le nom sur ce qu’il voit déjà, jamais cette liste.',
  main: 'Personne principale',
  mainHint: 'Le suivi de santé, le point du jour et la carte d’urgence sont les siens. Renommez-la si remeed est pour quelqu’un dont vous vous occupez, par exemple « Noah ».',
  mainName: 'Son prénom (vide : « Moi »)',
  others: 'Personnes et animaux',
  none: 'Personne pour l’instant.',
  conditions: 'Sur son rapport',
  conditionsHint: 'Seulement le nom de ses maladies, sur son rapport. Le suivi de santé reste celui de la personne principale.',
  remove: 'Retirer',
  removeAsk: (name, items, reminders) =>
    items + reminders === 0
      ? `Retirer ${name} ? Rien ne porte encore son nom.`
      : `Retirer ${name} ? ${[items ? (items === 1 ? '1 article' : `${items} articles`) : '', reminders ? (reminders === 1 ? '1 rappel' : `${reminders} rappels`) : ''].filter(Boolean).join(' et ')} ${items + reminders === 1 ? 'reste' : 'restent'}, sans le nom.`,
  removeYes: (name) => `Retirer ${name}`,
  keep: 'Garder',
  removed: (name) => `${name} : retiré·e`,
};

export const tfor = isFr ? fr : en;
