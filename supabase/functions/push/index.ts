// remeed push: every minute (pg_cron, with x-cron-secret) it sends each
// account the notifications due now; with a signed-in user's token it sends
// that user a test notification. The planning logic is lib/pushPlan.ts (with
// lib/goals.ts) and lib/circle.ts, copied into _shared/ by scripts/build-functions.sh before deploying.
// Besides each account's own notifications it sends: the owner's notifications
// to members of their circle who chose them (within what the owner shares),
// new chat messages to a thread's followers, and notes whose reminder time came.
// Relatives chosen on a reminder that insists are told when it stays undone, and what can wait is
// held during each person's quiet hours. The evening "close the day" and Sunday's "your week"
// (lib/dayPush.ts) go to the account's own devices only.
// Nothing is planned from the data of an account that has not agreed to online storage. Someone who
// only follows a relative still gets that relative's: it rests on the relative's consent.
// With {"message": id} or {"checkin": id} (and the secret) it sends that one's pushes at once.
// "Tout va bien ?" (lib/checkin.ts): questions, answers and calls for help between two linked people.
// A device the push service refuses is noted (refused_at), so that a silent phone can be told.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { alertPush, offsetMs, planAlerts, planPushes, planSettled, type Push, ringButtons, settledPush } from './_shared/pushPlan.ts';
import { actionSecret, endpointTag, signAction } from './_shared/actionToken.ts';
import { type Checkin, checkinButtons, checkinPushes, type CheckinPush, FRESH_MS } from './_shared/checkin.ts';
import { signCheckin } from './_shared/checkinToken.ts';
import { LOUD_TIMEOUT_MS, pushOnce } from './_shared/pushOnce.ts';
import { mayStoreAmong } from './_shared/mayStore.ts';
import { cleanDayPush, planDayPushes } from './_shared/dayPush.ts';
import { cleanRx } from './_shared/prescriptions.ts';
import { planRxPushes } from './_shared/rxPush.ts';
import { cleanDays } from './_shared/days.ts';
import { cleanAlerts, type Quiet, quietAt } from './_shared/quiet.ts';
import { usesPump } from './_shared/pump.ts';
import { openShares, tutorPush, type TutorNews } from './_shared/tutorPush.ts';
import { forMembers, memberPushes, type Message, messagePushes, LATE_REMINDER_MS, NEW_MESSAGE_MS, parseThread, type Share, TIMER_PUSH_MS, type TimerPushInput, timerPushes } from './_shared/circle.ts';

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string; lang: 'fr' | 'en'; /** Absent before 20270105000000_circle_reliable.sql. */ refused_at?: string | null };
type Rec = { store: string; id: string; data: Record<string, unknown> };

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const secret = actionSecret({ PUSH_ACTION_SECRET: Deno.env.get('PUSH_ACTION_SECRET'), SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') });

/**
 * "Fait" and "Plus tard" on one of the account's own rings, for this device: a token only this
 * device can use, once, for this ring (supabase/functions/reminder-action). Ids only, no health value.
 */
async function ringActions(sub: Sub, userId: string, p: Push) {
  const key = await secret;
  if (!p.act || !key) return {};
  const a = p.act;
  const token = await signAction(key, { u: userId, r: a.reminder, d: a.day, o: a.occurrence, t: a.at, s: await endpointTag(sub.endpoint), k: p.key }, Date.now());
  const b = ringButtons(sub.lang);
  return {
    actions: [
      { action: 'done', title: b.done },
      { action: 'later', title: b.later },
    ],
    act: { token, done: a.done, due: a.due },
  };
}

/** A question may be answered from its notification, and its phone says it arrived. */
async function checkinExtra(sub: Sub, p: CheckinPush) {
  if (p.loud) return { loud: true };
  const key = await secret;
  if (!p.question || !key) return {};
  return { actions: checkinButtons(sub.lang), check: { token: await signCheckin(key, { u: sub.user_id, q: p.question, endpoint: sub.endpoint }, Date.now()) } };
}

/** Whether the push service takes this device, written only when that changes. Never a reason to fail. */
async function noteRefusal(sub: Sub, refused: boolean) {
  if (!('refused_at' in sub) || !!sub.refused_at === refused) return;
  sub.refused_at = refused ? new Date().toISOString() : null;
  const { error } = await db.from('push_subscriptions').update({ refused_at: sub.refused_at }).eq('endpoint', sub.endpoint);
  if (error) console.error('refusal not noted', error.message);
}

/** `own`: the account's own ring, which may carry its buttons. Never a relative's copy of it. */
async function send(sub: Sub, p: CheckinPush, own = false): Promise<boolean> {
  try {
    const extra = own ? await ringActions(sub, sub.user_id, p).catch((e) => (console.error('ring actions', (e as Error).message), {})) : await checkinExtra(sub, p).catch((e) => (console.error('checkin token', (e as Error).message), {}));
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({ title: p.title, body: p.body, url: p.url, tag: p.key, ...extra }),
      { TTL: 3600, urgency: 'high', ...(p.loud ? { timeout: LOUD_TIMEOUT_MS } : {}) },
    );
    await noteRefusal(sub, false);
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    // The phone dropped this subscription (app removed, permission revoked).
    if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    // Refused for good, unlike too many at once, too large, or the service's own trouble.
    else if (status && status >= 400 && status < 500 && ![408, 413, 429].includes(status)) await noteRefusal(sub, true);
    console.error('push failed', status, (e as Error).message);
    return false;
  }
}

async function load(userId: string) {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const since = ago(2);
  const [rest, entries, insulin, moves, restocks, steps] = await Promise.all([
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).in('store', ['reminder', 'item', 'settings', 'goal']),
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'entry').gte('data->>at', since),
    // Older insulin doses only: stock usage is averaged over 14 days of the log.
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'entry').eq('data->>kind', 'insulin').gte('data->>at', ago(15)).lt('data->>at', since),
    // Newest first (a move's `at` is epoch ms, always 13 digits, so text order works).
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'move').order('data->>at', { ascending: false }).limit(1000),
    // Restocks further back than that: they start a low-stock episode.
    db.from('records').select('data').eq('user_id', userId).eq('deleted', false).eq('store', 'move').eq('data->>reason', 'restock').order('data->>at', { ascending: false }).limit(1000),
    // Goal steps with their reminder on, due from yesterday (any time zone) on.
    db.from('records').select('store,id,data').eq('user_id', userId).eq('deleted', false).eq('store', 'step').eq('data->>remind', 'true').gte('data->>due', ago(2).slice(0, 10)),
  ]);
  if (rest.error) throw rest.error;
  if (entries.error) throw entries.error;
  if (insulin.error) throw insulin.error;
  if (moves.error) throw moves.error;
  if (restocks.error) throw restocks.error;
  if (steps.error) throw steps.error;
  const all = [rest, entries, insulin, moves, steps].flatMap((r) => r.data as Rec[]);
  const of = (store: string) => all.filter((r) => r.store === store).map((r) => r.data);
  return {
    reminders: of('reminder'),
    items: of('item'),
    entries: of('entry'),
    moves: of('move'),
    restocks: restocks.data.map((r) => r.data),
    goals: of('goal'),
    steps: of('step'),
    settings: all.find((r) => r.store === 'settings' && r.id === 'diabetes')?.data,
    carelink: all.find((r) => r.store === 'settings' && r.id === 'carelink')?.data,
    alerts: cleanAlerts(all.find((r) => r.store === 'settings' && r.id === 'alerts')?.data),
    days: cleanDays(all.find((r) => r.store === 'settings' && r.id === 'days')?.data),
    dayPush: cleanDayPush(all.find((r) => r.store === 'settings' && r.id === 'day-push')?.data),
    prescriptions: cleanRx(all.find((r) => r.store === 'settings' && r.id === 'prescriptions')?.data),
  };
}

type Loaded = Awaited<ReturnType<typeof load>>;

/** Logs the push once for this user (push_log's primary key), then sends it to each device. A call for help that none took is left for the next minute's run. */
async function sendOnce(userId: string, subs: Sub[], p: CheckinPush, own = false): Promise<number> {
  return pushOnce(subs, !!p.loud, {
    claim: async () => !(await db.from('push_log').insert({ user_id: userId, key: p.key })).error,
    release: async () => {
      const free = () => db.from('push_log').delete().eq('user_id', userId).eq('key', p.key);
      const { error } = await free();
      if (error && (await free()).error) console.error('call for help not left for another try', error.message);
    },
    send: (s) => send(s, p, own && s.user_id === userId),
  });
}

/**
 * Without the shares of tutors that are over (the child is 18, or it is closed): this function reads `shares`
 * without the rules that say so. Before 20270106000000_tutors.sql there are none. Unreadable: throws, nobody is told.
 */
async function open<T extends { owner_id: string; member_id: string }>(shares: T[]): Promise<T[]> {
  if (!shares.length) return shares;
  const { data, error } = await db.rpc('ended_shares');
  if (error && error.code !== 'PGRST202') throw error;
  return openShares(shares, (data ?? []) as { owner_id: string; member_id: string }[]);
}

/** What happened around a Meedling (a new tutor, a phone opened…), to them and to each tutor, at once whatever the hour. */
async function scanTutors(byUser: Map<string, Sub[]>) {
  const { data, error } = await db.rpc('tutor_news_due');
  if (error) {
    if (error.code === 'PGRST202') return 0;
    throw error;
  }
  let sent = 0;
  for (const n of (data ?? []) as TutorNews[]) {
    const subs = byUser.get(n.user_id);
    if (subs) sent += await sendOnce(n.user_id, subs, tutorPush(n, subs[0].lang));
  }
  return sent;
}

async function names(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data, error } = await db.from('profiles').select('user_id,name').in('user_id', [...new Set(ids)]);
  if (error) throw error;
  return Object.fromEntries((data as { user_id: string; name: string }[]).map((p) => [p.user_id, p.name]));
}

/** Each person's quiet hours, now, in real time. Unreadable: none, so nothing is held by mistake. */
async function quietOf(byUser: Map<string, Sub[]>): Promise<Record<string, Quiet>> {
  const { data, error } = await db.from('records').select('user_id,data').eq('store', 'settings').eq('id', 'alerts').eq('deleted', false).in('user_id', [...byUser.keys()]);
  if (error) {
    console.error('quiet hours unreadable', error.message);
    return {};
  }
  const out: Record<string, Quiet> = {};
  for (const r of data as { user_id: string; data: unknown }[]) {
    const now = Date.now();
    const ahead = offsetMs(byUser.get(r.user_id)![0].tz, now);
    const q = quietAt(cleanAlerts(r.data), now + ahead);
    if (q) out[r.user_id] = { on: q.on, start: q.start - ahead, end: q.end - ahead };
  }
  return out;
}

function bySubscriber(subs: Sub[]) {
  const byUser = new Map<string, Sub[]>();
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  return byUser;
}

async function scan() {
  const { data, error } = await db.from('push_subscriptions').select('*');
  if (error) throw error;
  const byUser = bySubscriber(data as Sub[]);
  const cache = new Map<string, Promise<Loaded>>();
  const dataOf = (userId: string) => {
    if (!cache.has(userId)) cache.set(userId, load(userId));
    return cache.get(userId)!;
  };
  const may = await mayStoreAmong(db, [...byUser.keys()]);
  let sent = 0;
  for (const [userId, subs] of byUser) {
    if (!may.has(userId)) continue;
    const d = await dataOf(userId);
    // deno-lint-ignore no-explicit-any
    const pushes = planPushes({ now: Date.now(), tz: subs[0].tz, lang: subs[0].lang, ...(d as any) });
    for (const p of pushes) sent += await sendOnce(userId, subs, p, true);
    // The day and the week: the person's own, never a relative's.
    try {
      // deno-lint-ignore no-explicit-any
      const day = planDayPushes({ now: Date.now(), tz: subs[0].tz, lang: subs[0].lang, prefs: d.dayPush, days: d.days, reminders: d.reminders as any, entries: d.entries as any, alerts: d.alerts });
      for (const p of day) sent += await sendOnce(userId, subs, p);
    } catch (e) {
      console.error('day pushes failed', e);
    }
    // The pharmacy trip: the person's own too.
    try {
      // deno-lint-ignore no-explicit-any
      const rx = planRxPushes({ now: Date.now(), tz: subs[0].tz, lang: subs[0].lang, list: d.prescriptions, items: d.items as any, entries: d.entries as any, moves: d.moves as any, alerts: d.alerts });
      for (const p of rx) sent += await sendOnce(userId, subs, p);
    } catch (e) {
      console.error('prescription pushes failed', e);
    }
  }
  const quiet = await quietOf(byUser);
  // The circle never stops an account's own notifications.
  try {
    sent += await scanAlerts(byUser, dataOf);
  } catch (e) {
    console.error('alerts failed', e);
  }
  try {
    sent += await scanCircle(byUser, dataOf, quiet);
  } catch (e) {
    console.error('circle pushes failed', e);
  }
  try {
    sent += await scanMessages(quiet);
  } catch (e) {
    console.error('message pushes failed', e);
  }
  try {
    sent += await scanCheckins(quiet);
  } catch (e) {
    console.error('checkin pushes failed', e);
  }
  try {
    sent += await scanTimers(byUser, quiet);
  } catch (e) {
    console.error('timer pushes failed', e);
  }
  try {
    sent += await scanTutors(byUser);
  } catch (e) {
    console.error('tutor pushes failed', e);
  }
  return sent;
}

/** Reminders left undone, to the relatives their owner chose, who must still be in the circle with this shared. Never held. */
async function scanAlerts(byUser: Map<string, Sub[]>, dataOf: (id: string) => Promise<Loaded>) {
  // Not only among people with notifications on: a phone lost or switched off is when this matters.
  const { data: rows, error } = await db.from('records').select('user_id').eq('store', 'reminder').eq('deleted', false).eq('data->>insist', 'true').not('data->alert', 'is', null);
  if (error) throw error;
  const owners = [...(await mayStoreAmong(db, (rows as { user_id: string }[]).map((r) => r.user_id)))];
  if (!owners.length) return 0;
  const { data, error: e2 } = await db.from('shares').select('owner_id,member_id,role,scopes,notify').in('owner_id', owners);
  if (e2) throw e2;
  const shares = (await open(data as Share[])).filter((s) => byUser.has(s.member_id));
  if (!shares.length) return 0;
  const who = await names(shares.map((s) => s.owner_id));
  const { data: log, error: e3 } = await db.from('push_log').select('user_id,key').in('user_id', [...new Set(shares.map((s) => s.member_id))]).like('key', 'circle:%:undone:%').gte('sent_at', new Date(Date.now() - 86_400_000).toISOString());
  // The alerts themselves still go without it.
  if (e3) console.error('told failed', e3.message);
  const told = new Set((log ?? []).map((l: { user_id: string; key: string }) => `${l.user_id}|${l.key}`));
  let sent = 0;
  for (const owner of new Set(shares.map((s) => s.owner_id))) {
    const mine = shares.filter((s) => s.owner_id === owner);
    const d = await dataOf(owner);
    const tz = byUser.get(owner)?.[0].tz ?? byUser.get(mine[0].member_id)![0].tz;
    // deno-lint-ignore no-explicit-any
    const input = { now: Date.now(), tz, ...(d as any) };
    for (const a of planAlerts(input)) {
      for (const s of mine) {
        if (!a.to.includes(s.member_id) || !s.scopes.includes(a.scope)) continue;
        const subs = byUser.get(s.member_id)!;
        sent += await sendOnce(s.member_id, subs, alertPush(a, { id: owner, name: who[owner] ?? 'remeed' }, subs[0].lang, usesPump(input)));
      }
    }
    for (const a of planSettled(input)) {
      for (const s of mine) {
        if (!a.to.includes(s.member_id) || !s.scopes.includes(a.scope)) continue;
        const subs = byUser.get(s.member_id)!;
        const from = { id: owner, name: who[owner] ?? 'remeed' };
        const pump = usesPump(input);
        // Only to someone who was told it was missing.
        if (!told.has(`${s.member_id}|${alertPush(a, from, subs[0].lang, pump).key}`)) continue;
        sent += await sendOnce(s.member_id, subs, settledPush(a, from, subs[0].lang, pump));
      }
    }
  }
  return sent;
}

/** Timer steps that ran out in the last minutes, to their owner and the followers of the goal's chat. */
async function scanTimers(byUser: Map<string, Sub[]>, quiet: Record<string, Quiet>) {
  const now = Date.now();
  // endsAt is epoch ms, always 13 digits: text order is numeric order.
  const { data, error } = await db
    .from('records')
    .select('user_id,id,data')
    .eq('store', 'step')
    .eq('deleted', false)
    .eq('data->>kind', 'timer')
    .gte('data->>endsAt', String(now - TIMER_PUSH_MS))
    .lte('data->>endsAt', String(now));
  if (error) throw error;
  const may = await mayStoreAmong(db, (data as { user_id: string }[]).map((r) => r.user_id));
  const steps = (data as { user_id: string; id: string; data: { goalId: string; title: string; kind?: string; done?: boolean; endsAt?: number } }[])
    .filter((r) => r.data.done !== true && may.has(r.user_id))
    .map((r) => ({ owner: r.user_id, id: r.id, goalId: r.data.goalId, title: r.data.title, kind: r.data.kind, done: r.data.done, endsAt: r.data.endsAt }));
  if (!steps.length) return 0;

  const owners = [...new Set(steps.map((s) => s.owner))];
  const [goalRows, follows, shares] = await Promise.all([
    db.from('records').select('user_id,id,data').eq('store', 'goal').eq('deleted', false).in('user_id', owners).in('id', [...new Set(steps.map((s) => s.goalId))]),
    db.from('thread_follows').select('user_id,owner_id,thread').in('owner_id', owners),
    db.from('shares').select('owner_id,member_id,scopes').in('owner_id', owners),
  ]);
  if (goalRows.error) throw goalRows.error;
  if (follows.error) throw follows.error;
  if (shares.error) throw shares.error;
  const goals: TimerPushInput['goals'] = {};
  for (const g of goalRows.data as { user_id: string; id: string; data: { title: string; shared?: boolean; archived?: boolean } }[]) {
    goals[`${g.user_id}|${g.id}`] = { title: g.data.title, shared: g.data.shared };
  }
  // Members' subscriptions are not in `byUser` unless they have devices there: it holds every subscriber.
  const langs: Record<string, 'fr' | 'en'> = {};
  for (const [u, subs] of byUser) langs[u] = subs[0].lang;
  const out = timerPushes({ now, steps, goals, follows: follows.data as TimerPushInput['follows'], shares: await open(shares.data as TimerPushInput['shares']), langs, quiet });
  let sent = 0;
  for (const { userId, push } of out) {
    const subs = byUser.get(userId);
    if (subs) sent += await sendOnce(userId, subs, push);
  }
  return sent;
}

/** The owner's notifications, for members who chose them, in the member's time zone and language. */
async function scanCircle(byUser: Map<string, Sub[]>, dataOf: (id: string) => Promise<Loaded>, quiet: Record<string, Quiet>) {
  const { data, error } = await db.from('shares').select('owner_id,member_id,role,scopes,notify').neq('notify', '{}');
  if (error) throw error;
  const wanted = (await open(data as Share[])).filter((s) => byUser.has(s.member_id) && s.notify.some((n) => s.scopes.includes(n)));
  const may = await mayStoreAmong(db, wanted.map((s) => s.owner_id));
  const shares = wanted.filter((s) => may.has(s.owner_id));
  if (!shares.length) return 0;
  const who = await names(shares.map((s) => s.owner_id));
  let sent = 0;
  for (const share of shares) {
    const subs = byUser.get(share.member_id)!;
    // An item its owner keeps to themselves is none of the circle's business.
    const d = forMembers(await dataOf(share.owner_id));
    // deno-lint-ignore no-explicit-any
    const all = planPushes({ now: Date.now(), tz: subs[0].tz, lang: subs[0].lang, ...(d as any), alerts: null });
    // In the member's quiet hours only a low to recheck gets through; the rest comes after, if it still matters.
    const pushes = quiet[share.member_id]?.on ? all.filter((p) => p.key.startsWith('recheck:')) : all;
    for (const p of memberPushes(pushes, share, who[share.owner_id] ?? 'remeed')) sent += await sendOnce(share.member_id, subs, p);
  }
  return sent;
}

const STORE_OF = { reminder: 'reminder', item: 'item', list: 'list', goal: 'goal' } as const;

/** The threads closed to members: a goal that isn't shared, a stock item its owner keeps (mirrors public.thread_visible). */
async function closedThreads(messages: Message[]): Promise<Set<string>> {
  const hidden = new Set<string>();
  for (const key of new Set(messages.map((m) => `${m.owner_id}|${m.thread}`))) {
    const [owner, thread] = key.split('|');
    const t = parseThread(thread);
    if (t?.kind === 'item') {
      // A deleted one says so too.
      const { data, error } = await db.from('records').select('data').eq('user_id', owner).eq('store', 'item').eq('id', t.id).maybeSingle();
      if (error || (data?.data as { private?: boolean } | null)?.private === true) hidden.add(key);
    }
    if (t?.kind !== 'goal') continue;
    const { data, error } = await db.from('records').select('data').eq('user_id', owner).eq('store', 'goal').eq('id', t.id).eq('deleted', false).maybeSingle();
    if (error || (data?.data as { shared?: boolean } | null)?.shared !== true) hidden.add(key);
  }
  return hidden;
}

const MESSAGE_COLS = 'id,owner_id,thread,author_id,body,remind_at,created_at,photo';

/** New chat messages to followers, and notes whose reminder time came. */
async function scanMessages(quiet: Record<string, Quiet>) {
  const now = Date.now();
  // Quiet hours that just ended: their messages too.
  const since = Math.min(now, ...Object.values(quiet).filter((q) => !q.on && now - q.end <= NEW_MESSAGE_MS).map((q) => q.start)) - NEW_MESSAGE_MS;
  const [fresh, due] = await Promise.all([
    db.from('messages').select(MESSAGE_COLS).gte('created_at', new Date(since).toISOString()),
    db.from('messages').select(MESSAGE_COLS).lte('remind_at', new Date(now).toISOString()).gte('remind_at', new Date(now - LATE_REMINDER_MS).toISOString()),
  ]);
  if (fresh.error) throw fresh.error;
  if (due.error) throw due.error;
  return deliver([...new Map([...(fresh.data as Message[]), ...(due.data as Message[])].map((m) => [m.id, m])).values()]);
}

/** One message, as soon as it is written (trigger messages_after_insert). The cron above is the backup. */
async function sendMessageNow(id: string) {
  const { data, error } = await db.from('messages').select(MESSAGE_COLS).eq('id', id);
  if (error) throw error;
  return deliver(data as Message[]);
}

/** Sends what is due for these messages. push_log keys make a second pass send nothing. */
async function deliver(all: Message[]) {
  const may = await mayStoreAmong(db, all.map((m) => m.owner_id));
  const messages = all.filter((m) => may.has(m.owner_id));
  if (!messages.length) return 0;
  const owners = [...new Set(messages.map((m) => m.owner_id))];
  const [follows, shares] = await Promise.all([
    db.from('thread_follows').select('user_id,owner_id,thread').in('owner_id', owners),
    db.from('shares').select('owner_id,member_id,scopes').in('owner_id', owners),
  ]);
  if (follows.error) throw follows.error;
  if (shares.error) throw shares.error;

  const people = [...new Set([...(follows.data as { user_id: string }[]).map((f) => f.user_id), ...messages.map((m) => m.author_id)])];
  const { data: rows, error } = await db.from('push_subscriptions').select('*').in('user_id', people);
  if (error) throw error;
  const byUser = bySubscriber(rows as Sub[]);
  if (!byUser.size) return 0;

  // Each element's title, from the owner's records.
  const titles: Record<string, string> = {};
  for (const key of new Set(messages.map((m) => `${m.owner_id}|${m.thread}`))) {
    const [owner, thread] = key.split('|');
    const t = parseThread(thread);
    if (!t) continue;
    const { data: row } = await db.from('records').select('data').eq('user_id', owner).eq('store', STORE_OF[t.kind]).eq('id', t.id).maybeSingle();
    const d = (row?.data ?? {}) as { title?: string; name?: string };
    const title = d.title || d.name;
    if (title) titles[key] = title;
  }
  const langs: Record<string, 'fr' | 'en'> = {};
  for (const [u, subs] of byUser) langs[u] = subs[0].lang;

  const out = messagePushes({
    now: Date.now(),
    messages,
    follows: follows.data as { user_id: string; owner_id: string; thread: string }[],
    shares: await open(shares.data as Share[]),
    names: await names(messages.map((m) => m.author_id)),
    titles,
    langs,
    hidden: await closedThreads(messages),
    quiet: await quietOf(byUser),
  });
  let sent = 0;
  for (const { userId, push } of out) {
    const subs = byUser.get(userId);
    if (subs) sent += await sendOnce(userId, subs, push);
  }
  return sent;
}

/* ---------- "Tout va bien ?" ---------- */

/** What the trigger's calls may have missed, and what quiet hours held. */
async function scanCheckins(quiet: Record<string, Quiet>) {
  const now = Date.now();
  const since = new Date(Math.min(now - 60 * 60_000, ...Object.values(quiet).filter((q) => !q.on && now - q.end <= FRESH_MS).map((q) => q.start))).toISOString();
  const { data, error } = await db.from('checkins').select('*').or(`asked_at.gte.${since},answered_at.gte.${since}`);
  // The database without it yet.
  if (error?.code === 'PGRST205' || error?.code === '42P01') return 0;
  if (error) throw error;
  return deliverCheckins(data as Checkin[]);
}

async function sendCheckinNow(id: string) {
  const { data, error } = await db.from('checkins').select('*').eq('id', id);
  if (error) throw error;
  return deliverCheckins(data as Checkin[]);
}

/** The rows go with the share between the two people: one that is here is between linked people. */
async function deliverCheckins(all: Checkin[]) {
  if (!all.length) return 0;
  // What someone says of themselves rests on their consent; being asked doesn't.
  const may = await mayStoreAmong(db, all.map((c) => c.person_id));
  const rows = all.filter((c) => !c.state || may.has(c.person_id));
  const people = [...new Set(rows.flatMap((c) => [c.person_id, c.other_id]))];
  if (!people.length) return 0;
  const [subs, mutes, who] = await Promise.all([
    db.from('push_subscriptions').select('*').in('user_id', people),
    db.from('checkin_mutes').select('user_id,other_id').in('user_id', people),
    names(people),
  ]);
  if (subs.error) throw subs.error;
  if (mutes.error) throw mutes.error;
  const byUser = bySubscriber(subs.data as Sub[]);
  if (!byUser.size) return 0;
  const langs: Record<string, 'fr' | 'en'> = {};
  for (const [u, s] of byUser) langs[u] = s[0].lang;
  const muted = new Set((mutes.data as { user_id: string; other_id: string }[]).map((m) => `${m.user_id}|${m.other_id}`));
  // All at once: nobody waits behind someone else's slow device.
  const pushes = checkinPushes({ now: Date.now(), rows, names: who, langs, quiet: await quietOf(byUser), muted });
  const sent = await Promise.all(pushes.map(({ userId, push }) => (byUser.has(userId) ? sendOnce(userId, byUser.get(userId)!, push) : 0)));
  return sent.reduce((a, b) => a + b, 0);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const secret = Deno.env.get('PUSH_CRON_SECRET');
    if (secret && req.headers.get('x-cron-secret') === secret) {
      const body = (await req.json().catch(() => null)) as { message?: unknown; checkin?: unknown } | null;
      if (typeof body?.message === 'string') return json({ sent: await sendMessageNow(body.message) });
      if (typeof body?.checkin === 'string') return json({ sent: await sendCheckinNow(body.checkin) });
      return json({ sent: await scan() });
    }

    // A test from the app: send one notification to the caller's own devices.
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    const { data } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    const { data: subs, error } = await db.from('push_subscriptions').select('*').eq('user_id', data.user.id);
    if (error) throw error;
    let sent = 0;
    for (const s of subs as Sub[]) {
      const fr = s.lang !== 'en';
      const ok = await send(s, {
        key: `test:${Date.now()}`,
        title: 'remeed',
        body: fr ? 'Les notifications marchent sur cet appareil.' : 'Notifications work on this device.',
        url: '/',
      });
      if (ok) sent++;
    }
    return json({ sent, devices: subs.length });
  } catch (e) {
    console.error(e);
    return json({ error: 'server' }, 500);
  }
});
