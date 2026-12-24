// Words of the entry page (app/log.tsx): its three parts and their ruler.
import { isFr } from './i18n';

const en = {
  meal: 'Meal',
  clear: (what: string): string => `Clear ${what}`,
  clearShort: 'Clear',
  more: (what: string): string => `${what}: a little more`,
  less: (what: string): string => `${what}: a little less`,
  how: 'Slide the ruler, or tap the number to type it.',
  together: 'The three are saved together.',
  check: (what: string): string => `${what}: check this value.`,
};
const fr: typeof en = {
  meal: 'Repas',
  clear: (what) => `Effacer ${what}`,
  clearShort: 'Effacer',
  more: (what) => `${what} : un peu plus`,
  less: (what) => `${what} : un peu moins`,
  how: "Faites glisser la règle, ou touchez le nombre pour l'écrire.",
  together: "Les trois s'enregistrent ensemble.",
  check: (what) => `${what} : vérifiez cette valeur.`,
};
export const tlog = isFr ? fr : en;
