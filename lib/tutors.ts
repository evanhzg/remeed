// Meed Tutors and Meedlings (a minor's account): what the server says about them, read with care, and the
// small rules of the screens. Pure and unit-tested. Every real rule is in the database
// (supabase/migrations/20270106000000_tutors.sql, docs/TUTORS.md). Ages are the server's, never the phone's.
import type { NewsKind } from './tutorPush';

/** child: under 15, a tutor answers for online storage. teen: 15 to 17. adult: 18, the tutors' access is over. */
export type Band = 'child' | 'teen' | 'adult';
export type Tutor = { id: string; name: string; since: string };
export type StorageAnswer = { given: boolean; at: string; /** The tutor who answered; null: the person. */ by: string | null; /** A tutor's yes, and the person is now 15: theirs to give. */ ownDue: boolean };
export type Deletion = { at: string; by: string; from: string };
type Minor = { band: Band; age: number; birth: string; endsOn: string; made: 'new' | 'linked'; tutors: Tutor[]; consent: StorageAnswer | null; deletion: Deletion | null };
export type Me = Minor;
export type Child = Minor & { id: string; name: string; opened: boolean; since: string };
export type News = { id: number; minorId: string; kind: NewsKind; at: string; minor: string; actorId: string | null; actor: string };
export type Tutors = { open: false } | { open: true; me: Me | null; children: Child[]; news: News[] };

export const CLOSED: Tutors = { open: false };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const BANDS: readonly unknown[] = ['child', 'teen', 'adult'];
const KINDS: readonly unknown[] = ['joined', 'left', 'opened', 'code', 'code_all', 'consent_yes', 'consent_no', 'delete_asked', 'delete_cancelled', 'deleted'] satisfies NewsKind[];

function minorOf(v: Record<string, unknown>): Minor | null {
  if (!BANDS.includes(v.band)) return null;
  const c = obj(v.consent);
  const d = obj(v.deletion);
  return {
    band: v.band as Band,
    age: typeof v.age === 'number' ? v.age : 0,
    birth: text(v.birth),
    endsOn: text(v.ends_on),
    made: v.made === 'new' ? 'new' : 'linked',
    tutors: list(v.tutors).filter((x) => text(x.id)).map((x) => ({ id: text(x.id), name: text(x.name), since: text(x.since) })),
    consent: typeof c.given === 'boolean' ? { given: c.given, at: text(c.at), by: typeof c.by === 'string' ? c.by : null, ownDue: c.own_due === true } : null,
    deletion: text(d.from) ? { at: text(d.at), by: text(d.by), from: text(d.from) } : null,
  };
}

/** What `tutors_state` answered. Anything but a clear "open" is closed: no trace on screen. */
export function readTutors(v: unknown): Tutors {
  const o = obj(v);
  if (o.open !== true) return CLOSED;
  return {
    open: true,
    me: minorOf(obj(o.me)),
    children: list(o.children).flatMap((x) => {
      const m = minorOf(x);
      return m && text(x.id) ? [{ ...m, id: text(x.id), name: text(x.name), opened: x.opened === true, since: text(x.since) }] : [];
    }),
    news: list(o.news).flatMap((n) =>
      KINDS.includes(n.kind) ? [{ id: Number(n.id), minorId: text(n.minor_id), kind: n.kind as NewsKind, at: text(n.at), minor: text(n.minor), actorId: typeof n.actor_id === 'string' ? n.actor_id : null, actor: text(n.actor) }] : [],
    ),
  };
}

/** Someone who sees this only because it is open, with no child and no tutor. */
export const concerned = (t: Tutors | null | undefined): boolean => !!t?.open && (!!t.me || t.children.length > 0);

/** What someone in my circle is to me besides that: one of my tutors, or a child I am a tutor of. */
export function tieWith(t: Tutors | null | undefined, id: string): 'tutor' | 'child' | null {
  if (!t?.open) return null;
  if (t.children.some((x) => x.id === id)) return 'child';
  return t.me && t.me.band !== 'adult' && t.me.tutors.some((x) => x.id === id) ? 'tutor' : null;
}

/* ---------- Codes ---------- */

export const CODE_LENGTH = 10;
/** As typed or scanned: a link of this app, or the 10 characters with or without the dash. '' when it can't be one. */
export function codeFrom(input: string): string {
  const hash = input.indexOf('#');
  // Another site's link is not ours, whatever follows.
  if (/^[a-z][a-z0-9+.-]*:/i.test(input.trim()) && !/^https?:\/\/[^/\s]+\/meedling#/i.test(input.trim())) return '';
  const raw = (hash >= 0 ? input.slice(hash + 1) : input).replace(/[^A-Za-z0-9]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return raw.length === CODE_LENGTH && /^[0-9A-HJKMNP-TV-Z]+$/.test(raw) ? raw : '';
}
export const showCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;
/** After the #: a browser never sends that part to a server, so no log ever has it. */
export const codeLink = (origin: string, code: string) => `${origin}/meedling#${showCode(code)}`;
export const digitsOf = (typed: string) => typed.replace(/\D/g, '').slice(0, 6);
/** "123 456" */
export const showDigits = (d: string) => `${d.slice(0, 3)} ${d.slice(3)}`;
/** Whole minutes left, rounded up; 0 once it is over. */
export const minutesLeft = (until: string, now: number) => Math.max(0, Math.ceil((Date.parse(until) - now) / 60_000));

/* ---------- An account without an address ---------- */

const NO_MAIL = /@meedling\.invalid$/i;
/** The account a tutor made: its address receives nothing and is never shown. */
export const isMadeAccount = (email: string | undefined | null): boolean => NO_MAIL.test(email ?? '');

/* ---------- Steps of "Ajouter un enfant" ---------- */

export type NewStep = 'which' | 'name' | 'birth' | 'follow' | 'declare' | 'storage' | 'code';
/**
 * `linked`: the child already has remeed. From 15, storage is theirs to answer, on their own phone, and so is
 * what they follow. `named`: I have a name already, that the child will see.
 */
export function stepsFor(o: { linked: boolean | null; band: Band | null }): NewStep[] {
  const child = o.band !== 'teen';
  if (o.linked === null) return ['which'];
  return ['which', ...(o.linked ? [] : (['name'] as const)), 'birth', ...(!o.linked && child ? (['follow'] as const) : []), 'declare', ...(child ? (['storage'] as const) : []), 'code'];
}
