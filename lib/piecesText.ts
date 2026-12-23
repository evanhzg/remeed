// Words of the pieces meeds open with remeed design (lib/pieces.ts).
import { isFr } from './i18n';
import type { PieceId, PieceKind } from './pieces';

const en = {
  title: 'To open',
  hint: 'What you open is yours to keep. Tap a piece to see it on the whole app before opening it.',
  kinds: { motif: 'Motifs', halo: 'Halos', mark: 'Shape of your meeds' } as Record<PieceKind, string>,
  usual: 'Usual',
  names: {
    constellation: 'Constellation', ecailles: 'Scales', confettis: 'Confetti', carnet: 'Notebook',
    aurore: 'Aurora', crepuscule: 'Dusk', large: 'Open sea',
    trefle: 'Clover', coeur: 'Heart', soleil: 'Sun', eclat: 'Sparkle',
  } as Record<PieceId, string>,
  yours: 'Yours',
  costs: (n: number): string => `${n} meeds`,
  trying: (name: string): string => `Just trying ${name}: nothing is kept when you leave this page.`,
  open: (name: string, cost: number): string => `Open ${name} for ${cost} meeds`,
  missing: (n: number): string => (n === 1 ? '1 more meed to go.' : `${n} more meeds to go.`),
  opened: (n: number, all: number): string => `${n} of ${all} opened`,
  allLooks: 'All the looks are already yours with remeed design: colours, seasons, titles and corners.',
  without: 'Meeds come with remeed design. They are kept on your account and open motifs, halos and shapes.',
  link: 'Rewards, with remeed design',
  kept: (n: number): string => `Your ${n === 1 ? 'meed is' : `${n} meeds are`} kept, and will be there with remeed design.`,
  offline: "That didn't go through, and nothing was spent. Check your connection and try again.",
  waiting: (n: number): string => (n === 1 ? 'The piece you opened is kept. It comes back with remeed design.' : `The ${n} pieces you opened are kept. They come back with remeed design.`),
  worn: (name: string): string => `Motif in use: ${name}. Pick a background to put it away.`,
};

const fr: typeof en = {
  title: 'À ouvrir',
  hint: "Ce que vous ouvrez est à vous, pour de bon. Touchez une pièce pour la voir sur toute l'app avant de l'ouvrir.",
  kinds: { motif: 'Motifs', halo: 'Halos', mark: 'Forme de vos meeds' },
  usual: 'Habituel',
  names: {
    constellation: 'Constellation', ecailles: 'Écailles', confettis: 'Confettis', carnet: 'Carnet',
    aurore: 'Aurore', crepuscule: 'Crépuscule', large: 'Grand large',
    trefle: 'Trèfle', coeur: 'Cœur', soleil: 'Soleil', eclat: 'Éclat',
  },
  yours: 'À vous',
  costs: (n) => `${n} meeds`,
  trying: (name) => `${name}, pour essayer : rien n'est gardé quand vous quittez cette page.`,
  open: (name, cost) => `Ouvrir ${name} pour ${cost} meeds`,
  missing: (n) => (n === 1 ? 'Encore 1 meed.' : `Encore ${n} meeds.`),
  opened: (n, all) => `${n} sur ${all} ouvertes`,
  allLooks: 'Avec remeed design, toutes les allures sont déjà à vous : couleurs, saisons, titres et angles.',
  without: 'Les meeds font partie de remeed design. Elles sont gardées sur votre compte et ouvrent des motifs, des halos et des formes.',
  link: 'Des récompenses, avec remeed design',
  kept: (n) => (n === 1 ? 'Votre meed est gardée. Vous la retrouverez avec remeed design.' : `Vos ${n} meeds sont gardées. Vous les retrouverez avec remeed design.`),
  offline: "Ça n'est pas passé, et rien n'a été dépensé. Vérifiez votre connexion et réessayez.",
  waiting: (n) => (n === 1 ? 'La pièce que vous avez ouverte est gardée. Elle revient avec remeed design.' : `Les ${n} pièces que vous avez ouvertes sont gardées. Elles reviennent avec remeed design.`),
  worn: (name) => `Motif en place : ${name}. Choisissez un fond pour le ranger.`,
};

export const tpi = isFr ? fr : en;
