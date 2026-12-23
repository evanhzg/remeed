// "Tout va bien ?": where a question stands, and which notifications go to whom. Pure; mirrors
// supabase/migrations/20270105000000_circle_reliable.sql, which holds the rules. The push function uses it as is.

import type { Push } from './pushPlan';
import type { Quiet } from './quiet';

export type Checkin = {
  id: string;
  /** ask: `other_id` asked `person_id`. tell: `person_id` told `other_id` by themselves. */
  kind: 'ask' | 'tell';
  person_id: string;
  other_id: string;
  state: 'ok' | 'help' | null;
  note: string | null;
  asked_at: string;
  arrived_at: string | null;
  answered_at: string | null;
};

const MIN = 60_000;
/** No answer after this long: said calmly, with the way to call. */
export const NO_ANSWER_MS = 15 * MIN;
/** A question can be asked again after this long without an answer (public.checkin_ask). */
export const ASK_AGAIN_MS = 60 * MIN;
export const NOTE_MAX = 200;

/** Where my question stands. 'arrived' only when their phone said so. */
export type Stand = 'sent' | 'arrived' | 'late' | 'ok' | 'help';
export function standOf(c: Checkin, now: number): Stand {
  if (c.state) return c.state;
  if (now - Date.parse(c.asked_at) >= NO_ANSWER_MS) return 'late';
  return c.arrived_at ? 'arrived' : 'sent';
}
export const mayAskAgain = (c: Checkin | undefined, now: number) => !c || c.kind === 'tell' || !!c.state || now - Date.parse(c.asked_at) >= ASK_AGAIN_MS;

const timeOf = (c: Checkin) => Date.parse(c.answered_at ?? c.asked_at);
/** Questions to me without an answer, newest first. */
export const openToMe = (list: Checkin[], me: string) => list.filter((c) => c.kind === 'ask' && c.person_id === me && !c.state).sort((a, b) => timeOf(b) - timeOf(a));
/** The last thing between me and someone about how they are. */
export const latestAbout = (list: Checkin[], me: string, person: string): Checkin | undefined =>
  list.filter((c) => c.other_id === me && c.person_id === person).sort((a, b) => timeOf(b) - timeOf(a))[0];
/** People who said they need help, and nothing since: the last word counts. */
export const helpToMe = (list: Checkin[], me: string, now: number, within = 24 * 60 * MIN) =>
  [...new Set(list.filter((c) => c.other_id === me).map((c) => c.person_id))]
    .flatMap((p) => list.filter((c) => c.other_id === me && c.person_id === p && c.state).sort((a, b) => timeOf(b) - timeOf(a)).slice(0, 1))
    .filter((c) => c.state === 'help' && now - timeOf(c) < within);

/* ---------- Notifications ---------- */

/** Told if it is at most this old; a call for help still goes up to an hour late. */
export const FRESH_MS = 15 * MIN;
const HELP_LATE_MS = 60 * MIN;
const SKEW_MS = MIN;

const TEXT = {
  fr: {
    someone: "Quelqu'un",
    ask: (n: string) => `${n} vous demande : tout va bien ?`,
    askBody: 'Répondez d’un geste.',
    ok: (n: string) => `${n} : tout va bien`,
    okBody: 'C’est sa réponse à votre question.',
    tellBody: 'Un signe envoyé pour vous rassurer.',
    help: (n: string) => `${n} a besoin d’aide`,
    helpBody: 'Appelez maintenant. En cas de danger : 15 ou 112.',
    yes: 'Oui, tout va bien',
    no: 'J’ai besoin d’aide',
  },
  en: {
    someone: 'Someone',
    ask: (n: string) => `${n} asks: are you OK?`,
    askBody: 'Answer with one tap.',
    ok: (n: string) => `${n} is OK`,
    okBody: 'Their answer to your question.',
    tellBody: 'Sent to put your mind at rest.',
    help: (n: string) => `${n} needs help`,
    helpBody: 'Call now. In danger: 112 (15 in France).',
    yes: 'Yes, I’m OK',
    no: 'I need help',
  },
};
export const checkinButtons = (lang: 'fr' | 'en') => [
  { action: 'check-ok', title: TEXT[lang].yes },
  { action: 'check-help', title: TEXT[lang].no },
];

/** `question`: may be answered from the notification. `loud`: stays on screen until seen. */
export type CheckinPush = Push & { question?: string; loud?: boolean };

export function checkinPushes(input: {
  now: number;
  rows: Checkin[];
  names: Record<string, string>;
  langs: Record<string, 'fr' | 'en'>;
  /** user id → their quiet hours, in real time (epoch ms). */
  quiet?: Record<string, Quiet>;
  /** `${user}|${other}`: user wants no notification of other's questions and good news. */
  muted?: ReadonlySet<string>;
}): { userId: string; push: CheckinPush }[] {
  const { now } = input;
  const fresh = (at: number, ms = FRESH_MS) => now - at >= -SKEW_MS && now - at <= ms;
  // Held during quiet hours, then sent once they end, if it still matters.
  const calm = (userId: string, at: number) => {
    const q = input.quiet?.[userId];
    if (!q || at < q.start) return fresh(at);
    if (q.on) return false;
    return at < q.end ? fresh(q.end) : fresh(at);
  };
  return input.rows.flatMap((c) => {
    const to = c.state ? c.other_id : c.person_id;
    const from = c.state ? c.person_id : c.other_id;
    const tx = TEXT[input.langs[to] ?? 'fr'];
    const name = input.names[from] || tx.someone;
    const out = (kind: string, title: string, body: string, more: Partial<CheckinPush> = {}) => [
      { userId: to, push: { key: `check:${c.id}:${kind}`, title, body, url: '/allwell', ...more } },
    ];
    const asked = Date.parse(c.asked_at);
    const at = c.answered_at ? Date.parse(c.answered_at) : asked;
    const muted = !!input.muted?.has(`${to}|${from}`);
    // Never held nor muted.
    if (c.state === 'help') return fresh(at, HELP_LATE_MS) ? out('help', tx.help(name), c.note ? `« ${c.note} » ${tx.helpBody}` : tx.helpBody, { loud: true }) : [];
    if (c.kind === 'ask' && c.state === 'ok') {
      // The answer to one's own question; within the hour they are waiting for it, whatever the time.
      const waiting = at - asked <= 60 * MIN;
      return (waiting ? fresh(at) : calm(to, at)) ? out('ok', tx.ok(name), c.note ?? tx.okBody) : [];
    }
    if (muted || !calm(to, at)) return [];
    return c.state ? out('ok', tx.ok(name), c.note ?? tx.tellBody) : out('ask', tx.ask(name), tx.askBody, { question: c.id });
  });
}
