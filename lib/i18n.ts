// Minimal FR/EN strings. Keep labels short: icons carry most of the meaning.

const en = {
  today: 'Today',
  stock: 'Stock',
  plan: 'Plan',
  talk: 'Talk',
  add: 'Add',
  allGood: 'All good.',
  nothingDue: 'Nothing to restock or change.',
  emptyStock: 'No items yet.',
  addFirst: 'Add your first item',
  daysLeft: (n: number) => (n <= 0 ? 'out' : n === 1 ? '1 day' : `${n} days`),
  changeIn: (n: number) => (n <= 0 ? 'change now' : n === 1 ? 'change tomorrow' : `change in ${n} d`),
  expiresIn: (n: number) => (n <= 0 ? 'expired' : `expires in ${n} d`),
  dayShort: 'd',
  low: 'low',
  restockSoon: 'Restock soon',
  dueNow: 'Due now',
  changed: 'Changed',
  name: 'Name',
  qty: 'Quantity',
  unit: 'Unit',
  perDay: 'Used per day',
  changeEvery: 'Change every (days)',
  minQty: 'Alert below',
  lead: 'Warn days before',
  save: 'Save',
  delete: 'Delete',
  history: 'History',
  pickType: 'What is it?',
  custom: 'Other',
  soonTitle: 'Coming up',
  planSoon: 'Calendar, Google & Proton sync — coming in Plan.',
  talkSoon: 'Shared threads with family — coming in Talk.',
};

const fr: typeof en = {
  today: "Aujourd'hui",
  stock: 'Stock',
  plan: 'Agenda',
  talk: 'Discu',
  add: 'Ajouter',
  allGood: 'Tout va bien.',
  nothingDue: 'Rien à racheter ni à changer.',
  emptyStock: 'Aucun article.',
  addFirst: 'Ajouter un premier article',
  daysLeft: (n) => (n <= 0 ? 'épuisé' : n === 1 ? '1 jour' : `${n} jours`),
  changeIn: (n) => (n <= 0 ? 'à changer' : n === 1 ? 'à changer demain' : `à changer dans ${n} j`),
  expiresIn: (n) => (n <= 0 ? 'périmé' : `périme dans ${n} j`),
  dayShort: ' j',
  low: 'bas',
  restockSoon: 'À racheter',
  dueNow: 'Maintenant',
  changed: 'Changé',
  name: 'Nom',
  qty: 'Quantité',
  unit: 'Unité',
  perDay: 'Utilisé par jour',
  changeEvery: 'Changer tous les (jours)',
  minQty: 'Alerte sous',
  lead: 'Prévenir (jours avant)',
  save: 'Enregistrer',
  delete: 'Supprimer',
  history: 'Historique',
  pickType: "C'est quoi ?",
  custom: 'Autre',
  soonTitle: 'À venir',
  planSoon: 'Calendrier, sync Google & Proton — arrive dans Agenda.',
  talkSoon: 'Discussions partagées en famille — arrive dans Discu.',
};

const templateNamesFr: Record<string, string> = {
  'CGM sensor': 'Capteur CGM',
  'Pump site': 'Cathéter pompe',
  'Insulin pen': "Stylo d'insuline",
  'Pen needles': 'Aiguilles stylo',
  'Test strips': 'Bandelettes',
  Pills: 'Comprimés',
};

const locale = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale ?? 'en';
  } catch {
    return 'en';
  }
})();

export const isFr = locale.toLowerCase().startsWith('fr');
export const t = isFr ? fr : en;
export const tName = (n: string) => (isFr ? templateNamesFr[n] ?? n : n);
