// Words of the sick-day and trip pages (lib/modes.ts).
import { isOne } from './units';
import { tca } from './careText';
import { formatGlucose, type Unit } from './diabetes';
import { dateLocale, isFr, num, HM, unitFor } from './i18n';
import { dayNumber, type PastSick, type SickCheck } from './modes';

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });

const en = {
  sick: 'Sick day',
  sickOpen: 'Sick day',
  sickIntro: 'A reminder to check, and your own plan close at hand.',
  sickStart: 'I am ill: start',
  sickStop: 'I am better: stop',
  stopped: 'Sick day stopped',
  everyLine: (n: number): string => `A reminder every ${n} h · change`,
  every: 'A reminder to check every',
  hours: (n: number): string => `${n} h`,
  times: (list: string): string => `Every day until you stop: ${list}.`,
  dayTitle: (n: number): string => `Day ${n}`,
  dayLine: (n: number, since: string): string => `Day ${n} · since ${since}`,
  today: 'today',
  next: (time: string, tomorrow: boolean): string => `Next check ${tomorrow ? 'tomorrow ' : ''}at ${time}`,
  checkTitle: 'Health check',
  check: 'Do a check',
  checkHint: 'All optional.',
  glucose: (unit: string): string => `Glucose (${unit})`,
  ketones: 'Ketones (mmol/L)',
  temp: 'Temperature (°C)',
  drank: 'I drank',
  vomit: 'I threw up',
  feel: 'How I feel',
  note: 'Note',
  addNote: 'Add a note',
  saveCheck: 'Save',
  saved: 'Saved',
  bad: (list: string): string => `Check this number: ${list}. Nothing was saved.`,
  neutral: 'Your plan or your care team says what to do with these numbers.',
  checksTitle: 'Checks',
  noChecks: 'No check noted yet.',
  removeCheck: (time: string): string => `Delete the check of ${time}`,
  removed: 'Check deleted',
  kGlucose: 'glucose',
  kKetones: 'ketones',
  kTemp: 'temperature',
  kDrank: 'drank',
  kVomit: 'threw up',
  kFeel: (word: string): string => `feels: ${word}`,
  plan: 'My sick-day plan',
  planHint: 'What your care team told you to do, and when to call them. Written while you are well, in your own words.',
  planPh: 'When to call, which numbers, what to keep doing…',
  writePlan: 'Write my plan',
  editPlan: 'Edit',
  savePlan: 'Save the plan',
  call: (name: string): string => `Call ${name}`,
  emergency: 'Emergency card',
  past: 'Past sick days',
  pastCount: (n: number): string => `${n} sick day${n > 1 ? 's' : ''}`,
  range: (from: string, to: string, n: number): string => (n === 1 ? from : `${from} to ${to} · ${n} days`),
  checkCount: (n: number): string => `${n} check${n === 1 ? '' : 's'}`,
  copy: 'Copy for the doctor',
  copied: 'Copied',
  summaryTitle: (range: string): string => `Sick day: ${range}`,
  summaryEvery: (n: number): string => `Reminder to check every ${n} h`,
  trip: 'Trip',
  tripOpen: 'Trip',
  tripIntro: 'Your dates, and remeed works out what to pack from your stock and shows your reminders in the local time.',
  newTrip: 'Plan a trip',
  name: 'Where (optional)',
  from: 'Leaving',
  to: 'Back',
  zone: 'Time zone there',
  zoneHint: 'From the list, or as written in your phone settings (Europe/Paris, America/New_York…).',
  zoneBad: 'Unknown time zone.',
  sameZone: 'Same time as here',
  margin: 'Margin',
  marginHint: 'In case of delays or loss: many people with diabetes pack double.',
  times2: (m: number): string => `× ${num(m)}`,
  save: 'Save',
  edit: 'Edit',
  remove: 'Delete this trip',
  dates: (from: string, to: string, n: number): string => `${day(from)} to ${day(to)} · ${n} days`,
  pack: 'To pack',
  packHint: 'Daily use from your stock × days × margin.',
  need: (need: number, unit: string, have: number): string => `${need} ${unitFor(need, unit)} · you have ${have}`,
  missing: (n: number, unit: string): string => `${n} ${unitFor(n, unit)} missing`,
  noPace: 'Items without a known pace are not counted: add their daily use on their page.',
  undo: 'Undo',
  makeList: 'Make the packing list',
  madeList: 'Packing list made',
  addMissing: 'Add what is missing to the pharmacy',
  addedMissing: (n: number): string => `${n} added to the pharmacy list`,
  listName: (name: string): string => (name ? `Packing: ${name}` : 'Packing'),
  essentials: ['Prescriptions (or their photo)', 'Emergency card', 'Health insurance card (EHIC in Europe)', 'Phone charger'],
  essentialsDiabetes: ['Sugar for lows', 'Spare meter and strips', 'Cool pouch for insulin', 'Spare pens or sets'],
  clock: 'Your reminders there',
  clockHint: 'They ring by the phone’s clock, which takes the local time when you land: 8:00 stays 8:00 there. Here is what each time is back home.',
  clockRow: (title: string, there: string, home: string): string => `${title}: ${there} there · ${home} at home`,
  nextDay: ' (next day)',
  prevDay: ' (day before)',
  doctor: 'For long-acting insulin or a treatment at a set time, ask your doctor how to move from one time zone to the other.',
  cardTitle: (n: number): string => `Sick day · day ${n}`,
  tripCard: (n: number, name: string): string => (n <= 0 ? `On your trip${name ? ` to ${name}` : ''}` : `Trip${name ? ` to ${name}` : ''} in ${n} day${n > 1 ? 's' : ''}`),
  tripCardHint: (missing: number): string => (missing ? `${missing} item${missing > 1 ? 's' : ''} to get before leaving` : 'Your stock covers the trip'),
};

const fr: typeof en = {
  sick: 'Jour de maladie',
  sickOpen: 'Jour de maladie',
  sickIntro: 'Un rappel pour faire le point, et votre propre plan sous la main.',
  sickStart: 'Je suis malade : commencer',
  sickStop: 'Ça va mieux : arrêter',
  stopped: 'Jour de maladie arrêté',
  everyLine: (n) => `Un rappel toutes les ${n} h · modifier`,
  every: 'Un rappel pour faire le point toutes les',
  hours: (n) => `${n} h`,
  times: (list) => `Chaque jour jusqu’à l’arrêt : ${list}.`,
  dayTitle: (n) => `Jour ${n}`,
  dayLine: (n, since) => `Jour ${n} · depuis ${since}`,
  today: "aujourd’hui",
  next: (time, tomorrow) => `Prochain point ${tomorrow ? 'demain ' : ''}à ${time}`,
  checkTitle: 'Point santé',
  check: 'Faire le point',
  checkHint: 'Tout est facultatif.',
  glucose: (unit) => `Glycémie (${unit})`,
  ketones: 'Cétones (mmol/L)',
  temp: 'Température (°C)',
  drank: "J’ai bu",
  vomit: "J’ai vomi",
  feel: 'Comment je me sens',
  note: 'Note',
  addNote: 'Ajouter un mot',
  saveCheck: 'Enregistrer',
  saved: 'Enregistré',
  bad: (list) => `Vérifiez ce chiffre : ${list}. Rien n’a été enregistré.`,
  neutral: 'Votre plan ou votre équipe soignante dit quoi faire avec ces chiffres.',
  checksTitle: 'Points faits',
  noChecks: 'Aucun point noté pour le moment.',
  removeCheck: (time) => `Supprimer le point de ${time}`,
  removed: 'Point supprimé',
  kGlucose: 'glycémie',
  kKetones: 'cétones',
  kTemp: 'température',
  kDrank: 'a bu',
  kVomit: 'a vomi',
  kFeel: (word) => `ressenti : ${word.toLowerCase()}`,
  plan: 'Mon plan pour les jours de maladie',
  planHint: "Ce que votre équipe soignante vous a dit de faire, et quand l’appeler. Écrit à tête reposée, avec vos mots.",
  planPh: 'Quand appeler, quels numéros, ce qu’il faut continuer…',
  writePlan: 'Écrire mon plan',
  editPlan: 'Modifier',
  savePlan: 'Enregistrer le plan',
  call: (name) => `Appeler ${name}`,
  emergency: "Carte d’urgence",
  past: 'Jours de maladie passés',
  pastCount: (n) => `${n} épisode${n > 1 ? 's' : ''}`,
  range: (from, to, n) => (n === 1 ? from : `Du ${from} au ${to} · ${n} jours`),
  checkCount: (n) => `${n} point${n > 1 ? 's' : ''}`,
  copy: 'Copier pour le médecin',
  copied: 'Copié',
  summaryTitle: (range) => `Jour de maladie : ${range}`,
  summaryEvery: (n) => `Rappel pour faire le point toutes les ${n} h`,
  trip: 'Voyage',
  tripOpen: 'Voyage',
  tripIntro: "Vos dates, et remeed calcule quoi emporter à partir de votre stock et montre vos rappels à l’heure locale.",
  newTrip: 'Préparer un voyage',
  name: 'Où (facultatif)',
  from: 'Départ',
  to: 'Retour',
  zone: 'Fuseau horaire sur place',
  zoneHint: 'Dans la liste, ou tel qu’écrit dans les réglages du téléphone (Europe/Paris, America/New_York…).',
  zoneBad: 'Fuseau horaire inconnu.',
  sameZone: "Même heure qu’ici",
  margin: 'Marge',
  marginHint: 'En cas de retard ou de perte : beaucoup de personnes diabétiques emportent le double.',
  times2: (m) => `× ${num(m)}`,
  save: 'Enregistrer',
  edit: 'Modifier',
  remove: 'Supprimer ce voyage',
  dates: (from, to, n) => `Du ${day(from)} au ${day(to)} · ${n} jours`,
  pack: 'À emporter',
  packHint: 'Usage par jour de votre stock × jours × marge.',
  need: (need, unit, have) => `${need} ${unitFor(need, unit)} · vous en avez ${have}`,
  missing: (n, unit) => `${n} ${unitFor(n, unit)} manquant${isOne(n, true) ? '' : 's'}`,
  noPace: "Les articles sans rythme connu ne sont pas comptés : indiquez leur usage par jour sur leur fiche.",
  undo: 'Annuler',
  makeList: 'Créer la liste de bagages',
  madeList: 'Liste de bagages créée',
  addMissing: 'Ajouter les manquants à la pharmacie',
  addedMissing: (n) => `${n} ajoutés à la liste pharmacie`,
  listName: (name) => (name ? `Bagages : ${name}` : 'Bagages'),
  essentials: ['Ordonnances (ou leur photo)', "Carte d’urgence", 'Carte Vitale, et carte européenne d’assurance maladie en Europe', 'Chargeur du téléphone'],
  essentialsDiabetes: ['Sucre pour les hypos', 'Lecteur et bandelettes de secours', "Pochette isotherme pour l’insuline", 'Stylos ou cathéters de secours'],
  clock: 'Vos rappels sur place',
  clockHint: "Ils sonnent à l’heure du téléphone, qui prend l’heure locale à l’arrivée : 8 h reste 8 h sur place. Voici à quelle heure de chez vous ça correspond.",
  clockRow: (title, there, home) => `${title} : ${there} sur place · ${home} chez vous`,
  nextDay: ' (lendemain)',
  prevDay: ' (veille)',
  doctor: "Pour l’insuline lente ou un traitement à heure fixe, demandez à votre médecin comment passer d’un fuseau à l’autre.",
  cardTitle: (n) => `Jour de maladie · jour ${n}`,
  tripCard: (n, name) => (n <= 0 ? `En voyage${name ? ` : ${name}` : ''}` : `Voyage${name ? ` : ${name}` : ''} dans ${n} jour${n > 1 ? 's' : ''}`),
  tripCardHint: (missing) => (missing ? `${missing} article${missing > 1 ? 's' : ''} à prévoir avant de partir` : 'Votre stock couvre le voyage'),
};

export const tmo = isFr ? fr : en;

export const sickTime = (at: number) => new Date(at).toLocaleTimeString(dateLocale, HM);
export const dayName = (d: string) => day(d);

/** "depuis mardi"; a date once the weekday would be ambiguous. */
export function sinceName(since: string, today: string): string {
  const n = dayNumber(since, today);
  if (n === 1) return tmo.today;
  const date = new Date(`${since}T12:00:00`);
  return n <= 7 ? date.toLocaleDateString(dateLocale, { weekday: 'long' }) : `${isFr ? 'le ' : ''}${date.toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' })}`;
}

/** What a check says: the numbers as noted, never judged. */
export function checkValues(c: SickCheck, unit: Unit): string {
  return [
    c.glucose !== undefined ? `${tmo.kGlucose} ${num(formatGlucose(c.glucose, unit))} ${unit}` : null,
    c.ketones !== undefined ? `${tmo.kKetones} ${num(c.ketones)} mmol/L` : null,
    c.temp !== undefined ? `${num(c.temp)} °C` : null,
    c.drank ? tmo.kDrank : null,
    c.vomit ? tmo.kVomit : null,
    c.feel ? tmo.kFeel(tca.moods[c.feel - 1]) : null,
    c.note ?? null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const pastRange = (p: Pick<PastSick, 'from' | 'to'>) => tmo.range(day(p.from), day(p.to), dayNumber(p.from, p.to));

/** Plain text for the doctor: the dates, then the checks by day and hour. */
export function sickSummary(p: PastSick, unit: Unit): string {
  const lines = [tmo.summaryTitle(pastRange(p)), tmo.summaryEvery(p.every)];
  let last = '';
  for (const c of p.checks) {
    const d = new Date(c.at).toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });
    if (d !== last) lines.push('', (last = d));
    lines.push(`${sickTime(c.at)} · ${checkValues(c, unit)}`);
  }
  if (!p.checks.length) lines.push('', tmo.noChecks);
  return lines.join('\n');
}
/** Time zones offered first. */
export const ZONES = ['Europe/London', 'Europe/Lisbon', 'America/New_York', 'America/Montreal', 'America/Los_Angeles', 'America/Guadeloupe', 'Indian/Reunion', 'Africa/Casablanca', 'Asia/Dubai', 'Asia/Tokyo', 'Asia/Bangkok', 'Australia/Sydney'];
