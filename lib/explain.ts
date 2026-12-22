// What a number means, what is usually aimed for, and where that comes from. Shown when a
// figure is tapped (components/Explain.tsx). Targets are general ones: the person's own
// are set with their doctor, and every text says so where it matters.
import { isFr } from './i18n';

export type ExplainId = 'avg' | 'gmi' | 'cv' | 'coverage' | 'count' | 'lows' | 'tir' | 'hypos' | 'phq9' | 'gad7';
export type Source = { label: string; url: string };
export type Explained = { title: string; what: string; target?: string; source?: Source };

const CONSENSUS: Source = {
  label: 'Battelino T. et al. Clinical Targets for Continuous Glucose Monitoring Data Interpretation: Recommendations From the International Consensus on Time in Range. Diabetes Care 2019;42(8):1593–1603',
  url: 'https://doi.org/10.2337/dci19-0028',
};
const GMI: Source = {
  label: 'Bergenstal R.M. et al. Glucose Management Indicator (GMI): A New Term for Estimating A1C From Continuous Glucose Monitoring. Diabetes Care 2018;41(11):2275–2280',
  url: 'https://doi.org/10.2337/dc18-1581',
};

const PHQ9: Source = { label: 'Kroenke K., Spitzer R.L., Williams J.B.W. The PHQ-9: validity of a brief depression severity measure. J Gen Intern Med 2001;16(9):606–613', url: 'https://doi.org/10.1046/j.1525-1497.2001.016009606.x' };
const GAD7: Source = { label: 'Spitzer R.L., Kroenke K., Williams J.B.W., Löwe B. A brief measure for assessing generalized anxiety disorder: the GAD-7. Arch Intern Med 2006;166(10):1092–1097', url: 'https://doi.org/10.1001/archinte.166.10.1092' };

const en: Record<ExplainId, Explained> = {
  phq9: {
    title: 'PHQ-9 score',
    what: 'Nine questions on the last two weeks, each from 0 (not at all) to 3 (nearly every day), added up: 0 to 27. The bands are those of the questionnaire: 5, 10, 15 and 20 mark mild, moderate, moderately severe and severe. It measures how heavy things have been, it does not make a diagnosis.',
    target: 'From 10, it is worth talking about it with a doctor.',
    source: PHQ9,
  },
  gad7: {
    title: 'GAD-7 score',
    what: 'Seven questions on the last two weeks, each from 0 to 3, added up: 0 to 21. The bands are those of the questionnaire: 5, 10 and 15 mark mild, moderate and severe anxiety. It measures how heavy things have been, it does not make a diagnosis.',
    target: 'From 10, it is worth talking about it with a doctor.',
    source: GAD7,
  },
  avg: { title: 'Average glucose', what: 'The mean of all the readings over the period. On its own it hides lows and highs: two very different weeks can have the same average.' },
  gmi: {
    title: 'GMI (estimated HbA1c)',
    what: 'The HbA1c that the average glucose would usually match, worked out from the sensor: GMI (%) = 3.31 + 0.02392 × average glucose (mg/dL). A lab HbA1c can differ from it by several tenths, for reasons that have nothing to do with you.',
    source: GMI,
  },
  cv: {
    title: 'Variability (CV)',
    what: 'How much the readings move around their average: the standard deviation divided by the average. The lower it is, the steadier the glucose.',
    target: 'Usual goal: 36 % or less.',
    source: CONSENSUS,
  },
  coverage: {
    title: 'Sensor data',
    what: 'The share of the period the sensor was sending readings. Gaps (a sensor change, a lost signal) are left out of every figure.',
    target: 'For reliable figures: 14 days with the sensor on 70 % of the time or more.',
    source: CONSENSUS,
  },
  count: { title: 'Readings', what: 'How many readings the figures are made from. Without a sensor they depend on when they were taken: a reading after a meal is higher than one on waking.' },
  lows: {
    title: 'Lows of 15 min or more',
    what: 'Times the sensor stayed under 54 mg/dL (3.0 mmol/L) for 15 minutes in a row or more. A single low reading is not counted.',
    source: CONSENSUS,
  },
  tir: {
    title: 'Time in ranges',
    what: 'The share of readings in each range: very low (under 54 mg/dL, 3.0 mmol/L), low (54–69), in range (70–180, 3.9–10.0 mmol/L), high (181–250) and very high (over 250, 13.9 mmol/L). The ranges are the same for everyone, so reports can be compared.',
    target: 'Usual goals for most adults with type 1 or 2 diabetes: over 70 % in range, under 4 % below 70 (of which under 1 % below 54), under 25 % above 180 (of which under 5 % above 250). Older or frail people often aim for more room. Yours are the ones set with your doctor.',
    source: CONSENSUS,
  },
  hypos: { title: 'Lows', what: 'Readings under your own low limit (set in the diabetes settings), counted one by one: a long low with many readings counts many times.' },
};

const fr: Record<ExplainId, Explained> = {
  phq9: {
    title: 'Score PHQ-9',
    what: "Neuf questions sur les deux dernières semaines, chacune de 0 (jamais) à 3 (presque tous les jours), additionnées : de 0 à 27. Les paliers sont ceux du questionnaire : 5, 10, 15 et 20 marquent un niveau léger, modéré, modérément sévère et sévère. Il mesure à quel point c'est lourd, il ne pose pas de diagnostic.",
    target: "À partir de 10, ça vaut la peine d'en parler à un médecin.",
    source: PHQ9,
  },
  gad7: {
    title: 'Score GAD-7',
    what: "Sept questions sur les deux dernières semaines, chacune de 0 à 3, additionnées : de 0 à 21. Les paliers sont ceux du questionnaire : 5, 10 et 15 marquent une anxiété légère, modérée et sévère. Il mesure à quel point c'est lourd, il ne pose pas de diagnostic.",
    target: "À partir de 10, ça vaut la peine d'en parler à un médecin.",
    source: GAD7,
  },
  avg: { title: 'Glycémie moyenne', what: "La moyenne de toutes les mesures de la période. Seule, elle cache les hypos et les hypers : deux semaines très différentes peuvent avoir la même moyenne." },
  gmi: {
    title: 'GMI (HbA1c estimée)',
    what: "L'HbA1c à laquelle correspond d'habitude la glycémie moyenne, calculée à partir du capteur : GMI (%) = 3,31 + 0,02392 × glycémie moyenne (mg/dL). Une HbA1c de laboratoire peut s'en écarter de plusieurs dixièmes, pour des raisons qui ne dépendent pas de vous.",
    source: GMI,
  },
  cv: {
    title: 'Variabilité (CV)',
    what: "À quel point les mesures s'écartent de leur moyenne : l'écart-type divisé par la moyenne. Plus il est bas, plus la glycémie est stable.",
    target: 'Repère habituel : 36 % ou moins.',
    source: CONSENSUS,
  },
  coverage: {
    title: 'Données du capteur',
    what: "La part de la période pendant laquelle le capteur envoyait des mesures. Les trous (changement de capteur, signal perdu) sont exclus de tous les chiffres.",
    target: 'Pour des chiffres fiables : 14 jours avec le capteur actif au moins 70 % du temps.',
    source: CONSENSUS,
  },
  count: { title: 'Mesures', what: "Le nombre de mesures d'où viennent les chiffres. Sans capteur, ils dépendent des moments choisis : une mesure après un repas est plus haute qu'au réveil." },
  lows: {
    title: 'Hypoglycémies de 15 min ou plus',
    what: "Les fois où le capteur est resté sous 54 mg/dL (3,0 mmol/L) au moins 15 minutes d'affilée. Une seule mesure basse ne compte pas.",
    source: CONSENSUS,
  },
  tir: {
    title: 'Temps dans les plages',
    what: 'La part des mesures dans chaque plage : très bas (moins de 54 mg/dL, 3,0 mmol/L), bas (54–69), dans la cible (70–180, 3,9–10,0 mmol/L), haut (181–250) et très haut (plus de 250, 13,9 mmol/L). Les plages sont les mêmes pour tous, pour que les bilans se comparent.',
    target: "Repères habituels pour la plupart des adultes avec un diabète de type 1 ou 2 : plus de 70 % dans la cible, moins de 4 % sous 70 (dont moins de 1 % sous 54), moins de 25 % au-dessus de 180 (dont moins de 5 % au-dessus de 250). Les personnes âgées ou fragiles visent souvent plus de marge. Les vôtres sont ceux fixés avec votre médecin.",
    source: CONSENSUS,
  },
  hypos: { title: 'Hypos', what: "Les mesures sous votre propre limite basse (réglée dans les réglages du diabète), comptées une à une : une longue hypo avec beaucoup de mesures compte plusieurs fois." },
};

export const explained = (id: ExplainId): Explained => (isFr ? fr : en)[id];
export const texplain = isFr
  ? { open: (what: string) => `Ce que veut dire : ${what}`, target: 'Repère', source: 'Source', more: 'Lire la source' }
  : { open: (what: string) => `What this means: ${what}`, target: 'Goal', source: 'Source', more: 'Read the source' };
