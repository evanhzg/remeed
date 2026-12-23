// Words of the seasons, the custom accent and the range tint (lib/look.ts).
import { isFr } from './i18n';
import type { Season, SeasonChoice } from './look';

const en = {
  seasons: 'Seasons',
  seasonNames: { auto: 'Through the seasons', printemps: 'Spring', ete: 'Summer', automne: 'Autumn', hiver: 'Winter' } as Record<SeasonChoice, string>,
  seasonHint: 'A season has its own colours and background. Tap it again to go back to your colours.',
  seasonNow: (s: Season): string => `Follows the calendar (northern hemisphere). Right now: ${{ printemps: 'spring', ete: 'summer', automne: 'autumn', hiver: 'winter' }[s]}.`,
  accent: 'My accent colour',
  ownAccent: 'The colours’ own accent',
  hueNames: { 115: 'Olive', 210: 'Teal', 235: 'Azure', 260: 'Blue', 285: 'Violet', 310: 'Purple', 335: 'Fuchsia', 355: 'Raspberry' } as Record<number, string>,
  accentHint: 'Red, orange and green are kept for alerts and glucose.',
  tint: 'A tint that follows my range',
  tintHint: 'Today’s glow takes the colour of a reading under 15 minutes old. Decoration only: rely on the figures, arrows and alerts.',
};

const fr: typeof en = {
  seasons: 'Saisons',
  seasonNames: { auto: 'Au fil des saisons', printemps: 'Printemps', ete: 'Été', automne: 'Automne', hiver: 'Hiver' },
  seasonHint: 'Une saison a ses couleurs et son fond. Touchez-la à nouveau pour revenir à vos couleurs.',
  seasonNow: (s) => `Suit le calendrier (hémisphère nord). En ce moment : ${{ printemps: 'le printemps', ete: "l'été", automne: "l'automne", hiver: "l'hiver" }[s]}.`,
  accent: 'Ma couleur d’accent',
  ownAccent: 'L’accent des couleurs choisies',
  hueNames: { 115: 'Olive', 210: 'Turquoise', 235: 'Azur', 260: 'Bleu', 285: 'Violet', 310: 'Pourpre', 335: 'Fuchsia', 355: 'Framboise' },
  accentHint: 'Le rouge, l’orange et le vert sont réservés aux alertes et à la glycémie.',
  tint: 'Une teinte selon ma glycémie',
  tintHint: 'La lueur d’Aujourd’hui prend la couleur d’une mesure de moins de 15 minutes. Un simple décor : fiez-vous aux chiffres, aux flèches et aux alertes.',
};

export const tlooks = isFr ? fr : en;
