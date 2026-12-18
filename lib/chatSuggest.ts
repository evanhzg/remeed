import { isProductName } from './groceries';

// "/" in a chat message suggests something to add: `/lait` (a word), `/lait demi-écrémé/`
// (words closed by a slash), or, without a closing slash, the longest known product of up to
// four words (`/huile d'olive`). A slash inside a word or an address (1/2, https://…) is text.

export type Piece = { text: string } | { tag: string; raw: string };

const WORD = /^[\p{L}\p{N}][\p{L}\p{N}'’-]*/u;
const OPENS = /[\s(«"'“]/;
export const TAG_MAX = 60;

/** The message as text and suggestions, in order. */
export function pieces(body: string): Piece[] {
  const out: Piece[] = [];
  let text = '';
  let i = 0;
  while (i < body.length) {
    const at = body.indexOf('/', i);
    if (at < 0) break;
    const opens = (at === 0 || OPENS.test(body[at - 1])) && WORD.test(body.slice(at + 1));
    const found = opens ? tagAt(body, at) : null;
    if (!found) {
      text += body.slice(i, at + 1);
      i = at + 1;
      continue;
    }
    text += body.slice(i, at);
    if (text) out.push({ text });
    text = '';
    out.push({ tag: found.tag, raw: body.slice(at, found.end) });
    i = found.end;
  }
  text += body.slice(i);
  if (text) out.push({ text });
  return out;
}

/** The distinct suggestions of a message. */
export const tagsOf = (body: string) => [...new Set(pieces(body).flatMap((p) => ('tag' in p ? [p.tag] : [])))];

function tagAt(body: string, at: number): { tag: string; end: number } | null {
  const rest = body.slice(at + 1);
  // Closed by a slash that opens nothing, on the same line.
  const close = /^([^/\n]{1,60}?)\/(?![\p{L}\p{N}])/u.exec(rest);
  if (close && close[1].trim()) return { tag: clean(close[1]), end: at + 1 + close[0].length };
  // Up to four words: the longest that is a known product, else the first one.
  const words: string[] = [];
  let pos = 0;
  while (words.length < 4) {
    const m = WORD.exec(rest.slice(pos));
    if (!m) break;
    words.push(m[0]);
    pos += m[0].length;
    const gap = /^ (?=[\p{L}\p{N}])/u.exec(rest.slice(pos));
    if (!gap) break;
    pos += 1;
  }
  if (!words.length) return null;
  for (let n = words.length; n > 1; n--) {
    const name = words.slice(0, n).join(' ');
    if (isProductName(name)) return { tag: clean(name), end: at + 1 + name.length };
  }
  const word = words[0].replace(/[-'’]+$/, '');
  return { tag: clean(word), end: at + 1 + word.length };
}

const clean = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, TAG_MAX);
