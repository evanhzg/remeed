// Quick logging: a short note ("pizza, 6 u", "glycémie 142", "lente 18 u", "carbs 30") read as
// diabetes entries to confirm. It records what the person wrote and never suggests an amount.
// Whatever is unclear (a bare number, an insulin of no stated type, a unit, a time, a range) is
// asked about, never guessed. Pure.

import { fromUnit, type InsulinType, isPlausible, type Kind, type Unit } from './diabetes';

/** `value`: glucose in mg/dL (as stored), carbs in grams, insulin in units. */
export type Draft = { kind: Kind; value: number; insulin?: InsulinType };

export type AskReason = 'bare_number' | 'insulin_type' | 'glucose_unit' | 'implausible' | 'duplicate' | 'range' | 'time';

export type QuickLog =
  | { status: 'none' }
  | { status: 'ok'; drafts: Draft[]; note?: string }
  /** `drafts` only with 'insulin_type': complete but for the type, which the person picks. */
  | { status: 'ask'; reason: AskReason; drafts?: Draft[]; note?: string };

export type QuickLogOptions = {
  /** The person's glucose unit, for a number that doesn't say. */
  unit: Unit;
  /** The names they gave their insulins in Réglages. */
  rapidName?: string;
  basalName?: string;
};

const RAPID = 'rapides?|rapid|bolus|humalog|novorapid|novolog|fiasp|lyumjev|apidra|admelog|trurapi|lispro|asparte?';
const BASAL = 'lentes?|basales?|basal|lantus|toujeo|levemir|tresiba|basaglar|abasaglar|semglee|glargine|degludec|detemir';
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const START = String.raw`(?<![\p{L}\p{N}.,])`;
const END = String.raw`(?![\p{L}\p{N}])`;
const UNITS = `(?:u|ui|iu|units?|unit[ée]s?)${END}`;
const GRAMS = `(?:g|gr|grammes?|grams?)${END}`;
const CARB_WORD = `(?:glucides?|carbs?|carbohydrates?|hc)${END}`;
const SEP = String.raw`\s*(?:(?:[:=]|de|d'|of|is|à)(?![\p{L}])\s*)?`;
const GLUCOSE_UNIT = String.raw`(?:mmol(?:\s*/\s*l)?|mg\s*/?\s*dl)${END}`;

const NEGATION = /(?<![\p{L}])(?:pas|sans|non|aucune?|jamais|oubli\p{L}*|no|not|never|didn't|don't|forgot)(?![\p{L}'])/u;
const TIME = /(?<![\p{L}\p{N}])(?:\d{1,2}\s*h(?:\s*\d{2})?|\d{1,2}:\d{2}|avant-hier|hier|demain|ce matin|ce midi|ce soir|il y a|yesterday|tomorrow|last night|this morning|ago)(?![\p{L}\p{N}])/gu;
const RANGE = new RegExp(String.raw`${NUM}\s*(?:-|/|à|ou|or|to)\s*${NUM}\s*(?:${UNITS}|${GRAMS})`, 'u');
/** More words than this around the numbers is a message, not a note to log. */
const MAX_WORDS = 6;

const toNum = (s: string) => Number(s.replace(',', '.'));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (own: string | undefined, known: string) => (own?.trim() ? `${escape(own.trim().toLowerCase())}|${known}` : known);

export function parseQuickLog(input: string, { unit, rapidName, basalName }: QuickLogOptions): QuickLog {
  let text = input.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
  if (!/\d/.test(text) || text.includes('?') || NEGATION.test(text)) return { status: 'none' };
  const timed = text.search(TIME) >= 0;
  text = text.replace(TIME, ' ').trim();

  const rapid = words(rapidName, RAPID);
  const basal = words(basalName, BASAL);
  const types = `(?:${rapid}|${basal}|insuline?)${END}`;
  const isBasal = new RegExp(`^(?:${basal})$`, 'u');
  const insulinOf = (w?: string): InsulinType | undefined => (!w || /^insuline?$/.test(w) ? undefined : isBasal.test(w) ? 'basal' : 'rapid');
  // After a type, a number with no unit must end the phrase: "rapide 5 min" is not 5 units.
  const stop = String.raw`(?=\s*(?:$|[,;.!+&)]|(?:et|and|avec|with|puis)${END}|glyc|bg${END}|${CARB_WORD}|${types}))`;

  // One scan, left to right, so a number is only ever read with the words next to it.
  const scan = new RegExp(
    START +
      '(?:' +
      [
        // "15 g de glucose" (sugar eaten), "45 g glucides".
        String.raw`(?<g1>${NUM})\s*${GRAMS}(?:\s*(?:de |of )?(?:${CARB_WORD}|(?:glucose|sucre|sugar)${END}))`,
        // "glycémie 142", "bg 7.8 mmol".
        String.raw`(?:glyc[ée]mie|glycemia|gly|bg|blood glucose|blood sugar|glucose)${END}${SEP}(?<bg>${NUM})(?:\s*(?<bgu>${GLUCOSE_UNIT}))?`,
        String.raw`(?<mg>${NUM})\s*(?<mgu>${GLUCOSE_UNIT})`,
        // "glucides 45", "carbs: 30 g".
        String.raw`${CARB_WORD}${SEP}(?<c1>${NUM})(?!\s*${UNITS})(?:\s*${GRAMS})?`,
        // "4,5 u", "4,5 u rapide".
        String.raw`(?<i1>${NUM})\s*${UNITS}(?:\s*(?:de |d'|of )?(?<t1>${types}))?`,
        // "rapide 4 u", "lente 18".
        String.raw`(?<t2>${types})${SEP}(?<i2>${NUM})(?:\s*${UNITS}|${stop})`,
        // "4 rapide".
        String.raw`(?<i3>${NUM})\s*(?<t3>${types})`,
        // "45 g", "30 glucides".
        String.raw`(?<g2>${NUM})\s*(?:${GRAMS}|(?:de |of )?${CARB_WORD})`,
      ].join('|') +
      ')' +
      END,
    'gu',
  );

  type Found = Draft & { said?: 'mmol/L' | 'mg/dL'; raw: number };
  const found: Found[] = [];
  const rest = text.replace(scan, (...args) => {
    const m = args[args.length - 1] as Record<string, string | undefined>;
    const bg = m.bg ?? m.mg;
    const carbs = m.g1 ?? m.c1 ?? m.g2;
    const units = m.i1 ?? m.i2 ?? m.i3;
    const raw = toNum((bg ?? carbs ?? units)!);
    if (bg) {
      const u = m.bgu ?? m.mgu;
      found.push({ kind: 'glucose', value: raw, raw, said: u ? (u.startsWith('mmol') ? 'mmol/L' : 'mg/dL') : undefined });
    } else if (carbs) found.push({ kind: 'carbs', value: raw, raw });
    else found.push({ kind: 'insulin', value: raw, raw, insulin: insulinOf(m.t1 ?? m.t2 ?? m.t3) });
    return ' ';
  });

  // A number on its own is asked about; inside other words ("12 rue…") it is just a message.
  if (!found.length) {
    if (timed) return { status: 'none' };
    if (new RegExp(`^${NUM}$`).test(text)) return { status: 'ask', reason: 'bare_number' };
    return { status: 'none' };
  }
  const left = rest
    .replace(/(?<![\p{L}\p{N}])(?:et|and|avec|with|puis|plus|de|d'|of|à|a)(?![\p{L}\p{N}])/gu, ' ')
    .replace(/(?<!\d)[,.]|[,.](?!\d)|[;:!=()+&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (left.split(' ').length > MAX_WORDS) return { status: 'none' };
  if (RANGE.test(text) || /(?:^|\s)-\s*\d/.test(text)) return { status: 'ask', reason: 'range' };
  if (/g\s*\/\s*l(?![\p{L}])/u.test(text)) return { status: 'ask', reason: 'glucose_unit' };
  if (timed) return { status: 'ask', reason: 'time' };
  if (/\d/.test(left)) return { status: 'ask', reason: 'bare_number' };

  const seen = new Set<string>();
  const drafts: Draft[] = [];
  for (const { kind, raw, said, insulin } of found) {
    const key = kind === 'insulin' ? `insulin ${insulin}` : kind;
    if (seen.has(key)) return { status: 'ask', reason: 'duplicate' };
    seen.add(key);
    let value = raw;
    if (kind === 'glucose') {
      const u = said ?? unit;
      // Without a unit written, a number that belongs to the other unit is asked about.
      if (!said && (u === 'mg/dL' ? raw < 30 : raw > 35)) return { status: 'ask', reason: 'glucose_unit' };
      value = fromUnit(raw, u);
    }
    if (!isPlausible(kind, value)) return { status: 'ask', reason: 'implausible' };
    drafts.push(kind === 'insulin' ? { kind, value, insulin } : { kind, value });
  }
  const order: Kind[] = ['glucose', 'carbs', 'insulin'];
  drafts.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  const note = left ? left.charAt(0).toUpperCase() + left.slice(1, 60) : undefined;
  if (drafts.some((d) => d.kind === 'insulin' && !d.insulin)) return { status: 'ask', reason: 'insulin_type', drafts, note };
  return { status: 'ok', drafts, note };
}
