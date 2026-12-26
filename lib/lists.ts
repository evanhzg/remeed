// Shared lists (groceries first): types and pure logic, unit-tested.
// Every entry is its own synced record, so two people editing different
// entries never overwrite each other.

import type { Chapter } from './goals';
import { productOf, sectionFor, shelfAisle } from './groceries';
import type { Exercise, Session } from './workout';

export type ListKind = 'groceries' | 'pharmacy' | 'todo' | 'custom' | 'workout';

/** A list's own category (a store, a room…), with its sub-categories (its aisles). */
export type Cat = { name: string; subs?: string[] };

export type List = {
  id: string;
  name: string;
  kind: ListKind;
  icon?: string;
  /** Categories the person made, in their order. */
  cats?: Cat[];
  /** Workouts: the blocks (warm-up, strength…), and the week days it is planned for (0 = Sunday). */
  chapters?: Chapter[];
  days?: number[];
  /** Task and custom lists: starts over every day or week (lib/chores.ts). */
  repeat?: Repeat;
  /** Chores take turns between these people. */
  rota?: Rota;
  createdAt: number;
  updatedAt: number;
  order?: number;
  /** Whom it is for (lib/people.ts): the person's id, with a copy of their name and colour. None: the main person. */
  for?: { id: string; name: string; color: string };
};

/** A list that starts over: every day, or every week on `day` (0 = Sunday). */
export type Repeat = { every: 'day' } | { every: 'week'; day: number };
/** People taking turns, in order, from the period `from` on (lib/chores.ts). A person is an account id, or "~" and a typed first name. */
export type Rota = { people: string[]; from: number };

export const SWAP_KINDS = ['brand', 'qty', 'type'] as const;
export type SwapKind = (typeof SWAP_KINDS)[number];
export type Swap = { kind: SwapKind; text: string };

export type ListItem = {
  id: string;
  listId: string;
  text: string;
  qty?: number;
  unit?: string;
  /** Euro cents: of one, or of the whole line when it has a unit ("500 g"). */
  price?: number;
  note?: string;
  /** Its own drawn icon (lib/icons); none = the one its name gives. */
  icon?: string;
  /** Which one exactly: "Fleur du Pays", "paquet de 40 g". */
  brand?: string;
  variant?: string;
  done: boolean;
  doneAt?: number;
  /** Who ticked it (an account id, 'me' signed out); cleared when it is put back. Set by the app, like a goal step's. */
  doneBy?: string;
  /** Already owned at home: no need to buy it. */
  home?: boolean;
  /** Taken, but not quite what was written. Only meaningful while ticked. */
  swap?: Swap;
  /** User id of who added it (set once lists are shared). */
  addedBy?: string;
  /** Who does it: an account id, or a first name typed for someone without the app. */
  assignee?: string;
  assigneeName?: string;
  /** Link to a stock item. */
  itemId?: string;
  /** The list category and sub-category it is in (names; none = not sorted). */
  cat?: string;
  sub?: string;
  /** When its quantity went into the stock, so it is offered only once. */
  restockedAt?: number;
  /** Workouts: the block it is in, and what it asks for. */
  chapter?: string;
  ex?: Exercise;
  /** Workouts: not an exercise but a finished session. */
  session?: Session;
  createdAt: number;
  updatedAt: number;
  order?: number;
};

export type Parsed = { text: string; qty?: number; unit?: string; price?: number };

/* ---------- Entry field ---------- */

const UNITS: Record<string, string> = {
  g: 'g', gr: 'g', kg: 'kg', mg: 'mg', ml: 'ml', cl: 'cl', l: 'L',
};
const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(kg|mg|gr|g|ml|cl|l)`;
const toNum = (s: string) => Number(s.replace(',', '.'));
/** What things are sold in. */
const PACKS = 'bo[iî]tes?|paquets?|bouteilles?|packs?|sachets?|pots?|briques?|barquettes?|tubes?|rouleaux?|box(?:es)?|packets?|bottles?|cans?|bags?|jars?';

/** "2 lait", "lait x2", "500 g farine", "farine 500g" → quantity, unit and text. */
/** "lait" → "Lait": the first letter only, the rest as typed. "iPhone" and "2 lait" are left as they are. */
export function capitalizeFirst(text: string): string {
  const m = /^(\s*)(\p{Ll})(\p{Lu})?/u.exec(text);
  if (!m || m[3]) return text;
  return m[1] + m[2].toLocaleUpperCase() + text.slice(m[1].length + 1);
}

/** A task or an exercise keeps its words: "3 rue Pasteur" and "Rendre 20 €" are not a quantity and a price. */
export const isShopList = (kind: ListKind | undefined) => kind !== 'todo' && kind !== 'workout';

/** What was typed, read the way this list reads it. */
export const readEntry = (kind: ListKind | undefined, input: string): Parsed => (isShopList(kind) ? parseEntry(input, kind === 'groceries') : { text: input.trim().replace(/\s+/g, ' ') });

/** A number, an amount or a price, as typed after the words: "12", "250 g", "x2", "2 boîtes", "2 €", "€2", "6 tranches". */
const AMOUNT = new RegExp(String.raw`(?:€ ?\d+(?:[.,]\d{1,2})?|(?:[x×] ?)?\d+(?:[.,]\d+)?(?: ?(?:€(?: ?\d{2})?|euros?|%|${UNIT}|[x×](?: ?\d+(?:[.,]\d+)? ?${UNIT})?|${PACKS}|tranches?|pi[eè]ces?|slices?|pieces?))?)`).source;
/** A part that is only one: it belongs to the words before it ("pain, 2 €"). */
const AMOUNT_ONLY = new RegExp(`^${AMOUNT}$`, 'i');
/** A price at the end of a line. */
const PRICE_END = new RegExp(String.raw`(?:€ ?\d+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})? ?(?:€(?: ?\d{2})?|euros?))`).source;
/**
 * The comma before an amount that ends a grocery line, or that a price follows: it separates, and is
 * not part of the name. With a space after it, it is no decimal even after a digit ("farine T55, 1 kg").
 */
const COMMA_AMOUNT = new RegExp(`(?: ?, +| ?(?<!\\d),)(?=${AMOUNT}(?:(?:,? )${PRICE_END})?$)`, 'gi');

/**
 * "tomates, oignons, ail" on a groceries list: one row each. A comma between two digits is a
 * decimal one ("lait 1,5 L"), and a pharmacy line or a task keeps its commas ("Doliprane 1000 mg,
 * comprimé"): there only ";" and new lines part them. A line with a bare amount stays whole.
 */
export function splitList(kind: ListKind | undefined, input: string): string[] {
  if (kind === 'workout') return [input];
  const parts = input.split(kind === 'groceries' ? /\s*(?:[;\n]|,(?!\d)|(?<!\d),)\s*/ : /\s*[;\n]\s*/).filter(Boolean);
  return parts.length && !parts.some((p) => AMOUNT_ONLY.test(p.trim())) ? parts : [input];
}

/**
 * The open entry that already asks for the same thing, counted the same way: typing it again adds
 * to it. One with a note, a brand or a type of its own is left alone.
 */
export function sameEntry(all: ListItem[], listId: string, like: Parsed, cat?: string): ListItem | undefined {
  const name = normalize(like.text);
  if (!name) return undefined;
  const same = all.filter((e) => e.listId === listId && !e.done && !e.home && !e.session && !e.note && !e.brand && !e.variant && normalize(e.text) === name && normalize(e.unit ?? '') === normalize(like.unit ?? ''));
  // Typed in a category, only that category's row; typed at the top, the unfiled row first, else any.
  if (cat) return same.find((e) => e.cat === cat);
  return same.find((e) => !e.cat) ?? same[0];
}

/**
 * A new entry from one typed part, as this list reads it: its amount, its price from the last time
 * (this list's entries, then `prices` kept from cleared ones), and the aisle of its category.
 */
export function makeEntry(o: {
  id: string;
  listId: string;
  kind: ListKind | undefined;
  input: string;
  now: number;
  /** Every entry of the list (for the price and the order). */
  entries: ListItem[];
  cats?: Cat[];
  capitalize?: boolean;
  prices?: Record<string, number>;
  extra?: Partial<Pick<ListItem, 'itemId' | 'qty' | 'cat' | 'addedBy'>>;
}): ListItem | undefined {
  const parsed: Parsed = readEntry(o.kind, o.input);
  if (!parsed.text) return undefined;
  if (o.capitalize) parsed.text = capitalizeFirst(parsed.text);
  const cat = o.extra?.cat ? o.cats?.find((c) => c.name === o.extra!.cat) : undefined;
  const sub = subFor(parsed.text, cat);
  // The same thing again keeps the price it had here.
  const price = isShopList(o.kind) ? (parsed.price ?? pastPrice(o.entries, o.listId, parsed) ?? o.prices?.[priceKey(parsed)]) : undefined;
  return {
    ...parsed,
    ...(price !== undefined ? { price } : {}),
    ...o.extra,
    cat: cat?.name,
    ...(sub ? { sub } : {}),
    id: o.id,
    listId: o.listId,
    done: false,
    createdAt: o.now,
    updatedAt: o.now,
    order: nextOrder(o.entries.filter((e) => e.listId === o.listId)),
  };
}

/**
 * What one typed line does to a list: "a, b" is two rows on a shopping list, and something already
 * on it is added to its row (also when typed twice in the line). `make` writes each new row.
 */
export function applyTyped(
  entries: ListItem[],
  listId: string,
  kind: ListKind | undefined,
  input: string,
  cat: string | undefined,
  make: (part: string, entries: ListItem[]) => ListItem | undefined,
): { entries: ListItem[]; added: ListItem[]; merged: { before: ListItem; after: ListItem }[] } {
  let all = entries;
  const added: ListItem[] = [];
  const merged: { before: ListItem; after: ListItem }[] = [];
  for (const part of splitList(kind, input)) {
    const parsed = readEntry(kind, part);
    const same = parsed.text && isShopList(kind) ? sameEntry(all, listId, parsed, cat) : undefined;
    if (same) {
      const after = { ...same, ...mergedPatch(same, parsed) };
      all = all.map((e) => (e.id === same.id ? after : e));
      const fresh = added.findIndex((e) => e.id === same.id);
      if (fresh >= 0) added[fresh] = after;
      else {
        const at = merged.findIndex((m) => m.before.id === same.id);
        merged.splice(at < 0 ? merged.length : at, at < 0 ? 0 : 1, { before: at < 0 ? same : merged[at].before, after });
      }
      continue;
    }
    const entry = make(part, all);
    if (!entry) continue;
    all = [...all, entry];
    added.push(entry);
  }
  return { entries: all, added, merged };
}

/** The counts added up. The price of a weight or a volume is the whole line's, so it adds up too. */
export function mergedPatch(e: ListItem, more: Parsed): Partial<ListItem> {
  const sum = (a: number, b: number) => Math.round((a + b) * 1000) / 1000;
  const qty = e.unit ? (e.qty !== undefined && more.qty !== undefined ? sum(e.qty, more.qty) : (e.qty ?? more.qty)) : sum(e.qty ?? 1, more.qty ?? 1);
  const price = more.price === undefined ? e.price : e.unit && e.price !== undefined ? e.price + more.price : more.price;
  return { qty, ...(price === undefined ? {} : { price }) };
}

export function parseEntry(input: string, groceries = false): Parsed {
  const typed = input.trim().replace(/\s+/g, ' ');
  const s = groceries ? typed.replace(COMMA_AMOUNT, ' ') : typed;
  // A price is read only at the end and with its €: "lait 1,20€", "café 3€50". A plain number never is one.
  const m = PRICE.exec(s);
  const read = m ? { ...parseAmount(m[1]), price: Math.round(Number(m[4] ? m[4].replace(',', '.') : `${m[2]}.${m[3]}`) * 100) } : parseAmount(s);
  // Something was taken off the line: no comma is left hanging at the end of the name.
  return read.text === s ? read : { ...read, text: read.text.replace(/[ ,]+$/, '') || read.text };
}

const PRICE = /^(.*\S) (?:(\d{1,5}) ?€ ?(\d{2})|(\d{1,5}(?:[.,]\d{1,2})?) ?€)$/;

function parseAmount(s: string): Parsed {
  const done = (text: string, qty: string, unit?: string): Parsed => {
    const n = toNum(qty);
    const clean = (unit ? text.replace(/^(de |d['’] ?|of )/i, '') : text).trim();
    if (!clean || !(n > 0)) return { text: s };
    return unit ? { text: clean, qty: n, unit: UNITS[unit.toLowerCase()] } : { text: clean, qty: n };
  };
  let m: RegExpExecArray | null;
  // lait 6x1L, 6 x 1,5 L d'eau: six of them, of that size.
  if ((m = new RegExp(`^(?:(.+?) )?${NUM} ?[x×] ?${NUM} ?${UNIT}(?: (.+))?$`, 'i').exec(s))) {
    const text = [m[1], m[5]].filter(Boolean).join(' ').replace(/^(de |d['’] ?|of )/i, '');
    const n = toNum(m[2]);
    if (text && n > 0) return { text, qty: n, unit: `× ${m[3]} ${UNITS[m[4].toLowerCase()]}` };
  }
  // une douzaine d'œufs, a dozen eggs, une demi-douzaine
  if ((m = /^(?:(?:une?|a) )?(demi[- ]|half a )?(?:douzaine|dozen) (?:de |d['’] ?|of )?(.+)$/i.exec(s))) return { text: m[2], qty: m[1] ? 6 : 12 };
  // 2 boîtes de pois chiches, farine 2 paquets
  if ((m = new RegExp(`^(\\d{1,3}) (${PACKS}) (?:de |d['’] ?|of )?(.+)$`, 'i').exec(s))) return { text: m[3], qty: Number(m[1]), unit: m[2] };
  if ((m = new RegExp(`^(.+?) (\\d{1,3}) (${PACKS})$`, 'i').exec(s))) return { text: m[1], qty: Number(m[2]), unit: m[3] };
  // 500 g farine, 1,5L lait
  if ((m = new RegExp(`^${NUM} ?${UNIT} (.+)$`, 'i').exec(s))) return done(m[3], m[1], m[2]);
  // 2x lait, 2 × lait
  if ((m = new RegExp(`^${NUM} ?[x×] (.+)$`, 'i').exec(s))) return done(m[2], m[1]);
  // lait x2, lait ×2, lait 2x
  if ((m = new RegExp(`^(.+?) [x×] ?${NUM}$`, 'i').exec(s))) return done(m[1], m[2]);
  if ((m = new RegExp(`^(.+?) ${NUM} ?[x×]$`, 'i').exec(s))) return done(m[1], m[2]);
  // farine 500 g
  if ((m = new RegExp(`^(.+?) ${NUM} ?${UNIT}$`, 'i').exec(s))) return done(m[1], m[2], m[3]);
  // 2 lait
  if ((m = /^(\d{1,3}) (\D.*)$/.exec(s))) return done(m[2], m[1]);
  return { text: s };
}

/** "500 g", "× 2" or nothing. `agree` puts the unit in the number of its count: "3 boîtes". */
export function qtyLabel(e: Pick<ListItem, 'qty' | 'unit'>, fmt: (n: number) => string = String, agree: (n: number, unit: string) => string = (_, unit) => unit): string {
  if (e.qty === undefined) return e.unit ?? '';
  return e.unit ? `${fmt(e.qty)} ${agree(e.qty, e.unit)}` : `× ${fmt(e.qty)}`;
}

/* ---------- Prices ---------- */

/** What the line costs: the price of one times how many, unless the quantity is a weight or a volume. */
export function linePrice(e: Pick<ListItem, 'price' | 'qty' | 'unit'>): number | undefined {
  if (e.price === undefined) return undefined;
  return e.qty !== undefined && !e.unit ? Math.round(e.price * e.qty) : e.price;
}

export type ListTotals = { left: number; taken: number; priced: number; unpriced: number };

/** A list's sums, in cents: still to get and already ticked. What is at home costs nothing. */
export function listTotals(entries: ListItem[]): ListTotals {
  const t: ListTotals = { left: 0, taken: 0, priced: 0, unpriced: 0 };
  for (const e of entries) {
    if (e.session || (e.home && !e.done)) continue;
    const price = linePrice(e);
    if (price === undefined) {
      t.unpriced++;
      continue;
    }
    t.priced++;
    t[e.done ? 'taken' : 'left'] += price;
  }
  return t;
}

/** The price this list last gave the same thing, preferably counted the same way. */
export function pastPrice(all: ListItem[], listId: string, like: Pick<ListItem, 'text' | 'unit'>): number | undefined {
  const name = normalize(like.text);
  const same = all
    .filter((e) => e.listId === listId && e.price !== undefined && normalize(e.text) === name)
    .sort((a, b) => Number(b.unit === like.unit) - Number(a.unit === like.unit) || b.updatedAt - a.updatedAt);
  return same[0]?.price;
}

/** A price of one and the price of "500 g" are not the same thing. */
export const priceKey = (e: Pick<ListItem, 'text' | 'unit'>) => `${normalize(e.text)}|${e.unit ?? ''}`;

const PRICES_MAX = 300;
/** The prices of entries about to be cleared, added to those kept before; the oldest go first. */
export function keepPrices(kept: Record<string, number> | undefined, gone: ListItem[]): Record<string, number> {
  const out = { ...kept };
  for (const e of [...gone].sort((a, b) => a.updatedAt - b.updatedAt)) {
    if (e.price === undefined) continue;
    delete out[priceKey(e)];
    out[priceKey(e)] = e.price;
  }
  return Object.fromEntries(Object.entries(out).slice(-PRICES_MAX));
}

/* ---------- Aisles ---------- */

export const AISLES = ['produce', 'fresh', 'pantry', 'drinks', 'hygiene', 'pharmacy', 'pets', 'other'] as const;
export type Aisle = (typeof AISLES)[number];

/** Lower case, no accents, words singular. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    // Every script and emoji is kept: "молоко", "تمر" and "🍌" are three different things.
    .split(/[^\p{L}\p{M}\p{N}\p{So}\p{Sk}]+/u)
    .filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w))
    .join(' ');
}

// One entry per comma, written plainly: `normalize` handles accents and plurals.
const KEYWORDS: Record<Exclude<Aisle, 'other'>, string> = {
  produce:
    'fruit, légume, pomme, poire, banane, orange, citron, clémentine, mandarine, fraise, framboise, cerise, raisin, pêche, abricot, prune, melon, pastèque, ananas, mangue, kiwi, avocat, tomate, salade, laitue, carotte, courgette, aubergine, poivron, concombre, oignon, ail, échalote, pomme de terre, patate, champignon, épinard, brocoli, chou, poireau, haricot vert, radis, courge, figue, potiron, persil, basilic, coriandre, menthe, gingembre,' +
    'apple, pear, banana, lemon, lime, strawberry, grape, peach, tomato, lettuce, carrot, zucchini, pepper, cucumber, onion, garlic, potato, mushroom, spinach, broccoli, cabbage, vegetable',
  fresh:
    'lait, yaourt, yogourt, fromage, beurre, crème, oeuf, jambon, poulet, viande, boeuf, porc, veau, steak, saucisse, lardon, dinde, poisson, saumon, crevette, tofu, pâte à tarte, pâte fraîche, mozzarella, emmental, comté, camembert, skyr, compote fraîche, surgelé, glace, feuille de brick, brick, pâte filo, houmous,' +
    'milk, yogurt, yoghurt, cheese, butter, cream, egg, ham, chicken, meat, beef, pork, sausage, bacon, turkey, fish, salmon, shrimp, frozen, ice cream',
  pantry:
    'pâte, riz, farine, sucre, sel, poivre, huile, vinaigre, pain, biscotte, céréale, flocon, avoine, muesli, café, thé, tisane, chocolat, biscuit, gâteau, confiture, miel, nutella, conserve, thon, sardine, lentille, pois chiche, haricot, semoule, quinoa, sauce, moutarde, mayonnaise, ketchup, épice, soupe, chips, compote, levure, bouillon, noix, amande, lait de coco, datte, vermicelle, boulghour, couscous, harissa, olive, raisin sec, maïs, eau de fleur d oranger,' +
    'date, vermicelli, bulgur, olive, hummus, pasta, rice, flour, sugar, salt, oil, vinegar, bread, cereal, oats, coffee, tea, chocolate, cookie, jam, honey, can, tuna, lentil, bean, spice, soup, nut, peanut butter, coconut milk',
  drinks:
    'eau, jus, soda, coca, cola, limonade, sirop, bière, vin, champagne, cidre, boisson, lait d amande, lait d avoine, lait de soja,' +
    'water, juice, apple juice, orange juice, beer, wine, drink, lemonade',
  hygiene:
    'savon, shampooing, shampoing, gel douche, dentifrice, brosse à dent, déodorant, rasoir, coton, serviette hygiénique, tampon, couche, lingette, papier toilette, mouchoir, essuie tout, lessive, liquide vaisselle, éponge, sac poubelle, nettoyant, javel,' +
    'soap, shampoo, toothpaste, toothbrush, deodorant, razor, diaper, wipes, toilet paper, tissue, detergent, sponge, trash bag, bleach',
  pharmacy:
    'doliprane, paracétamol, ibuprofène, aspirine, médicament, ordonnance, pansement, désinfectant, sérum, vitamine, bandelette, lancette, aiguille, insuline, capteur, cathéter, glucagon, glucose, sucre de raisin, pharmacie, crème solaire, patch, compresse,' +
    'medicine, prescription, bandage, plaster, vitamin, test strip, lancet, needle, insulin, sensor, sunscreen, ibuprofen, paracetamol',
  pets:
    'croquette chat, croquette chien, croquette pour chat, croquette pour chien, litière, pâtée, nourriture chat, nourriture chien, friandise chat, friandise chien,' +
    'cat food, dog food, cat litter, kibble, pet food',
};

const TABLE: [string, Aisle][] = (Object.entries(KEYWORDS) as [Aisle, string][]).flatMap(([aisle, words]) =>
  words.split(',').map((w): [string, Aisle] => [normalize(w), aisle]),
);

/** A known product's aisle; else the keyword found first in the text wins, at the same place the longest one. */
export function aisleOf(text: string): Aisle {
  const product = productOf(text);
  if (product) return shelfAisle(product.shelf);
  const s = ` ${normalize(text)} `;
  let best: { at: number; len: number; aisle: Aisle } | undefined;
  for (const [key, aisle] of TABLE) {
    const at = s.indexOf(` ${key} `);
    if (at < 0) continue;
    if (!best || at < best.at || (at === best.at && key.length > best.len)) best = { at, len: key.length, aisle };
  }
  return best?.aisle ?? 'other';
}

/* ---------- Order ---------- */

type Ordered = { id: string; order?: number; createdAt: number };

const byOrder = (a: Ordered, b: Ordered) =>
  (a.order ?? a.createdAt) - (b.order ?? b.createdAt) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

export const sortLists = <T extends Ordered>(lists: T[]): T[] => [...lists].sort(byOrder);

export const nextOrder = (all: Ordered[]) => all.reduce((max, x) => Math.max(max, x.order ?? 0), 0) + 1;

/** Entries of one list: to buy and at home, in manual order, then the ticked ones, latest first. */
export function splitEntries(all: ListItem[], listId: string): { open: ListItem[]; home: ListItem[]; done: ListItem[] } {
  const mine = all.filter((e) => e.listId === listId && !e.session);
  return {
    open: mine.filter((e) => !e.done && !e.home).sort(byOrder),
    home: mine.filter((e) => !e.done && e.home).sort(byOrder),
    done: mine.filter((e) => e.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
  };
}

export function groupByAisle(entries: ListItem[]): { aisle: Aisle; entries: ListItem[] }[] {
  const groups = new Map<Aisle, ListItem[]>();
  for (const e of entries) {
    const a = aisleOf(e.text);
    groups.set(a, [...(groups.get(a) ?? []), e]);
  }
  return AISLES.filter((a) => groups.has(a)).map((aisle) => ({ aisle, entries: groups.get(aisle)! }));
}

/** The new `order` that moves an entry one step among its neighbours; only that entry changes. */
export function moveOrder(siblings: Ordered[], id: string, dir: -1 | 1): number | undefined {
  const i = siblings.findIndex((e) => e.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= siblings.length) return undefined;
  const at = (e: Ordered) => e.order ?? e.createdAt;
  const near = at(siblings[j]);
  const beyond = siblings[j + dir];
  return beyond ? (near + at(beyond)) / 2 : near + dir;
}

/** What was taken instead, if anything (an older app may untick and leave it behind). */
export const swapOf = (e: ListItem): Swap | undefined => (e.done ? e.swap : undefined);

/** The two parts of a list screen: still to get, then already taken (ticked, then at home). */
export function sections(all: ListItem[], listId: string): { toBuy: ListItem[]; taken: ListItem[] } {
  const { open, home, done } = splitEntries(all, listId);
  return { toBuy: open, taken: [...done, ...home] };
}

/** Ticks an entry, with what was taken instead if it differs, and who took it. */
export function takenPatch(now: number, swap?: Swap, by?: string): Partial<ListItem> {
  const text = swap?.text.trim();
  return { done: true, doneAt: now, doneBy: by, swap: swap && text ? { kind: swap.kind, text } : undefined };
}

/** Back to buy, from ticked or from at home. */
export const PUT_BACK: Partial<ListItem> = { done: false, doneAt: undefined, doneBy: undefined, home: false, swap: undefined };

/** What "Put all back to get" changes: every ticked entry, with what it was. Entries at home stay at home. */
export function ticked(all: ListItem[], listId: string): ListItem[] {
  return all.filter((e) => e.listId === listId && e.done && !e.session);
}

/* ---------- Suggestions ---------- */

export const HISTORY_MAX = 100;

/** Latest first, one per spelling. */
export function remember(history: string[], text: string): string[] {
  const key = normalize(text);
  return [text, ...history.filter((h) => normalize(h) !== key)].slice(0, HISTORY_MAX);
}

/** Past entries of this list matching what is typed, minus what is already on it. */
export function suggest(history: string[], open: Pick<ListItem, 'text'>[], typed: string, max = 8, kind?: ListKind): string[] {
  const q = normalize(readEntry(kind, typed).text);
  const taken = new Set(open.map((e) => normalize(e.text)));
  return history
    .filter((h) => {
      const k = normalize(h);
      return !taken.has(k) && (!q || k.startsWith(q) || k.includes(` ${q}`));
    })
    .slice(0, max);
}

/** How many the "See all" sheet would offer: once the chips can't show them all. */
export const USUAL_CHIPS = 8;

/**
 * Everything this list has had and doesn't have now, latest first, for the "See all" sheet; what
 * the last "Clear ticked" took away comes ticked, so last week's shop is one tap.
 */
export function usualItems(history: string[], onList: Pick<ListItem, 'text'>[], cleared: string[] = []): { text: string; checked: boolean }[] {
  const again = new Set(cleared.map(normalize));
  return suggest(history, onList, '', HISTORY_MAX).map((text) => ({ text, checked: again.has(normalize(text)) }));
}

/* ---------- Stock link ---------- */

/** The entry already asking for this stock item, if it is still to get. */
export const pendingFor = (all: ListItem[], listIds: string[], itemId: string) =>
  all.find((e) => !e.done && e.itemId === itemId && listIds.includes(e.listId));

/**
 * How many to add to the stock: the entry's count, unless it is a weight or volume.
 * With a box size on the item, an entry counted in boxes ("2 boîtes", or the item's own word for its box)
 * stands for that many boxes' worth of units: 2 × size.
 */
export function restockQty(e: Pick<ListItem, 'qty' | 'unit'>, stockUnit: string, box?: { size: number; label?: string }): number {
  if (e.qty === undefined) return 1;
  if (box && box.size > 0 && e.unit && isBoxUnit(e.unit, box.label)) return Math.max(1, Math.round(e.qty)) * box.size;
  if (e.unit && e.unit !== stockUnit) return 1;
  return Math.max(1, Math.round(e.qty));
}

const BOX_WORDS = ['boite', 'boites', 'box', 'boxes'];
const flat = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** Is this entry unit a box ("boîte(s)", "box(es)", or the item's own box word)? */
export function isBoxUnit(unit: string, label?: string): boolean {
  const u = flat(unit);
  if (BOX_WORDS.includes(u)) return true;
  const l = label ? flat(label) : '';
  return !!l && (u === l || u === `${l}s` || `${u}s` === l);
}

/** The whole boxes an entry stands for, to record on the restock move. */
export const restockBoxes = (e: Pick<ListItem, 'qty' | 'unit'>, box?: { size: number; label?: string }): number | undefined =>
  box && box.size > 0 && e.qty !== undefined && e.unit && isBoxUnit(e.unit, box.label) ? Math.max(1, Math.round(e.qty)) : undefined;

/* ---------- Which list a stock item goes to ---------- */

/** Medical items go to the pharmacy list, everything else to the groceries. An "Other" one goes by its name (a patch). */
export function listKindFor(type: string, name?: string): Extract<ListKind, 'pharmacy' | 'groceries'> {
  const medical = type === 'medication' || type === 'insulin' || type === 'sensor' || type === 'pumpSite' || type === 'supply';
  return medical || (name && aisleOf(name) === 'pharmacy') ? 'pharmacy' : 'groceries';
}

/** Does the person have anything that is bought at the pharmacy? */
export const needsPharmacy = (types: string[]) => types.some((t) => listKindFor(t) === 'pharmacy');

/** One fixed id: two devices that each create it make the same record, never two lists. */
export const PHARMACY_SEED_ID = 'seed-pharmacy';

/* ---------- First run ---------- */

export const SEED_PREFIX = 'seed-';

/**
 * Each device creates a first list. After a sync, an untouched one is dropped
 * when the account has another groceries list. Every device picks the same
 * survivor: a list in use, else the oldest.
 */
export function redundantSeeds(lists: List[], entries: ListItem[]): string[] {
  const groceries = lists.filter((l) => l.kind === 'groceries');
  const untouched = (l: List) => l.id.startsWith(SEED_PREFIX) && l.updatedAt === l.createdAt && !entries.some((e) => e.listId === l.id);
  const spare = groceries.filter(untouched).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const inUse = groceries.length > spare.length;
  return (inUse ? spare : spare.slice(1)).map((l) => l.id);
}

/* ---------- Categories ---------- */

export const CAT_MAX = 40;

/** Trimmed, single spaces, at most CAT_MAX characters. */
export const cleanCat = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, CAT_MAX);

const same = (a: string, b: string) => normalize(a) === normalize(b);

/** With a new category at the end; unchanged if it is empty or already there. */
export function addCat(cats: Cat[] = [], name: string): Cat[] {
  const n = cleanCat(name);
  return !n || cats.some((c) => same(c.name, n)) ? cats : [...cats, { name: n }];
}

/** A new sub-category at the end of one category; unchanged if empty or already in it. */
export function addSub(cats: Cat[] = [], cat: string, name: string): Cat[] {
  const n = cleanCat(name);
  return cats.map((c) => (c.name !== cat || !n || (c.subs ?? []).some((x) => same(x, n)) ? c : { ...c, subs: [...(c.subs ?? []), n] }));
}

/** The new name, or undefined when it is empty or taken by another one. */
export function freeName(names: string[], from: string, to: string): string | undefined {
  const n = cleanCat(to);
  if (!n || n === from) return undefined;
  return names.some((x) => x !== from && same(x, n)) ? undefined : n;
}

export function moveCat(cats: Cat[] = [], name: string, dir: -1 | 1): Cat[] {
  const i = cats.findIndex((c) => c.name === name);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cats.length) return cats;
  const next = [...cats];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** The sub-category an entry goes in when it is put in a category: the aisle that sells it, if one does. */
export function subFor(text: string, cat: Cat | undefined): string | undefined {
  return cat?.subs?.length ? sectionFor(text, cat.subs, aisleOf(text)) : undefined;
}

export type CatPart = { sub?: string; aisle?: Aisle; entries: ListItem[] };
/** `cat` undefined: entries in no category. `other`: entries of a category in none of its sub-categories. */
export type CatGroup = { cat?: string; parts: (CatPart & { other?: boolean })[] };

/**
 * Entries to get, by category, then sub-category, in the person's order; the
 * ones in no category last (by aisle on groceries). With `only`, that category
 * and the ones in none.
 */
export function catGroups(entries: ListItem[], cats: Cat[] | undefined, o: { aisles: boolean; only?: string }): CatGroup[] {
  const loose = (es: ListItem[]): CatPart[] => (o.aisles ? groupByAisle(es).map((g) => ({ aisle: g.aisle, entries: g.entries })) : [{ entries: es }]);
  if (!cats?.length) return entries.length ? [{ parts: loose(entries) }] : [];
  const known = new Map(cats.map((c) => [c.name, c]));
  const shown = o.only && known.has(o.only) ? [known.get(o.only)!] : cats;
  const groups: CatGroup[] = shown.map((c) => {
    const mine = entries.filter((e) => e.cat === c.name);
    const subs = c.subs ?? [];
    const parts: CatGroup['parts'] = subs.map((sub) => ({ sub, entries: mine.filter((e) => e.sub === sub) }));
    const rest = mine.filter((e) => !e.sub || !subs.includes(e.sub));
    if (rest.length) parts.push({ entries: rest, other: subs.length > 0 });
    return { cat: c.name, parts: parts.filter((p) => p.entries.length) };
  });
  const none = entries.filter((e) => !e.cat || !known.has(e.cat));
  return [...groups.filter((g) => g.parts.length), ...(none.length ? [{ parts: loose(none) }] : [])];
}
