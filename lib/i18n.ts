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

// The choice made in Réglages (web) wins; otherwise French unless the device is in English.
const chosen = (() => {
  try {
    return globalThis.localStorage?.getItem('remeed-lang');
  } catch {
    return null;
  }
})();

export const isFr = chosen ? chosen === 'fr' : !locale.toLowerCase().startsWith('en');
export const t = isFr ? fr : en;
export const tName = (n: string) => (isFr ? templateNamesFr[n] ?? n : n);

/* ---------- Réglages ---------- */

const settingsEn = {
  title: 'Settings',
  back: 'Back',
  language: 'Language',
  theme: 'Theme',
  auto: 'Auto',
  light: 'Light',
  dark: 'Dark',
  backup: 'Backup',
  exportData: 'Export my data',
  importData: 'Import',
  lastExport: (date: string) => `Last export: ${date}`,
  neverExported: 'Never exported.',
  nudge: 'Your data lives only here. A fresh export keeps it safe.',
  badFile: 'This file is not a remeed backup.',
  failed: 'That did not work. Nothing else was changed.',
  confirmImport: (date: string) => `Replace your data with the backup from ${date}?`,
  install: 'Add to home screen',
  installButton: 'Install the app',
  installIos: 'In Safari: Share → Add to Home Screen.',
  installIosData: 'The installed app has its own storage: export here first, then import there.',
  installOther: 'Browser menu (⋮) → Install app, or Add to Home screen.',
  erase: 'Erase all data',
  confirmErase: 'Erase all remeed data on this device? This cannot be undone.',
  about: 'About',
  version: (v: string) => `remeed ${v}`,
  localOnly: 'Data is stored only on this device.',
};

const settingsFr: typeof settingsEn = {
  title: 'Réglages',
  back: 'Retour',
  language: 'Langue',
  theme: 'Thème',
  auto: 'Auto',
  light: 'Clair',
  dark: 'Sombre',
  backup: 'Sauvegarde',
  exportData: 'Exporter mes données',
  importData: 'Importer',
  lastExport: (date) => `Dernier export : ${date}`,
  neverExported: 'Jamais exporté.',
  nudge: "Vos données n'existent qu'ici. Un export récent les met à l'abri.",
  badFile: "Ce fichier n'est pas une sauvegarde remeed.",
  failed: "Ça n'a pas marché. Rien d'autre n'a été modifié.",
  confirmImport: (date) => `Remplacer vos données par la sauvegarde du ${date} ?`,
  install: "Installer sur l'écran d'accueil",
  installButton: "Installer l'application",
  installIos: "Dans Safari : Partager → Sur l'écran d'accueil.",
  installIosData: "L'application installée a son propre stockage : exportez ici d'abord, puis importez là-bas.",
  installOther: "Menu du navigateur (⋮) → Installer l'application, ou Ajouter à l'écran d'accueil.",
  erase: 'Effacer toutes les données',
  confirmErase: 'Effacer toutes les données remeed de cet appareil ? Action irréversible.',
  about: 'À propos',
  version: (v) => `remeed ${v}`,
  localOnly: 'Données stockées uniquement sur cet appareil.',
};

export const ts = isFr ? settingsFr : settingsEn;
