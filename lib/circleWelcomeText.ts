// The first minute after an invitation: what one can do, notifications, a hint in the
// owner's space, the way to the circle, and what the owner sees once someone joined.
import type { Role, Scope } from './circle';
import { isFr } from './i18n';

const en = {
  title: (name: string) => `You are in ${name}'s circle.`,
  shared: 'Shared with you',
  can: (scope: Scope, role: Role, name: string): string => {
    const edit = role === 'editor';
    if (scope === 'diabetes') return `You see ${name}'s glucose and insulin log. Read only: nobody else writes in it.`;
    if (scope === 'reminders') return edit ? 'You see reminders and appointments, add or tick them, and discuss them.' : 'You see reminders and appointments, and can discuss them.';
    if (scope === 'stock') return edit ? 'You see the stock, add items, change quantities, and discuss them.' : 'You see the stock and can discuss it.';
    if (scope === 'lists') return edit ? 'You see the lists, add and tick entries, and discuss them.' : 'You see the lists and can discuss them.';
    return edit ? 'You see the shared goals, tick their steps, and discuss them.' : 'You see the shared goals and can discuss them.';
  },
  notifications: 'Your notifications',
  choose: 'Choose what you want to hear about. Nothing is on unless you pick it; you can change this later in My circle.',
  alerts: (name: string) => `${name} may also choose to have you told when a reminder stays undone. That needs notifications on for your device.`,
  pushWhy: 'Turn them on to receive what you chose here.',
  install: 'On iPhone, notifications need the installed app: tap Share, then "Add to Home Screen". Open remeed from its icon, sign in with the same email, and turn notifications on.',
  open: (name: string) => `Open ${name}'s space`,

  hintTitle: 'To get started',
  hintDone: '"Done" ticks a reminder.',
  hintStock: '− and + change the stock.',
  hintLists: 'Tap a box to tick a line.',
  hintGoals: 'Tap a step to tick it.',
  hintTalk: (name: string) => `The speech bubble next to an element opens its discussion with ${name}.`,
  hintRead: 'Nothing to tap here: the page updates on its own.',
  gotIt: 'Got it',

  noReminders: (name: string) => `${name} has no reminder yet.`,
  noStock: (name: string) => `${name} has no item in stock yet.`,
  noLists: (name: string) => `${name} has no list yet.`,

  homeTitle: 'Your circle',
  homeBody: 'What is shared with you is in My circle, also reached from Settings → Sharing.',
  homeOpen: (name: string) => `See ${name}'s space`,
  circles: 'My circle',
  invited: 'I was invited: sign in',

  joined: (name: string) => `${name} joined your circle.`,
  tell: (name: string) => `Tell ${name} if a reminder goes unanswered`,
  tellHow: 'In a reminder with a set time: "Remind me again", then "Tell someone too".',
};

const fr: typeof en = {
  title: (name) => `Vous êtes dans le cercle de ${name}.`,
  shared: 'Partagé avec vous',
  can: (scope, role, name) => {
    const edit = role === 'editor';
    if (scope === 'diabetes') return `Vous voyez le suivi glycémie et insuline de ${name}. En lecture seule : personne d'autre n'y écrit.`;
    if (scope === 'reminders') return edit ? 'Vous voyez les rappels et rendez-vous, vous pouvez en ajouter, les cocher et en discuter.' : 'Vous voyez les rappels et rendez-vous, et vous pouvez en discuter.';
    if (scope === 'stock') return edit ? 'Vous voyez le stock, vous pouvez ajouter des articles, changer les quantités et en discuter.' : 'Vous voyez le stock et vous pouvez en discuter.';
    if (scope === 'lists') return edit ? 'Vous voyez les listes, vous pouvez y ajouter, cocher et en discuter.' : 'Vous voyez les listes et vous pouvez en discuter.';
    return edit ? 'Vous voyez les objectifs partagés, vous pouvez cocher leurs étapes et en discuter.' : 'Vous voyez les objectifs partagés et vous pouvez en discuter.';
  },
  notifications: 'Vos notifications',
  choose: 'Choisissez ce dont vous voulez des nouvelles. Rien n’est activé sans votre choix, et vous pourrez le changer dans Mon cercle.',
  alerts: (name) => `${name} peut aussi choisir de vous prévenir si un rappel reste sans réponse. Il faut pour cela que les notifications soient activées sur votre appareil.`,
  pushWhy: 'Activez-les pour recevoir ce que vous avez choisi ici.',
  install: "Sur iPhone, les notifications demandent l'app installée : touchez Partager, puis « Sur l'écran d'accueil ». Ouvrez remeed depuis son icône, connectez-vous avec le même e-mail et activez les notifications.",
  open: (name) => `Ouvrir l'espace de ${name}`,

  hintTitle: 'Pour commencer',
  hintDone: '« Fait » coche un rappel.',
  hintStock: '− et + changent le stock.',
  hintLists: 'Touchez une case pour cocher une ligne.',
  hintGoals: 'Touchez une étape pour la cocher.',
  hintTalk: (name) => `La bulle à côté d'un élément ouvre sa discussion avec ${name}.`,
  hintRead: 'Rien à toucher ici : la page se met à jour toute seule.',
  gotIt: 'Compris',

  noReminders: (name) => `${name} n'a pas encore de rappel.`,
  noStock: (name) => `${name} n'a pas encore d'article en stock.`,
  noLists: (name) => `${name} n'a pas encore de liste.`,

  homeTitle: 'Votre cercle',
  homeBody: 'Ce qu’on partage avec vous est dans Mon cercle, aussi accessible par Réglages → Partage.',
  homeOpen: (name) => `Voir l'espace de ${name}`,
  circles: 'Mon cercle',
  invited: 'J’ai été invité·e : me connecter',

  joined: (name) => `${name} a rejoint votre cercle.`,
  tell: (name) => `Prévenir ${name} si un rappel reste sans réponse`,
  tellHow: 'Dans un rappel à heure fixe : « Me relancer », puis « Prévenir aussi ».',
};

export const tcw = isFr ? fr : en;
