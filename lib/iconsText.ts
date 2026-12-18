// Words for icons, brands and types.
import type { IconSet } from './icons';
import { isFr } from './i18n';

const fr = {
  icon: 'Icône',
  change: "Changer l'icône",
  title: 'Choisir une icône',
  search: 'Chercher une icône',
  auto: 'Automatique',
  autoHint: "Celle que son nom donne, s'il y en a une.",
  dot: 'Pastille',
  dotHint: 'Sa pastille de couleur, sans icône.',
  none: 'Aucune icône ne correspond.',
  pick: (label: string) => `Icône ${label}`,
  brand: 'Marque',
  variant: 'Type',
  variantHint: 'paquet de 40 g, bouteille de 1 L…',
  sets: {
    food: 'Alimentation',
    drinks: 'Boissons',
    tobacco: 'Tabac',
    health: 'Santé',
    care: 'Hygiène et beauté',
    home: 'Maison',
    shop: 'Achats et objets',
    sport: 'Sport et loisirs',
    travel: 'Sorties et voyages',
    work: 'Travail et papiers',
    nature: 'Nature et animaux',
    people: 'Gens et humeur',
    symbols: 'Symboles',
  } satisfies Record<IconSet, string>,
};

const en: typeof fr = {
  icon: 'Icon',
  change: 'Change the icon',
  title: 'Choose an icon',
  search: 'Search icons',
  auto: 'Automatic',
  autoHint: 'The one its name gives, if any.',
  dot: 'Dot',
  dotHint: 'Its colour dot, no icon.',
  none: 'No icon matches.',
  pick: (label) => `${label} icon`,
  brand: 'Brand',
  variant: 'Type',
  variantHint: '40 g pouch, 1 L bottle…',
  sets: {
    food: 'Food',
    drinks: 'Drinks',
    tobacco: 'Tobacco',
    health: 'Health',
    care: 'Toiletries and beauty',
    home: 'Home',
    shop: 'Shopping and things',
    sport: 'Sport and leisure',
    travel: 'Going out and travel',
    work: 'Work and papers',
    nature: 'Nature and animals',
    people: 'People and mood',
    symbols: 'Symbols',
  },
};

export const tic = isFr ? fr : en;
