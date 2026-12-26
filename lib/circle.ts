// Sharing circle, the pure parts: what a share lets a member see and do, chat
// thread keys, and which notifications go to whom. Mirrors the SQL rules of
// supabase/migrations/20261217000000_circle.sql (which are what really protect
// the data); the push function (supabase/functions/push) uses it as is.

import type { Push, PushCategory } from './pushPlan';
import type { Quiet } from './quiet';

export const SCOPES = ['diabetes', 'reminders', 'stock', 'lists', 'goals'] as const;
/** 'goals' has no push category: the owner's step reminders stay their own. */
export type Scope = PushCategory | 'goals';
export type Role = 'viewer' | 'editor';

export type Share = { owner_id: string; member_id: string; role: Role; scopes: Scope[]; notify: Scope[]; created_at?: string };

/** Which scope a synced record falls under (public.store_scope); null = never shared. */
export function storeScope(store: string, id: string): Scope | null {
  if (store === 'entry' || store === 'cgm' || store === 'food' || store === 'meal') return 'diabetes';
  if (store === 'settings') return id === 'diabetes' || id === 'carelink' ? 'diabetes' : null;
  if (store === 'reminder') return 'reminders';
  if (store === 'item' || store === 'move') return 'stock';
  if (store === 'list' || store === 'listItem') return 'lists';
  if (store === 'goal' || store === 'step') return 'goals';
  return null;
}

/** Stores an editor may add to or change in the owner's space. */
export const EDITABLE_STORES = ['reminder', 'item', 'move', 'list', 'listItem', 'goal', 'step'] as const;

export function canWrite(share: Pick<Share, 'role' | 'scopes'> | null | undefined, store: string, id = ''): boolean {
  if (!share || share.role !== 'editor' || !(EDITABLE_STORES as readonly string[]).includes(store)) return false;
  const scope = storeScope(store, id);
  return !!scope && share.scopes.includes(scope);
}

/** Keeps known scopes, once each, in the usual order. */
export const cleanScopes = (list: readonly string[] | null | undefined): Scope[] => SCOPES.filter((s) => (list ?? []).includes(s));

/** Notifications a member may choose: the granted scopes that send any (goals only notify through followed chats). */
export const allowedNotify = (share: Pick<Share, 'scopes'>): Scope[] => cleanScopes(share.scopes).filter((s) => s !== 'goals');

/* ---------- Chat threads ---------- */

export type ThreadKind = 'reminder' | 'item' | 'list' | 'goal';
const THREAD = /^(reminder|item|list|goal):([A-Za-z0-9_.:-]{1,100})$/;
const THREAD_SCOPE: Record<ThreadKind, Scope> = { reminder: 'reminders', item: 'stock', list: 'lists', goal: 'goals' };

export const threadKey = (kind: ThreadKind, id: string) => `${kind}:${id}`;

export function parseThread(key: string): { kind: ThreadKind; id: string } | null {
  const m = THREAD.exec(key);
  return m ? { kind: m[1] as ThreadKind, id: m[2] } : null;
}

export const threadScope = (key: string): Scope | null => {
  const t = parseThread(key);
  return t ? THREAD_SCOPE[t.kind] : null;
};

/**
 * The owner, or a member whose scopes cover the thread. `hidden` holds the
 * `${owner}|${thread}` keys closed to members (a goal that isn't shared, a private stock item).
 */
export function canSeeThread(userId: string, ownerId: string, thread: string, shares: Pick<Share, 'owner_id' | 'member_id' | 'scopes'>[], hidden?: ReadonlySet<string>): boolean {
  if (userId === ownerId) return true;
  if (hidden?.has(`${ownerId}|${thread}`)) return false;
  const scope = threadScope(thread);
  return !!scope && shares.some((s) => s.owner_id === ownerId && s.member_id === userId && s.scopes.includes(scope));
}

/** In-app path of a thread. */
export const threadPath = (ownerId: string, thread: string, title?: string) =>
  `/thread/${encodeURIComponent(thread)}?owner=${ownerId}${title ? `&title=${encodeURIComponent(title)}` : ''}`;

/* ---------- Notifications for members ---------- */

const BASE = '';

/** Without what the owner keeps to themselves (public.item_visible): what a member's notifications are planned from. */
export const forMembers = <T extends { items: { private?: unknown }[] }>(d: T): T => ({ ...d, items: d.items.filter((i) => i.private !== true) });

/** A stock notification is about one item, named by its key (pushPlan.ts): it opens there. */
const pushPath = (owner: string, p: Push) => {
  const item = p.category === 'stock' ? /^([^:]+):(?:low|rx|open):/.exec(p.key)?.[1] : undefined;
  return item ? `${BASE}/item/${encodeURIComponent(item)}?owner=${owner}` : `${BASE}/circle/${owner}`;
};

/**
 * The owner's notifications that a member gets: only categories both granted
 * by the owner (scopes) and chosen by the member (notify), titled with the
 * owner's name, opening the owner's space (or the stock item), logged under their own key.
 */
export function memberPushes(pushes: Push[], share: Pick<Share, 'owner_id' | 'scopes' | 'notify'>, ownerName: string): Push[] {
  const wanted = share.notify.filter((n) => share.scopes.includes(n));
  return pushes
    .filter((p) => p.category && wanted.includes(p.category))
    .map((p) => ({
      ...p,
      key: `circle:${share.owner_id}:${p.key}`,
      title: `${ownerName} · ${p.title}`,
      url: pushPath(share.owner_id, p),
    }));
}

export type Message = {
  id: string;
  owner_id: string;
  thread: string;
  author_id: string;
  body: string;
  remind_at: string | null;
  created_at: string;
  photo?: boolean;
  /** When its author last changed the words (set by the server). */
  edited_at?: string | null;
  /** For everyone in the thread. */
  pinned?: boolean;
  important?: boolean;
};
export type Follow = { user_id: string; owner_id: string; thread: string };

export type MessagePushInput = {
  now: number;
  messages: Message[];
  follows: Follow[];
  shares: Pick<Share, 'owner_id' | 'member_id' | 'scopes'>[];
  /** user id → display name */
  names: Record<string, string>;
  /** `${owner}|${thread}` → the element's title */
  titles: Record<string, string>;
  /** user id → language of their devices */
  langs: Record<string, 'fr' | 'en'>;
  /** See canSeeThread. */
  hidden?: ReadonlySet<string>;
  /** user id → their quiet hours, in real time (epoch ms). */
  quiet?: Record<string, Quiet>;
};

/** A new message is announced if it is at most this old when the cron runs. */
export const NEW_MESSAGE_MS = 15 * 60_000;
/** How far in the future a new message's date may look. */
const CLOCK_SKEW_MS = 60_000;
/** A note's reminder still rings up to this late (missed cron runs). */
export const LATE_REMINDER_MS = 60 * 60_000;

const TEXT = {
  fr: { someone: "Quelqu’un", reminder: 'Rappel', element: 'Discussion', several: (n: number) => `${n} nouveaux messages`, overnight: 'Pendant vos heures calmes.', photo: 'Photo' },
  en: { someone: 'Someone', reminder: 'Reminder', element: 'Discussion', several: (n: number) => `${n} new messages`, overnight: 'During your quiet hours.', photo: 'Photo' },
};

const clip = (s: string, n = 180) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** A message's text in a notification: a photo is named, never sent. */
const said = (m: Message, tx: (typeof TEXT)['fr']) => clip(m.photo ? (m.body.trim() ? `📷 ${m.body}` : `📷 ${tx.photo}`) : m.body);

/**
 * Chat notifications due now: a new message goes to the thread's followers
 * except its author; a note whose reminder time has come goes to its author
 * and the followers. Only to people who can still see the thread.
 */
export function messagePushes(input: MessagePushInput): { userId: string; push: Push }[] {
  const out: { userId: string; push: Push }[] = [];
  const held = new Map<string, Push[]>();
  // Messages of someone's quiet hours wait for their end, then come as one.
  const heldFor = (userId: string, at: number): 'send' | 'wait' | 'together' => {
    const q = input.quiet?.[userId];
    if (!q || at < q.start) return 'send';
    if (q.on) return 'wait';
    return at < q.end ? 'together' : 'send';
  };
  for (const m of input.messages) {
    const followers = input.follows.filter((f) => f.owner_id === m.owner_id && f.thread === m.thread).map((f) => f.user_id);
    const url = `${BASE}${threadPath(m.owner_id, m.thread)}`;
    const title = input.titles[`${m.owner_id}|${m.thread}`];
    const send = (userId: string, push: (tx: (typeof TEXT)['fr']) => Omit<Push, 'url'>, together = false) => {
      if (!canSeeThread(userId, m.owner_id, m.thread, input.shares, input.hidden)) return;
      if (out.some((o) => o.userId === userId && o.push.key === push(TEXT.fr).key)) return;
      const tx = TEXT[input.langs[userId] ?? 'fr'];
      if (together) held.set(userId, [...(held.get(userId) ?? []), { ...push(tx), url }]);
      else out.push({ userId, push: { ...push(tx), url } });
    };

    const age = input.now - Date.parse(m.created_at);
    // Sent right after the insert, the database's clock can be a little ahead of ours.
    if (age >= -CLOCK_SKEW_MS) {
      for (const u of followers) {
        if (u === m.author_id) continue;
        const how = heldFor(u, Date.parse(m.created_at));
        if (how === 'wait' || (how === 'send' && age > NEW_MESSAGE_MS)) continue;
        if (how === 'together' && input.now - input.quiet![u].end > NEW_MESSAGE_MS) continue;
        send(u, (tx) => ({
          key: `msg:${m.id}`,
          title: `${input.names[m.author_id] ?? tx.someone} · ${title ?? tx.element}`,
          body: said(m, tx),
        }), how === 'together');
      }
    }

    const at = m.remind_at ? Date.parse(m.remind_at) : NaN;
    if (Number.isFinite(at) && at <= input.now && input.now - at <= LATE_REMINDER_MS) {
      for (const u of new Set([m.author_id, ...followers])) {
        send(u, (tx) => ({ key: `rem:${m.id}:${at}`, title: `${tx.reminder} · ${title ?? tx.element}`, body: said(m, tx) }));
      }
    }
  }
  for (const [userId, list] of held) {
    const tx = TEXT[input.langs[userId] ?? 'fr'];
    if (list.length === 1) out.push({ userId, push: list[0] });
    else out.push({ userId, push: { key: `msgs:${input.quiet![userId].end}`, title: tx.several(list.length), body: tx.overnight, url: `${BASE}/circle` } });
  }
  return out;
}

/* ---------- Timers that ran out ---------- */

/** A finished timer is announced if it ended at most this long ago when the cron runs (every minute). */
export const TIMER_PUSH_MS = 150_000;

const TIMER_TEXT = {
  fr: { ended: (t: string) => `⏱ ${t} terminé` },
  en: { ended: (t: string) => `⏱ ${t} finished` },
};

export type TimerPushInput = {
  now: number;
  /** Candidate steps with the account they belong to. */
  steps: { owner: string; id: string; goalId: string; title: string; kind?: string; done?: boolean; endsAt?: number }[];
  /** `${owner}|${goalId}` → the goal's title and whether it is shared. */
  goals: Record<string, { title: string; shared?: boolean }>;
  follows: Follow[];
  shares: Pick<Share, 'owner_id' | 'member_id' | 'scopes'>[];
  langs: Record<string, 'fr' | 'en'>;
  /** See MessagePushInput. Holds someone else's timer, never one's own. */
  quiet?: Record<string, Quiet>;
};

/**
 * "⏱ <step> terminé" for running timers that ran out in the last ~2 minutes and
 * are not done: to the goal's owner and to those who follow its chat thread
 * (members who still see the goal). Key `timer:<id>:<endsAt>`, once per timer.
 */
export function timerPushes(input: TimerPushInput): { userId: string; push: Push }[] {
  const out: { userId: string; push: Push }[] = [];
  for (const st of input.steps) {
    if (st.kind !== 'timer' || st.done || typeof st.endsAt !== 'number') continue;
    const late = input.now - st.endsAt;
    if (late < 0 || late > TIMER_PUSH_MS) continue;
    const goal = input.goals[`${st.owner}|${st.goalId}`];
    if (!goal) continue;
    const thread = threadKey('goal', st.goalId);
    const hidden = goal.shared ? undefined : new Set([`${st.owner}|${thread}`]);
    const users = new Set([st.owner, ...input.follows.filter((f) => f.owner_id === st.owner && f.thread === thread).map((f) => f.user_id)]);
    for (const userId of users) {
      if (!canSeeThread(userId, st.owner, thread, input.shares, hidden)) continue;
      if (userId !== st.owner && input.quiet?.[userId]?.on) continue;
      const tx = TIMER_TEXT[input.langs[userId] ?? 'fr'];
      out.push({
        userId,
        push: {
          key: `timer:${st.id}:${st.endsAt}`,
          title: tx.ended(st.title),
          body: goal.title,
          url: userId === st.owner ? `${BASE}/goals/${st.goalId}` : `${BASE}/circle/${st.owner}?goal=${st.goalId}`,
        },
      });
    }
  }
  return out;
}

/* ---------- Invites ---------- */

export const PASSWORD_MIN = 10;
export const NAME_MAX = 60;

export const inviteLink = (origin: string, code: string) => `${origin.replace(/\/+$/, '')}${BASE}/join?code=${encodeURIComponent(code)}`;

/** A code as the circle function makes it: 32 url-safe characters. */
export const isInviteCode = (code: unknown): code is string => typeof code === 'string' && /^[A-Za-z0-9_-]{32}$/.test(code);

export const validName = (name: string) => {
  const n = name.trim();
  return n.length >= 1 && n.length <= NAME_MAX;
};

export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 254;

/** The join form can be sent. */
export function canSignUp(f: { name: string; email: string; password: string }): boolean {
  return validName(f.name) && validEmail(f.email) && f.password.length >= PASSWORD_MIN && f.password.length <= 72;
}
