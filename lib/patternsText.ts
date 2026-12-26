// Words of the patterns page (lib/patterns.ts).
import { isFr, num } from './i18n';
import type { Level, Metric, Pattern } from './patterns';

const one = (v: number) => num(Math.round(v * 10) / 10);
const n = (d: number, en: boolean) => (en ? `${d} day${d > 1 ? 's' : ''}` : `${d} jour${d > 1 ? 's' : ''}`);

/** The measure compared, as shown: "58 % in range", "3.4/5". */
const value = (m: Metric, v: number, en: boolean) =>
  m === 'tir' ? (en ? `${Math.round(v)} % in range` : `${Math.round(v)} % dans la cible`)
  : m === 'headache' ? (en ? `a headache on ${Math.round(v)} % of days` : `un mal de tête ${Math.round(v)} % des jours`)
  : m === 'mood' ? (en ? `mood ${one(v)}/5` : `humeur ${one(v)}/5`)
  : m === 'energy' ? (en ? `energy ${one(v)}/10` : `énergie ${one(v)}/10`)
  : m === 'pain' ? (en ? `pain ${one(v)}/10` : `douleur ${one(v)}/10`)
  : one(v);

/** The two groups of days: "after a night under 6.5 h", "the other days". */
const groups = (p: Pattern, en: boolean): [string, string] => {
  const t = one(p.threshold);
  if (p.x === 'sleep') return en ? [`After a night under ${t} h`, 'After the other nights'] : [`Après une nuit de moins de ${t} h`, 'Après les autres nuits'];
  if (p.x === 'tir') return en ? [`Days under ${t} % in range`, `Days at ${t} % or more`] : [`Les jours sous ${t} % dans la cible`, `Les jours à ${t} % ou plus`];
  if (p.x === 'meals') return en ? [`Days with fewer than ${t} meals logged`, 'The other days'] : [`Les jours avec moins de ${t} repas notés`, 'Les autres jours'];
  return en ? [`Under ${t}`, 'The others'] : [`Sous ${t}`, 'Les autres'];
};

const en = {
  title: 'Links in your data',
  open: 'Links in your data',
  intro: 'What happens together in what you log, day by day, over the last 90 days. A link seen is not a cause: only what you entered is used.',
  none: 'Not enough days yet',
  noneHint: 'A link shows once two measures are noted together on 14 days or more, with at least 5 days on each side. Keep your check-ins going: sleep, mood, headache, and glucose if you follow it.',
  names: { 'sleep-tir': 'Sleep and time in range', 'tir-mood': 'Time in range and mood', 'sleep-headache': 'Sleep and headaches', 'meals-headache': 'Meals and headaches', 'sleep-mood': 'Sleep and mood', 'sleep-energy': 'Sleep and energy', 'sleep-pain': 'Sleep and pain' } as Record<string, string>,
  levels: { clear: 'Clear link', likely: 'Likely link', weak: 'Faint link', none: 'No visible link' } as Record<Level, string>,
  line: (label: string, days: number, v: string): string => `${label} (${n(days, true)}): ${v}.`,
  basis: (days: number): string => `${n(days, true)} with both`,
  how: 'How sure: the gap between the two groups, compared with how much your days vary anyway, and the number of days on each side. "Clear" needs a large gap and 8 days or more on each side.',
  care: 'Seen in your data, not a cause, and not advice. If it speaks to you, it is worth bringing up with your doctor.',
  value,
  groups,
};

const fr: typeof en = {
  title: 'Liens dans vos données',
  open: 'Liens dans vos données',
  intro: "Ce qui va ensemble dans ce que vous notez, jour par jour, sur les 90 derniers jours. Un lien observé n’est pas une cause : seul ce que vous avez saisi est utilisé.",
  none: 'Pas encore assez de jours',
  noneHint: "Un lien s’affiche dès que deux mesures sont notées ensemble sur 14 jours ou plus, avec au moins 5 jours de chaque côté. Continuez vos points du jour : sommeil, humeur, mal de tête, et glycémie si vous la suivez.",
  names: { 'sleep-tir': 'Sommeil et temps dans la cible', 'tir-mood': 'Temps dans la cible et humeur', 'sleep-headache': 'Sommeil et maux de tête', 'meals-headache': 'Repas et maux de tête', 'sleep-mood': 'Sommeil et humeur', 'sleep-energy': 'Sommeil et énergie', 'sleep-pain': 'Sommeil et douleur' },
  levels: { clear: 'Lien net', likely: 'Lien probable', weak: 'Lien léger', none: 'Pas de lien visible' },
  line: (label, days, v) => `${label} (${n(days, false)}) : ${v}.`,
  basis: (days) => `${n(days, false)} avec les deux`,
  how: "Le degré de certitude : l’écart entre les deux groupes, comparé à ce que vos jours varient de toute façon, et le nombre de jours de chaque côté. « Net » demande un grand écart et au moins 8 jours de chaque côté.",
  care: "Observé dans vos données : ce n’est ni une cause ni un conseil. Si ça vous parle, ça vaut la peine d’en parler à votre médecin.",
  value,
  groups,
};

const pick = isFr ? fr : en;
export const tpat = { ...pick, value: (m: Metric, v: number) => value(m, v, !isFr), groups: (p: Pattern) => groups(p, !isFr) };
