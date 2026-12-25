// Words of Today's bubbles and layouts (components/TodayBubbles.tsx, lib/todayLayout.ts).
import { isFr } from './i18n';
import type { BlockSize, Preset, TodayBlock } from './todayLayout';

const en = {
  pins: 'Going on now',
  sick: (time: string, tomorrow: boolean): string => `Sick · ${tomorrow ? 'tomorrow ' : ''}${time}`,
  trip: (name: string, days: number, missing: number): string => [name || 'Trip', days > 0 ? `in ${days} d` : 'now', missing ? `${missing} to get` : ''].filter(Boolean).join(' · '),
  evening: 'Close the day',
  eveningNone: 'Nothing to close for now.',
  asked: (names: string): string => `Asked: ${names}`,
  fine: (names: string): string => `${names}: all good`,
  graph: 'What the glucose card shows',
  short: { pharmacy: 'Pharmacy' } as Partial<Record<TodayBlock, string>>,
  layout: 'Layout',
  presets: { cards: 'Cards', mix: 'Mixed', mosaic: 'Mosaic', lines: 'Lines' } as Record<Preset, string>,
  about: {
    cards: 'Everything open, one block under the other.',
    mix: 'Glucose with its graph, check-in and reminders open, the rest as tiles.',
    mosaic: 'Everything as tiles: a tap opens the page.',
    lines: 'One line each: a tap opens the block right there.',
  } as Record<Preset, string>,
  own: 'Your own mix. Choose a layout to start again from it.',
  sizes: { card: 'Card', tile: 'Tile', line: 'Line' } as Record<BlockSize, string>,
  as: (block: string, size: BlockSize): string => `${block} as a ${size}`,
  open: (block: string): string => `Open: ${block}`,
  locked: 'With remeed design, see more without scrolling: tiles, lines that open, in any order.',
};

const fr: typeof en = {
  pins: 'En ce moment',
  sick: (time, tomorrow) => `Malade · ${tomorrow ? 'demain ' : ''}${time}`,
  trip: (name, days, missing) => [name || 'Voyage', days > 0 ? `J-${days}` : 'en cours', missing ? `${missing} à prévoir` : ''].filter(Boolean).join(' · '),
  evening: 'Finir la journée',
  eveningNone: "Rien à clôturer pour l’instant.",
  asked: (names) => `Demandé : ${names}`,
  fine: (names) => `${names} : tout va bien`,
  graph: 'Ce que montre la glycémie',
  short: { pharmacy: 'Pharmacie' },
  layout: 'Disposition',
  presets: { cards: 'Cartes', mix: 'Mixte', mosaic: 'Mosaïque', lines: 'Lignes' },
  about: {
    cards: "Tout est ouvert, un bloc sous l’autre.",
    mix: 'La glycémie et sa courbe, le point du jour et les rappels ouverts, le reste en tuiles.',
    mosaic: 'Tout en tuiles : un toucher ouvre la page.',
    lines: "Une ligne par bloc : un toucher l’ouvre sur place.",
  },
  own: 'Votre propre mélange. Choisissez une disposition pour repartir de là.',
  sizes: { card: 'Carte', tile: 'Tuile', line: 'Ligne' },
  as: (block, size) => `${block} en ${{ card: 'carte', tile: 'tuile', line: 'ligne' }[size]}`,
  open: (block) => `Ouvrir : ${block}`,
  locked: "Avec remeed design, voyez plus de choses sans défiler : des tuiles, des lignes qui s’ouvrent, dans l’ordre que vous voulez.",
};

export const tto = isFr ? fr : en;
