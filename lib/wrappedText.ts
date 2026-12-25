// Words of the look back (lib/wrapped.ts): a month, a year. Warm and short;
// what is in a picture names nothing of the person's: only counts and these words.
import { isFr, dateLocale } from './i18n';

const at = (day: string) => new Date(`${day}T12:00:00`);
const enDate = (day: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) => at(day).toLocaleDateString(dateLocale, opts);
/** "1er novembre", as French writes the first of a month. */
const frDate = (day: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }) => at(day).toLocaleDateString('fr-FR', opts).replace(/^1(?= )/, '1er');
const monthDay = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}-15`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const s = (n: number) => (n > 1 ? 's' : '');

const en = {
  monthName: (year: number, month: number): string => cap(enDate(monthDay(year, month), { month: 'long', year: 'numeric' })),
  monthTitle: (year: number, month: number): string => `Your ${enDate(monthDay(year, month), { month: 'long' })}`,
  yearTitle: (year: number): string => `Your ${year}`,
  /** A year begun part-way is never called "your year". */
  sinceTitle: (year: number, day: string): string => `${year}, since ${enDate(day)}`,
  sinceLabel: (day: string): string => `Since ${enDate(day, { day: 'numeric', month: 'long', year: 'numeric' })}`,
  monthFrom: (year: number, month: number, day: string): string => `${cap(enDate(monthDay(year, month), { month: 'long', year: 'numeric' }))}, from the ${at(day).getDate()}`,
  since: (day: string): string => `You have been noting since ${enDate(day)}: this is what there is from that day.`,
  notAYear: 'Not a whole year: these are your beginnings.',
  soFar: 'Up to today.',
  kind: 'Each day noted counts. The others were lived too.',

  daysEyebrow: 'Your days',
  days: (n: number): string => `day${s(n)} with something noted`,
  remindersEyebrow: 'Your reminders',
  reminders: (n: number): string => `reminder${s(n)} done`,
  remindersLine: 'Each one a small thing done for yourself.',
  partial: 'At least: the oldest ones are no longer kept.',
  habitEyebrow: 'Your steadiest habit',
  habit: (n: number, title: string): string => `day${s(n)} with “${title}”`,
  habitLine: 'The reminder you came back to most.',
  habitShared: (n: number): string => `day${s(n)} for my steadiest habit`,
  goalsEyebrow: 'Your goals',
  finished: (n: number): string => `goal${s(n)} seen through`,
  steps: (n: number): string => `step${s(n)} done`,
  andSteps: (n: number): string => `And ${n} step${s(n)} ticked.`,
  listsEyebrow: 'Your lists',
  lists: (n: number): string => `thing${s(n)} ticked off`,
  listsNote: 'Counted among those still on your lists.',
  mealsEyebrow: 'Your meals',
  meals: (n: number): string => `meal${s(n)} noted`,
  usual: (name: string, n: number): string => `Most often: ${name} (${n} times).`,
  workoutsEyebrow: 'Moving',
  workouts: (n: number): string => `workout${s(n)}`,
  minutes: (n: number): string => `${n} minute${s(n)} in all.`,
  weekEyebrow: 'Your gentlest week',
  week: (n: number): string => `day${s(n)} closed`,
  weekLine: (from: string, to: string): string => `From ${enDate(from)} to ${enDate(to)}, you took the time to close your days.`,
  endEyebrow: 'To finish',
  meeds: (n: number): string => `meed${s(n)} earned`,
  thanks: 'Thank you for taking care of yourself.',
  quiet: 'Days without anything noted are part of life too.',

  emptyTitle: 'Nothing noted here',
  empty: 'There is nothing to show for this time, and that is all right. Quiet months happen.',

  healthAdd: 'Add my measures',
  healthEyebrow: 'Your measures',
  tir: 'of readings in your range',
  average: (value: string, unit: string): string => `Average ${value} ${unit}.`,
  readings: (n: number): string => `${n} reading${s(n)}.`,
  moodBig: 'average mood out of 5',
  mood: (value: string, days: number): string => `Mood: ${value} out of 5 on average, noted ${days} day${s(days)}.`,
  painBig: 'average pain out of 10',
  pain: (value: string, days: number): string => `Pain: ${value} out of 10 on average, noted ${days} day${s(days)}.`,
  insulinBig: (n: number): string => `insulin entr${n > 1 ? 'ies' : 'y'} noted`,
  insulin: (n: number): string => `${n} insulin entr${n > 1 ? 'ies' : 'y'} noted.`,
  testsBig: (n: number): string => `questionnaire${s(n)} filled in`,
  tests: (n: number): string => `${n} questionnaire${s(n)} filled in.`,
  sensorPartial: 'Sensor readings stay 30 days on this device: older ones are not counted.',
  healthNote: 'What was noted, without any judgement. Not medical advice. This page is never made into a picture.',

  share: 'Share this page',
  shareShort: 'Share',
  shareFailed: 'The picture could not be made.',
  previous: 'Previous',
  next: 'Next',
  close: 'Close',
  pageOf: (n: number, of: number): string => `Page ${n} of ${of}`,
  hint: 'Tap, swipe or use the arrow keys.',

  card: 'A gentle look at what you noted.',
  listTitle: 'Your months and years',
  listHint: 'What you noted, month by month.',
  listOpen: 'Look back',
  years: 'Years',
  months: 'Months',
  none: 'Nothing to look back at yet: come back after a few days of noting.',
  soon: (year: number): string => `${year} will be here on 26 December.`,
};

/** "de novembre", "d'avril". */
const de = (name: string) => (/^[aeiouhéè]/i.test(name) ? `d’${name}` : `de ${name}`);
const frMonth = (year: number, month: number) => frDate(monthDay(year, month), { month: 'long' });

const fr: typeof en = {
  monthName: (year, month) => cap(frDate(monthDay(year, month), { month: 'long', year: 'numeric' })),
  monthTitle: (year, month) => `Votre mois ${de(frMonth(year, month))}`,
  yearTitle: (year) => `Votre année ${year}`,
  sinceTitle: (year, day) => `${year}, depuis le ${frDate(day)}`,
  sinceLabel: (day) => `Depuis le ${frDate(day, { day: 'numeric', month: 'long', year: 'numeric' })}`,
  monthFrom: (year, month, day) => `${cap(frDate(monthDay(year, month), { month: 'long', year: 'numeric' }))}, à partir du ${at(day).getDate() === 1 ? '1er' : at(day).getDate()}`,
  since: (day) => `Vous notez depuis le ${frDate(day)} : voici ce qu’il y a depuis ce jour-là.`,
  notAYear: 'Pas une année entière : ce sont vos débuts.',
  soFar: 'Jusqu’à aujourd’hui.',
  kind: 'Chaque jour noté compte. Les autres ont été vécus aussi.',

  daysEyebrow: 'Vos jours',
  days: (n) => `jour${s(n)} avec quelque chose de noté`,
  remindersEyebrow: 'Vos rappels',
  reminders: (n) => `rappel${s(n)} fait${s(n)}`,
  remindersLine: 'Autant de petits gestes pour vous.',
  partial: 'Au moins : les plus anciens ne sont plus gardés.',
  habitEyebrow: 'Votre habitude la plus régulière',
  habit: (n, title) => `jour${s(n)} avec « ${title} »`,
  habitLine: 'Le rappel auquel vous êtes le plus revenu·e.',
  habitShared: (n) => `jour${s(n)} pour mon habitude la plus régulière`,
  goalsEyebrow: 'Vos objectifs',
  finished: (n) => `objectif${s(n)} mené${s(n)} au bout`,
  steps: (n) => `étape${s(n)} franchie${s(n)}`,
  andSteps: (n) => `Et ${n} étape${s(n)} cochée${s(n)}.`,
  listsEyebrow: 'Vos listes',
  lists: (n) => `case${s(n)} cochée${s(n)}`,
  listsNote: 'Comptées parmi celles encore sur vos listes.',
  mealsEyebrow: 'Vos repas',
  meals: (n) => `repas noté${s(n)}`,
  usual: (name, n) => `Le plus souvent : ${name} (${n} fois).`,
  workoutsEyebrow: 'Bouger',
  workouts: (n) => `séance${s(n)} de sport`,
  minutes: (n) => `${n} minute${s(n)} en tout.`,
  weekEyebrow: 'Votre semaine la plus douce',
  week: (n) => `journée${s(n)} clôturée${s(n)}`,
  weekLine: (from, to) => `Du ${frDate(from)} au ${frDate(to)}, vous avez pris le temps de clôturer vos journées.`,
  endEyebrow: 'Pour finir',
  meeds: (n) => `meed${s(n)} gagné${s(n)}`,
  thanks: 'Merci d’avoir pris soin de vous.',
  quiet: 'Les jours sans rien de noté font aussi partie de la vie.',

  emptyTitle: 'Rien de noté ici',
  empty: 'Il n’y a rien à montrer pour cette période, et ce n’est pas grave. Les mois calmes existent.',

  healthAdd: 'Ajouter mes mesures',
  healthEyebrow: 'Vos mesures',
  tir: 'des mesures dans votre cible',
  average: (value, unit) => `Moyenne ${value} ${unit}.`,
  readings: (n) => `${n} mesure${s(n)}.`,
  moodBig: 'd’humeur moyenne sur 5',
  mood: (value, days) => `Humeur : ${value} sur 5 en moyenne, notée ${days} jour${s(days)}.`,
  painBig: 'de douleur moyenne sur 10',
  pain: (value, days) => `Douleur : ${value} sur 10 en moyenne, notée ${days} jour${s(days)}.`,
  insulinBig: (n) => `saisie${s(n)} d’insuline`,
  insulin: (n) => `${n} saisie${s(n)} d’insuline.`,
  testsBig: (n) => `questionnaire${s(n)} rempli${s(n)}`,
  tests: (n) => `${n} questionnaire${s(n)} rempli${s(n)}.`,
  sensorPartial: 'Les mesures du capteur restent 30 jours sur cet appareil : les plus anciennes ne sont pas comptées.',
  healthNote: 'Ce qui a été noté, sans aucun jugement. Pas un avis médical. Cette page n’est jamais transformée en image.',

  share: 'Partager cette page',
  shareShort: 'Partager',
  shareFailed: 'L’image n’a pas pu être faite.',
  previous: 'Précédent',
  next: 'Suivant',
  close: 'Fermer',
  pageOf: (n, of) => `Page ${n} sur ${of}`,
  hint: 'Touchez, balayez ou utilisez les flèches.',

  card: 'Un regard tout doux sur ce que vous avez noté.',
  listTitle: 'Vos mois et vos années',
  listHint: 'Ce que vous avez noté, mois par mois.',
  listOpen: 'Revoir',
  years: 'Années',
  months: 'Mois',
  none: 'Rien à revoir pour l’instant : revenez après quelques jours de notes.',
  soon: (year) => `${year} arrivera le 26 décembre.`,
};

export type WrappedWords = typeof en;
export const wrappedEn = en;
export const wrappedFr = fr;
export const twr = isFr ? fr : en;
