// The emergency cards of the people looked after (R081, D-53): one setting of their own,
// settings/people-cards = { personId: { card, at } }, merged card by card. Kept apart from
// settings/people so that an app from before (#136 to #139), which rewrites that record with only
// the fields it knows, can't take a card away. Private like settings/people: storeScope gives the
// circle nothing. The main person's card stays settings/emergency. Pure; storage in peopleCardsStore.ts.

import { cleanEmergency, type Emergency } from './emergency';

export type CardEntry = { card: Emergency; at: number };
export type Cards = Record<string, CardEntry>;

const MAX_CARDS = 100;
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v);
const atOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** A card as kept for that person: a pet's has no blood group. */
export const cardFor = (card: Emergency, pet: boolean): Emergency => {
  if (!pet || !card.blood) return card;
  const { blood: _, ...rest } = card;
  return rest;
};

/** The synced record, or {} when it isn't one. A blank card is kept: clearing it is a change too. */
export function cleanCards(v: unknown): Cards {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Cards = {};
  for (const [id, raw] of Object.entries(v as Record<string, unknown>).slice(0, MAX_CARDS)) {
    if (!isId(id) || !raw || typeof raw !== 'object') continue;
    const card = cleanEmergency((raw as Partial<CardEntry>).card);
    if (card) out[id] = { card, at: atOf((raw as Partial<CardEntry>).at) };
  }
  return out;
}

/** Card by card, the later change wins. */
export function mergeCards(a: Cards, b: Cards): Cards {
  const out: Cards = { ...a };
  for (const [id, e] of Object.entries(b)) if (!Object.hasOwn(out, id) || e.at > out[id].at) out[id] = e;
  return out;
}

export const setCard = (cards: Cards, id: string, card: Emergency, pet: boolean, now: number): Cards => {
  const clean = cleanEmergency(cardFor(card, pet));
  return clean ? { ...cards, [id]: { card: clean, at: Math.max(now, (Object.hasOwn(cards, id) ? cards[id].at : 0) + 1) } } : cards;
};

/** Cards written on settings/people by this PR's first builds (previews only): taken out of there. */
export function cardsOnPeople(people: unknown): Cards {
  const list = (people as { list?: unknown } | null | undefined)?.list;
  if (!Array.isArray(list)) return {};
  const out: Cards = {};
  for (const p of list as { id?: unknown; card?: unknown; at?: unknown; kind?: unknown }[]) {
    const card = p && isId(p.id) ? cleanEmergency(p.card) : null;
    if (card && isId(p.id)) out[p.id] = { card: cardFor(card, p.kind === 'pet'), at: atOf(p.at) };
  }
  return out;
}
