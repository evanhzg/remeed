// Words of the Lists tab and of a list: what is left, and what it costs.
import { isFr } from './i18n';

const en = {
  toGet: (n: number): string => `${n} to get`,
  toGetOf: (n: number, total: number): string => `${n} to get of ${total}`,
  leftOf: (n: number, total: number): string => `${n} left of ${total}`,
  allTaken: 'Nothing left to get',
  taken: (n: number): string => `Taken · ${n}`,
  basket: (taken: string, left: string): string => `In the basket ${taken} · ${left} to go`,
  unpriced: (n: number): string => `${n} without a price`,
  price: 'Price (optional)',
  priceBad: 'Price not understood: write it like 1.20.',
  each: (price: string): string => `${price} each`,
};

const fr: typeof en = {
  toGet: (n) => `${n} à prendre`,
  toGetOf: (n, total) => `${n} à prendre sur ${total}`,
  leftOf: (n, total) => `${n} restant${n > 1 ? 's' : ''} sur ${total}`,
  allTaken: 'Plus rien à prendre',
  taken: (n) => `Pris · ${n}`,
  basket: (taken, left) => `Dans le panier ${taken} · reste ${left}`,
  unpriced: (n) => `${n} sans prix`,
  price: 'Prix (facultatif)',
  priceBad: 'Prix non compris : écrivez-le comme 1,20.',
  each: (price) => `${price} l'unité`,
};

export const tlx = isFr ? fr : en;
