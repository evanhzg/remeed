// The medical safety wording, French and English together so a clinician reviews one file.

import { isFr } from './i18n';

const list = (tels: string[], or: string) => tels.join(` ${or} `);

const en = {
  recentLow: (value: string, at: string) => `Low glucose at ${at} (${value}): no suggestion for 1 hour. Treat the low first and check again.`,
  limits: (max: string) => `Limits: never above your maximum bolus (${max} U), and nothing for 1 hour after a low.`,
  capped: (total: string, max: string) => `The calculation gives ${total} U, more than your maximum bolus: limited to ${max} U. Check the numbers.`,
  useMax: (u: string) => `Tap again: ${u} U, your maximum`,
  bigDose: (u: string) => `${u} U of rapid insulin?`,
  overMax: (max: string) => `That is more than your maximum bolus (${max} U). Check the number before saving.`,
  overUsual: (max: string) => `That is more than ${max} U. Check the number before saving.`,
  saveDose: (u: string) => `Yes, save ${u} U`,
  changeDose: 'Change the dose',
  doseBeforeLow: 'This dose comes from the suggestion, made before a low reading. Treat the low first.',
  veryLowTitle: 'Very low glucose',
  veryLow: (tels: string[]) => `Cannot swallow, confused or passed out? Nothing by mouth. Someone near should give glucagon if there is some, and call ${list(tels, 'or')}.`,
  veryHighTitle: 'Very high glucose',
  veryHigh: (tels: string[]) =>
    `Drink water or an unsweetened drink, check ketones if you can, and call your doctor if it stays high. Vomiting, fruity breath, trouble breathing or drowsiness: call ${list(tels, 'or')}.`,
  call: (tel: string) => `Call ${tel}`,
  sickDay: 'Sick-day check',
  source: 'Source: Assurance Maladie (ameli.fr)',
  notEnough: 'Not enough data',
  gmiNeeds: 'GMI and variability need a sensor: 14 days, worn 70% of the time.',
  inRangeOf: (n: number, of: number) => `${n} of ${of} ${of === 1 ? 'reading' : 'readings'} in range`,
  sharesFrom: (min: number) => `Percentages from ${min} readings.`,
  basis: (readings: number, days: number) => `Share of ${readings} ${readings === 1 ? 'reading' : 'readings'} over ${days} ${days === 1 ? 'day' : 'days'}`,
  lines: {
    suicide: 'Suicide prevention. Free, day and night, confidential.',
    danger: 'Immediate danger.',
    crisisUs: 'Suicide and crisis line, US and Canada. Free, day and night.',
    samaritans: 'Samaritans, UK and Ireland. Free, day and night.',
    samu: 'Immediate danger. 112 works too, anywhere in Europe.',
    europe: 'Emergency number, from any phone in France and Europe.',
  },
};

const fr: typeof en = {
  recentLow: (value, at) => `Glycémie basse à ${at} (${value}) : pas de suggestion pendant 1 heure. Traitez d’abord l’hypo et recontrôlez.`,
  limits: (max) => `Limites : jamais plus que votre bolus maximum (${max} U), et rien pendant 1 heure après une hypo.`,
  capped: (total, max) => `Le calcul donne ${total} U, plus que votre bolus maximum : limité à ${max} U. Vérifiez les valeurs.`,
  useMax: (u) => `Toucher encore : ${u} U, votre maximum`,
  bigDose: (u) => `${u} U d’insuline rapide ?`,
  overMax: (max) => `C’est plus que votre bolus maximum (${max} U). Vérifiez le nombre avant d’enregistrer.`,
  overUsual: (max) => `C’est plus de ${max} U. Vérifiez le nombre avant d’enregistrer.`,
  saveDose: (u) => `Oui, enregistrer ${u} U`,
  changeDose: 'Changer la dose',
  doseBeforeLow: 'Cette dose vient de la suggestion, calculée avant une glycémie basse. Traitez d’abord l’hypo.',
  veryLowTitle: 'Hypoglycémie sévère',
  veryLow: (tels) => `Impossible d’avaler, confusion ou perte de connaissance ? Rien par la bouche. Un proche injecte le glucagon s’il y en a, et appelle le ${list(tels, 'ou le')}.`,
  veryHighTitle: 'Glycémie très haute',
  veryHigh: (tels) =>
    `Buvez de l’eau ou une boisson non sucrée, contrôlez les cétones si vous le pouvez, et appelez votre médecin si elle reste haute. Vomissements, haleine fruitée, gêne pour respirer ou somnolence : appelez le ${list(tels, 'ou le')}.`,
  call: (tel) => `Appeler le ${tel}`,
  sickDay: 'Surveillance jour de maladie',
  source: 'Source : Assurance Maladie (ameli.fr)',
  notEnough: 'Données insuffisantes',
  gmiNeeds: 'Le GMI et la variabilité demandent un capteur : 14 jours, porté 70 % du temps.',
  inRangeOf: (n, of) => `${n} ${n > 1 ? 'mesures' : 'mesure'} sur ${of} dans la cible`,
  sharesFrom: (min) => `Pourcentages à partir de ${min} mesures.`,
  basis: (readings, days) => (readings === 1 ? '1 mesure sur 1 jour' : `Part des ${readings} mesures sur ${days} ${days > 1 ? 'jours' : 'jour'}`),
  lines: {
    suicide: 'Prévention du suicide. Gratuit, jour et nuit, confidentiel.',
    danger: 'En cas de danger immédiat.',
    crisisUs: 'Ligne de crise et de prévention du suicide, États-Unis et Canada. Gratuit, jour et nuit.',
    samaritans: 'Samaritans, Royaume-Uni et Irlande. En anglais, gratuit, jour et nuit.',
    samu: 'En cas de danger immédiat. Le 112 marche aussi, partout en Europe.',
    europe: 'Numéro d’urgence, depuis tout téléphone en France et en Europe.',
  },
};

export const tsafety = isFr ? fr : en;
export const EMERGENCY_SOURCE_URL = 'https://www.ameli.fr/assure/sante/themes/diabete/diabete-symptomes-evolution/acido-cetose-hypoglycemie-hyperglycemie';
