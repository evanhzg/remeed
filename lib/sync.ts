import { eraseRxPhotos } from './rxPhotos';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { cleanAccountPrefs } from './accountPrefs';
import { applyPrefs, readPrefs } from './accountPrefsStore';
import { cleanCare, type Track } from './care';
import { useCare } from './careStore';
import { cleanDayPush } from './dayPush';
import { cleanDays, mergeDays } from './days';
import { useDays } from './daysStore';
import { refreshDesign, saveExtra, saveLook, useDesignStore } from './designStore';
import { cleanExtra, cleanLook, DESIGN_KEY, parseSaved } from './look';
import { cleanLayout } from './todayLayout';
import { useTodayStore } from './todayStore';
import { useAlertsStore } from './alertsStore';
import { useLearnStore } from './learnStore';
import { cleanRx } from './prescriptions';
import { useRx } from './rxStore';
import { cleanVisits } from './visits';
import { useVisits } from './visitsStore';
import { cleanEmergency } from './emergency';
import { useEmergency } from './emergencyStore';
import { cleanPeople } from './people';
import { cardsOnPeople, cleanCards } from './peopleCards';
import { usePeopleCards } from './peopleCardsStore';
import { mergePeopleIn, retagAll, usePeople } from './peopleStore';
import { cleanCosts } from './costs';
import { useCosts } from './costsStore';
import { cleanOpened } from './pieces';
import { cleanPouches } from './pouches';
import { usePouches } from './pouchesStore';
import { cleanModes } from './modes';
import { useModes } from './modesStore';
import { cleanLearn } from './reminderLearn';
import { cleanAlerts } from './quiet';
import { cleanPrefs } from './widgetPrefs';
import { useWidgetStore } from './widgetStore';
import { KEEP_DAYS, mergeReadings, type Reading } from './cgm';
import { useCgm } from './cgmStore';
import { useDiabetes } from './diabetesStore';
import { answered, forgetAccount, signedIn, signedOut, withoutHeld } from './guestNotes';
import { loadGuestNotes, saveGuestNotes, useGuestQuestion } from './guestNotesStore';
import { useGoals } from './goalsStore';
import { useLists } from './listsStore';
import { cleanMeeds } from './meeds';
import { mergeMeeds, mergePieces, syncMeeds, useMeeds } from './meedsStore';
import { useMeals } from './mealsStore';
import type { Pack } from './packs';
import { useReminders } from './remindersStore';
import { useNavPrefs } from './navPrefsStore';
import { THEME_KEY, usePrefs, validTheme } from './prefs';
import { useStore } from './store';
import { useWriting } from './writingPrefs';
import type { CarelinkStatus } from './carelinkParse';
import { afterWithdrawal, answerOf } from './consent';
import { askConsent, eraseOnline, forgetConsent, knownAnswer, recallConsent } from './consentStore';
import { heldByOther, personalKeys } from './localData';
import { closeOutbox, unsentMessages } from './outboxStore';
import { disablePush, dropPushIfGone } from './push';
import { SUPABASE_URL, supabase } from './supabase';
import { followDisk, oneTab } from './tabs';
import { forgetTutors } from './tutorStore';
import { applyToList, type Base, type Change, type ItemPush, missingHere, type Known, keyOf, type LocalMap, planItems, planPull, planPush, type Row, settleItems, type Store } from './syncCore';
import { forgetShared, forgetSharedCopy } from './sharedLists';

// Two-way sync of the local stores with public.records. Runs after a change,
// when the app comes back to the front, and every few minutes; offline it
// simply fails and tries again later. The phone keeps working without it.
// Nothing is read or sent before the person agreed to online storage (lib/consent.ts).

/** Under the backup prefix: a restored backup brings its sync state along, and "erase" resets it. */
const META_KEY = 'remeed-sync';
const PAGE = 500;
/** Re-read this much before the cursor, for rows committed slightly out of order. */
const OVERLAP_MS = 2 * 60_000;
/** Bumped when the app learns new stores: one full re-pull. */
const META_V = 23;

/** `w`: the last "no" to online storage this state takes into account (lib/consent.ts afterWithdrawal). */
type Meta = { userId: string; cursor: string | null; known: Known; /** Stock items as last seen on the server, to merge changes made on both sides. */ base?: Base; lastSync?: string; v?: number; w?: string | null };
/** Someone else changing the same item between our read and our write: read it again, at most this many times. */
const ITEM_TURNS = 3;
const COLS = 'store,id,data,deleted,updated_at,synced_at';

/**
 * 'other': signed in, but the device holds another account's data. Nothing is sent or read until the person chooses.
 * 'consent': signed in, without agreement to online storage (refused, or not answered). Nothing is sent or read; the app works on the device.
 */
export type SyncState = { status: 'off' | 'idle' | 'syncing' | 'error' | 'other' | 'consent'; email?: string; lastSync?: string; error?: string };
export const useSync = create<SyncState>(() => ({ status: 'off' }));
/** For what needs the account's online copy: signed out, signed in but kept on the device, or there. */
export const useOnline = () => useSync((s) => (s.status === 'off' ? 'off' : s.status === 'consent' ? 'local' : 'on'));

/* ---------- Local stores <-> records ---------- */

type Rec = { id: string };
const byId = <T extends Rec>(list: T[], store: Store, out: LocalMap) => {
  for (const x of list) out[keyOf(store, x.id)] = x;
};

function readLocal(): LocalMap {
  const out: LocalMap = {};
  const s = useStore.getState();
  byId(s.items, 'item', out);
  byId(s.moves, 'move', out);
  // Only once a pack was saved, so an empty device never replaces the account's list.
  if (s.packs) out[keyOf('settings', 'packs')] = { list: s.packs };
  const d = useDiabetes.getState();
  byId(d.entries, 'entry', out);
  out[keyOf('settings', 'diabetes')] = d.settings;
  out[keyOf('settings', 'bolus')] = d.bolus;
  const r = useReminders.getState();
  byId(r.reminders, 'reminder', out);
  out[keyOf('settings', 'reminders-dismissed')] = { list: r.dismissed };
  const m = useMeals.getState();
  byId(m.foods, 'food', out);
  byId(m.meals, 'meal', out);
  const l = useLists.getState();
  byId(l.lists, 'list', out);
  byId(l.entries, 'listItem', out);
  const g = useGoals.getState();
  byId(g.goals, 'goal', out);
  byId(g.steps, 'step', out);
  const ca = useCare.getState();
  byId(ca.tracks, 'track', out);
  // Only once something was chosen, so a new device never replaces the account's answer.
  if (ca.care) out[keyOf('settings', 'care')] = ca.care;
  const wi = useWidgetStore.getState().prefs;
  if (wi) out[keyOf('settings', 'widget')] = wi;
  const al = useAlertsStore.getState().prefs;
  if (al) out[keyOf('settings', 'alerts')] = al;
  // Reminders that learn: the offers declined. Only once one was, so a new device never replaces the account's.
  const learn = useLearnStore.getState().prefs;
  if (learn) out[keyOf('settings', 'learn')] = learn;
  const rx = useRx.getState().list;
  if (rx) out[keyOf('settings', 'prescriptions')] = { list: rx };
  const { visits } = useVisits.getState();
  if (visits) out[keyOf('settings', 'visits')] = { visits };
  const { card } = useEmergency.getState();
  if (card) out[keyOf('settings', 'emergency')] = card;
  // Only once someone was added or the main person named, so a new device never replaces the account's.
  const { people } = usePeople.getState();
  if (people) out[keyOf('settings', 'people')] = people;
  const { cards } = usePeopleCards.getState();
  if (Object.keys(cards).length) out[keyOf('settings', 'people-cards')] = cards;
  const { modes } = useModes.getState();
  if (modes) out[keyOf('settings', 'modes')] = modes;
  const { costs } = useCosts.getState();
  if (costs) out[keyOf('settings', 'costs')] = { costs };
  // Only once one was made, so an empty device never replaces the account's.
  const { pouches } = usePouches.getState();
  if (pouches) out[keyOf('settings', 'pouches')] = { list: pouches };
  const td = useTodayStore.getState().layout;
  if (td) out[keyOf('settings', 'today')] = td;
  const { look, extra } = useDesignStore.getState();
  if (look) out[keyOf('settings', 'look')] = look;
  if (extra) out[keyOf('settings', 'look-extra')] = extra;
  const { meeds, pieces } = useMeeds.getState();
  if (meeds.spent.length || meeds.folded || Object.keys(meeds.kept).length) out[keyOf('settings', 'meeds')] = meeds;
  if (pieces.length) out[keyOf('settings', 'meeds-pieces')] = { list: pieces };
  // A device that never synced it holds defaults: the account's choices win (syncCore planPull).
  out[keyOf('settings', 'prefs')] = readPrefs();
  // Only once there is something: a new device never replaces the account's days or choice.
  const dy = useDays.getState();
  if (dy.days) out[keyOf('settings', 'days')] = dy.days;
  if (dy.push) out[keyOf('settings', 'day-push')] = dy.push;
  // Written by the carelink function only; listed so its updates apply.
  const cl = useCgm.getState().status;
  if (cl) out[keyOf('settings', 'carelink')] = cl;
  return out;
}

let applying = false;

function applyChanges(changes: Change[]) {
  if (!changes.length) return;
  const of = (store: Store) => changes.filter((c) => c.store === store);
  const setting = (id: string) => changes.find((c) => c.store === 'settings' && c.id === id && c.value !== undefined)?.value;
  const newest = <T extends { at: string | number }>(list: T[]) => [...list].sort((a, b) => +new Date(b.at) - +new Date(a.at));
  applying = true;
  try {
    const s = useStore.getState();
    const packs = setting('packs') as { list?: Pack[] } | undefined;
    if (of('item').length || of('move').length || packs?.list) {
      useStore.setState({
        items: applyToList(s.items, of('item')),
        moves: newest(applyToList(s.moves, of('move'), true)),
        ...(packs?.list ? { packs: packs.list } : {}),
      });
    }
    const d = useDiabetes.getState();
    const ds = setting('diabetes');
    const bs = setting('bolus');
    if (of('entry').length || ds || bs) {
      useDiabetes.setState({
        entries: of('entry').length ? newest(applyToList(d.entries, of('entry'), true)) : d.entries,
        ...(ds ? { settings: { ...d.settings, ...(ds as object) } } : {}),
        ...(bs ? { bolus: { ...d.bolus, ...(bs as object) } } : {}),
      });
    }
    const r = useReminders.getState();
    const dismissed = setting('reminders-dismissed') as { list?: string[] } | undefined;
    if (of('reminder').length || dismissed) {
      useReminders.setState({
        reminders: applyToList(r.reminders, of('reminder')),
        ...(dismissed?.list ? { dismissed: dismissed.list } : {}),
      });
    }
    const m = useMeals.getState();
    if (of('food').length || of('meal').length) {
      useMeals.setState({ foods: applyToList(m.foods, of('food')), meals: applyToList(m.meals, of('meal')) });
    }
    if (of('list').length || of('listItem').length) {
      const l = useLists.getState();
      useLists.setState({ lists: applyToList(l.lists, of('list')), entries: applyToList(l.entries, of('listItem')) });
    }
    if (of('goal').length || of('step').length) {
      const g = useGoals.getState();
      useGoals.setState({ goals: applyToList(g.goals, of('goal')), steps: applyToList(g.steps, of('step')) });
    }
    const care = cleanCare(setting('care'));
    if (of('track').length || care) {
      const ca = useCare.getState();
      useCare.setState({
        tracks: (applyToList(ca.tracks, of('track'), true) as Track[]).sort((a, b) => b.at.localeCompare(a.at)),
        ...(care ? { care } : {}),
      });
    }
    const widget = cleanPrefs(setting('widget'));
    if (widget) useWidgetStore.setState({ prefs: widget });
    const alerts = cleanAlerts(setting('alerts'));
    if (alerts) useAlertsStore.setState({ prefs: alerts });
    const learn = cleanLearn(setting('learn'));
    if (learn) useLearnStore.setState({ prefs: learn });
    const rx = cleanRx(setting('prescriptions'));
    if (rx) useRx.setState({ list: rx });
    const visits = cleanVisits(setting('visits'));
    if (visits) useVisits.setState({ visits });
    const card = cleanEmergency(setting('emergency'));
    if (card) useEmergency.setState({ card });
    const modes = cleanModes(setting('modes'));
    if (modes) useModes.setState({ modes });
    const costs = cleanCosts((setting('costs') as { costs?: unknown } | undefined)?.costs);
    if (costs) useCosts.setState({ costs });
    const pouches = cleanPouches((setting('pouches') as { list?: unknown } | undefined)?.list);
    if (pouches) usePouches.setState({ pouches });
    const layout = cleanLayout(setting('today'));
    if (layout) useTodayStore.setState({ layout });
    const look = cleanLook(setting('look'));
    if (look) void saveLook(look);
    const extra = cleanExtra(setting('look-extra'));
    if (extra) void saveExtra(extra);
    const days = cleanDays(setting('days'));
    const dayPush = cleanDayPush(setting('day-push'));
    if (days || dayPush) {
      const dy = useDays.getState();
      useDays.setState({ ...(days ? { days: mergeDays(dy.days, days) } : {}), ...(dayPush ? { push: dayPush } : {}) });
    }
    const prefs = cleanAccountPrefs(setting('prefs'));
    if (prefs) applyPrefs(prefs);
    const cl = changes.find((c) => c.store === 'settings' && c.id === 'carelink');
    if (cl) useCgm.setState({ status: (cl.value as CarelinkStatus | undefined) ?? null });
  } finally {
    applying = false;
  }
}

/* ---------- Engine ---------- */

async function loadMeta(userId: string): Promise<Meta> {
  try {
    const m = JSON.parse((await AsyncStorage.getItem(META_KEY)) ?? 'null') as Meta | null;
    // v2 (lists), v3 (goals), v4 (packs), v5 (care), v6 (widget, today), v7 (look), v8 (alerts), v9 (prefs), v10 (days, day-push), v11 (meeds), v12 (learn), v13 (prescriptions), v14 (visits), v15 (emergency), v16 (modes), v17 (costs), v18 (the items' `base`), v19 (look-extra), v20 (pouches), v21 (meeds-pieces), v22 (people), v23 (people-cards): read everything once more, so a device
    // updated from an older version gets the records it pulled but could not keep.
    if (m && m.userId === userId) {
      if (m.v === META_V) return m;
      // Settings are one record each: forget what the older app saw of the new ones,
      // or it would look like a local change and never be applied.
      const known = { ...m.known };
      if ((m.v ?? 0) < 4) delete known[keyOf('settings', 'packs')];
      if ((m.v ?? 0) < 5) delete known[keyOf('settings', 'care')];
      if ((m.v ?? 0) < 6) delete known[keyOf('settings', 'widget')];
      if ((m.v ?? 0) < 6) delete known[keyOf('settings', 'today')];
      if ((m.v ?? 0) < 7) delete known[keyOf('settings', 'look')];
      if ((m.v ?? 0) < 8) delete known[keyOf('settings', 'alerts')];
      if ((m.v ?? 0) < 10) delete known[keyOf('settings', 'days')];
      if ((m.v ?? 0) < 10) delete known[keyOf('settings', 'day-push')];
      if ((m.v ?? 0) < 11) delete known[keyOf('settings', 'meeds')];
      if ((m.v ?? 0) < 12) delete known[keyOf('settings', 'learn')];
      if ((m.v ?? 0) < 13) delete known[keyOf('settings', 'prescriptions')];
      if ((m.v ?? 0) < 14) delete known[keyOf('settings', 'visits')];
      if ((m.v ?? 0) < 15) delete known[keyOf('settings', 'emergency')];
      if ((m.v ?? 0) < 16) delete known[keyOf('settings', 'modes')];
      if ((m.v ?? 0) < 17) delete known[keyOf('settings', 'costs')];
      if ((m.v ?? 0) < 19) delete known[keyOf('settings', 'look-extra')];
      if ((m.v ?? 0) < 20) delete known[keyOf('settings', 'pouches')];
      if ((m.v ?? 0) < 21) delete known[keyOf('settings', 'meeds-pieces')];
      if ((m.v ?? 0) < 22) delete known[keyOf('settings', 'people')];
      if ((m.v ?? 0) < 23) delete known[keyOf('settings', 'people-cards')];
      delete known[keyOf('settings', 'prefs')];
      return { ...m, known, cursor: null, v: META_V };
    }
  } catch {
    // A broken meta only costs a full re-sync.
  }
  return { userId, cursor: null, known: {}, v: META_V };
}

/** Everything of the person that this device saves. */
const SAVED = [useStore, useDiabetes, useReminders, useMeals, useCgm, useLists, useGoals, useCare, useWidgetStore, useTodayStore, useAlertsStore, useLearnStore, useRx, useVisits, useEmergency, usePeople, usePeopleCards, useModes, useCosts, usePouches, useDays, useNavPrefs, useWriting, useMeeds];
const hydrated = () => SAVED.every((s) => s.persist.hasHydrated());

/** Set once this device's data is being removed: the stores still hold it in memory, and must not send it anywhere before the reload. */
let closed = false;

/** On the web: what other tabs of the app save, read again here (lib/tabs.ts). */
const tabs =
  typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
    ? followDisk(
        SAVED as unknown as Parameters<typeof followDisk>[0],
        [
          { key: DESIGN_KEY, subscribe: useDesignStore.subscribe, read: (raw) => useDesignStore.setState(parseSaved(raw)) },
          { key: THEME_KEY, subscribe: usePrefs.subscribe, read: (raw) => usePrefs.getState().setTheme(validTheme(raw)) },
        ],
        window.localStorage,
        () => {
          // Erased from another tab: what this one still holds must not come back.
          if (closed) return;
          closed = true;
          clearTimeout(timer);
          location.reload();
        },
      )
    : null;

/** Set while everything is being copied here and erased online: nothing may be sent meanwhile. */
let erasing = false;

/** Pulled rows go into the stores. Returns what both sides now agree on. */
function takeIn(rows: Row[], known: Known, base: Base, held: readonly string[] = []): { known: Known; base: Base } {
  // Meeds are put together, not replaced: neither device's earnings are lost.
  const meeds = rows.find((r) => r.store === 'settings' && r.id === 'meeds' && !r.deleted);
  if (meeds) mergeMeeds(cleanMeeds(meeds.data));
  const pieces = rows.find((r) => r.store === 'settings' && r.id === 'meeds-pieces' && !r.deleted);
  if (pieces) mergePieces(cleanOpened((pieces.data as { list?: unknown } | null)?.list));
  // People too, person by person: a guest who signs in keeps theirs and gets the account's.
  const people = rows.find((r) => r.store === 'settings' && r.id === 'people' && !r.deleted);
  if (people) mergePeopleIn(cleanPeople(people.data));
  // Their emergency cards, card by card (and any that a first build of PR14d put on the people).
  const cards = rows.find((r) => r.store === 'settings' && r.id === 'people-cards' && !r.deleted);
  if (cards) usePeopleCards.getState().mergeIn(cleanCards(cards.data));
  if (people) usePeopleCards.getState().mergeIn(cardsOnPeople(people.data));
  const plan = planPull(withoutHeld(readLocal(), held, known), known, rows, base);
  applyChanges(plan.changes);
  // A thing just pulled may carry an older copy of a name (an older app's edit): it follows the people.
  retagAll(usePeople.getState().people);
  return { known: plan.known, base: plan.base };
}

/** This device has synced with that account before: what it holds is the account's. */
function syncedWith(meta: string | null, userId: string): boolean {
  try {
    const m = JSON.parse(meta ?? 'null') as Partial<Meta> | null;
    // `w`: it synced, then everything was brought back here on a "no".
    return m?.userId === userId && !!(m.lastSync || m.w);
  } catch {
    return false;
  }
}

/** "Add them to this account", or "leave them on this phone" (components/GuestNotes.tsx). */
export async function answerGuestNotes(add: boolean): Promise<void> {
  const ask = useGuestQuestion.getState().ask;
  if (!ask) return;
  const guest = await loadGuestNotes();
  if (guest) await saveGuestNotes(answered(guest, ask.userId, ask.keys, add));
  useGuestQuestion.setState({ ask: null });
  await running?.catch(() => undefined);
  await syncNow();
}

/** No account: what is noted from now on belongs to none (lib/guestNotes.ts). Also the first opening of a guest. */
async function leaveAccount() {
  const guest = await loadGuestNotes();
  if (guest && (!guest.user || !hydrated())) return;
  await saveGuestNotes(signedOut(guest, readLocal()));
}

async function run() {
  if (closed || erasing) return;
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) {
    // Signed in but out of reach (no network, expired token): nothing is concluded from that.
    if (error) {
      useSync.setState({ status: 'error', error: error.message });
      return;
    }
    await leaveAccount();
    // Signed out (in another tab, or the session ended): lists others share leave this phone. My
    // waiting changes to them stay under my account: only the sign-out button, which warns, erases them.
    forgetSharedCopy();
    useGuestQuestion.setState({ ask: null });
    useSync.setState({ status: 'off', email: undefined });
    return;
  }
  await recallConsent(session.user.id);
  if (!hydrated()) return;
  await tabs?.catchUp();
  if (closed) return;
  if (heldByOther(await AsyncStorage.getItem(META_KEY), session.user.id)) {
    useSync.setState({ status: 'other', email: session.user.email, error: undefined });
    return;
  }
  // Notes made without an account: held until the person has said where they go. Recorded before anything
  // syncs: after that, the device would look like the account's own.
  const synced = syncedWith(await AsyncStorage.getItem(META_KEY), session.user.id);
  const { state, ask: pending, held } = signedIn(await loadGuestNotes(), session.user.id, readLocal(), synced);
  await saveGuestNotes(state);
  if (!pending.length) useGuestQuestion.setState({ ask: null });
  const stay = () => useSync.setState({ status: 'consent', email: session.user.email, error: undefined });
  // Someone who keeps their data on the device doesn't see it "sync" at each opening, nor every five minutes.
  const before = knownAnswer(session.user.id);
  const local = before === 'no' || before === 'ask';
  if (local) stay();
  else useSync.setState({ status: 'syncing', email: session.user.email });
  const consent = await askConsent(session.user.id).catch((e: unknown) => {
    // Out of reach: what is known holds for the screen. Without a yes from the server just now, nothing leaves either way.
    if (local) return null;
    throw e;
  });
  if (!consent) return stay();
  if (answerOf(consent) !== 'yes') {
    stay();
    // The plan says nothing about health, and someone may have paid for it. Nor do the pieces meeds opened: no day is sent.
    void refreshDesign().then(() => syncMeeds(session.user.id, false)).catch(() => undefined);
    // Refused on another device: what this one believed online is gone. Taken in once; the data here stays.
    if (answerOf(consent) === 'no') {
      const was = await loadMeta(session.user.id);
      if ((was.w ?? null) !== consent.withdrawn_at) {
        await AsyncStorage.setItem(META_KEY, JSON.stringify({ userId: session.user.id, known: {}, cursor: null, v: META_V, w: consent.withdrawn_at } satisfies Meta));
        await dropLinks();
      }
    }
    return;
  }
  if (local) useSync.setState({ status: 'syncing', email: session.user.email });
  // Only someone who agreed to store online has something to answer.
  if (pending.length) useGuestQuestion.setState({ ask: { userId: session.user.id, keys: pending } });
  const meta = afterWithdrawal(await loadMeta(session.user.id), consent);
  let known = meta.known;
  let cursor = meta.cursor;
  let base = meta.base ?? {};
  const save = () => AsyncStorage.setItem(META_KEY, JSON.stringify({ ...meta, known, base, cursor } satisfies Meta));

  // Pull: everything stored since the cursor, page by page. Only this
  // account's rows: a member of someone's circle can also read the owner's
  // shared rows, which must never land in this phone's own stores.
  let from = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
  for (;;) {
    let q = supabase.from('records').select(COLS).eq('user_id', session.user.id).neq('store', 'cgm').order('synced_at').limit(PAGE);
    if (from) q = q.gt('synced_at', from);
    const { data: rows, error } = await q;
    if (error) throw error;
    ({ known, base } = takeIn(rows as Row[], known, base, held));
    if (rows.length) {
      const last = rows[rows.length - 1].synced_at as string;
      if (!cursor || last > cursor) cursor = last;
      from = last;
    }
    if (rows.length < PAGE) break;
  }
  await save();
  // The account's lists are all here: drop this device's unused first list.
  useLists.getState().dropRedundantSeeds();

  // Push: every local change since the last sync. Stock items go with the version they were made
  // from: one that someone else changed since our pull is refused, merged here, and sent again.
  for (let turn = 1; ; turn++) {
    const before = known;
    const plan = planPush(withoutHeld(readLocal(), held, known), known, new Date().toISOString());
    const { items, rest, base: sending } = planItems(plan.rows, base);
    if (items.length) {
      base = sending;
      await save();
    }
    const written = await pushItems(items);
    await upsert(rest);
    const settled = settleItems(items, written, before, plan.known, base);
    known = settled.known;
    base = settled.base;
    if (!settled.refused.length || turn >= ITEM_TURNS) break;
    const { data: rows, error } = await supabase.from('records').select(COLS).eq('user_id', session.user.id).eq('store', 'item').in('id', settled.refused.slice(0, 100));
    if (error) throw error;
    const merged = planPull(readLocal(), known, rows as Row[], base);
    applyChanges(merged.changes);
    known = merged.known;
    base = merged.base;
  }
  await pullReadings(session.user.id);
  // A cosmetic plan, and its meeds: never a reason for a sync to fail.
  void refreshDesign().then(() => syncMeeds(session.user.id, true)).catch(() => undefined);
  const lastSync = new Date().toISOString();
  await AsyncStorage.setItem(META_KEY, JSON.stringify({ userId: session.user.id, known, base, cursor, lastSync, v: META_V, w: meta.w } satisfies Meta));
  useSync.setState({ status: 'idle', lastSync, error: undefined });
}

async function upsert(rows: Row[]) {
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map(({ synced_at: _s, ...r }) => r);
    const { error } = await supabase.from('records').upsert(chunk, { onConflict: 'user_id,store,id' });
    if (error) throw error;
  }
}

/** Sends the stock items (public.stock_push); returns the ids the server took. */
async function pushItems(items: ItemPush[]): Promise<string[]> {
  const written: string[] = [];
  for (let i = 0; i < items.length; i += 200) {
    const chunk = items.slice(i, i + 200);
    const { data, error } = await supabase.rpc('stock_push', { p_rows: chunk });
    // A database without it yet: as before, the last write wins.
    if (error?.code === 'PGRST202') {
      await upsert(chunk.map(({ base: _b, ...r }) => ({ ...r, store: 'item' as const })));
      written.push(...chunk.map((r) => r.id));
    } else if (error) throw error;
    else written.push(...((data as string[] | null) ?? []));
  }
  return written;
}

/** Sensor readings from CareLink: the last KEEP_DAYS days, newer than the last pull. */
async function pullReadings(userId: string) {
  const st = useCgm.getState();
  const same = st.userId === userId;
  let cursor = same ? st.cursor : null;
  let readings = same ? st.readings : [];
  const since = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  let from = cursor ? new Date(Date.parse(cursor) - OVERLAP_MS).toISOString() : null;
  for (;;) {
    let q = supabase.from('records').select('data,synced_at').eq('user_id', userId).eq('store', 'cgm').eq('deleted', false).gte('data->>at', since).order('synced_at').limit(1000);
    if (from) q = q.gt('synced_at', from);
    const { data: rows, error } = await q;
    if (error) throw error;
    readings = mergeReadings(readings, rows.map((r) => r.data as Reading), Date.now());
    if (rows.length) {
      const last = rows[rows.length - 1].synced_at as string;
      if (!cursor || last > cursor) cursor = last;
      from = last;
    }
    if (rows.length < 1000) break;
  }
  if (!same || readings !== st.readings || cursor !== st.cursor) useCgm.setState({ userId, cursor, readings });
}

/** What went with the account's online copy: the sensor link's state, and maybe this device's push address. Readings stay. */
async function dropLinks() {
  if (useCgm.getState().status) useCgm.setState({ status: null });
  await dropPushIfGone().catch(() => undefined);
}

let running: Promise<void> | null = null;
let again = false;

/** Syncs now; a call during a run queues one more run after it. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = oneTab('remeed-sync', run)
    .catch((e: unknown) => {
      useSync.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    })
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    });
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** After a local change: wait for the edits to settle, then sync. */
export function syncSoon(delay = 4000) {
  if (applying || tabs?.reading()) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

/** Starts syncing on changes, focus and a timer. Returns a stop function. */
export function startSync(): () => void {
  const offs = [useStore, useDiabetes, useReminders, useMeals, useLists, useGoals, useCare, useWidgetStore, useTodayStore, useAlertsStore, useLearnStore, useRx, useVisits, useEmergency, usePeople, usePeopleCards, useModes, useCosts, usePouches, useDays].map((s) => s.subscribe(() => syncSoon()));
  // Not when the server's own count has just arrived.
  offs.push(useMeeds.subscribe((now, before) => (now.meeds !== before.meeds || now.pieces !== before.pieces) && syncSoon()));
  offs.push(useDesignStore.subscribe((now, before) => (now.look !== before.look || now.extra !== before.extra) && syncSoon()));
  offs.push(usePrefs.subscribe((now, before) => now.theme !== before.theme && syncSoon()));
  offs.push(...[useNavPrefs, useWriting].map((s) => s.subscribe(() => syncSoon())));
  const onFocus = () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    // Signed out too: another tab may have saved while this one slept.
    if (!closed) void tabs?.catchUp();
    void syncNow();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onFocus);
  // "Fait" or "Plus tard" answered from a notification (public/sw.js): the server has it, fetch it now.
  const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const onMessage = (e: MessageEvent) => (e.data as { type?: string } | null)?.type === 'remeed-sync' && void syncNow();
  sw?.addEventListener('message', onMessage);
  // Another tab saved something. Read together: one change often touches several stores.
  let told: ReturnType<typeof setTimeout> | undefined;
  const onOther = (e: StorageEvent) => {
    if (closed || !tabs || (e.key !== null && !e.key.startsWith('remeed-'))) return;
    clearTimeout(told);
    told = setTimeout(() => !closed && void tabs.catchUp(), 50);
  };
  if (tabs) window.addEventListener('storage', onOther);
  const every = setInterval(() => void syncNow(), 5 * 60_000);
  const { data: auth } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') void syncNow();
    if (event === 'SIGNED_OUT') {
      useSync.setState({ status: 'off', email: undefined });
      // Signed out from elsewhere too: the notes are recorded as that account's.
      void syncNow();
    }
  });
  // Stores load asynchronously: sync once they are all ready.
  // Every saved store: the first sync starts once the last of them is read.
  const hyd = SAVED.map((s) => s.persist.onFinishHydration(() => !tabs?.reading() && hydrated() && void syncNow()));
  AsyncStorage.getItem(META_KEY).then((m) => {
    const lastSync = m ? (JSON.parse(m) as Meta).lastSync : undefined;
    if (lastSync && !useSync.getState().lastSync) useSync.setState({ lastSync });
  });
  return () => {
    offs.forEach((f) => f());
    hyd.forEach((f) => f());
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onFocus);
    sw?.removeEventListener('message', onMessage);
    if (tabs) window.removeEventListener('storage', onOther);
    clearTimeout(told);
    clearInterval(every);
    clearTimeout(timer);
    auth.subscription.unsubscribe();
  };
}

/* ---------- Account ---------- */

/**
 * Why an account call failed: the words typed, the preview's password page (dev.remeed.fr
 * answers its own database's calls with it once its password is forgotten), or the server.
 */
export async function authTrouble(e: unknown): Promise<'credentials' | 'gate' | 'server'> {
  const err = e as { code?: string; status?: number; name?: string } | null;
  // Any answer from the auth server itself is about what was typed.
  if (err?.name === 'AuthApiError' && (err.status ?? 0) < 500) return 'credentials';
  if (typeof location !== 'undefined' && new URL(SUPABASE_URL).origin === location.origin) {
    const r = await fetch('/auth/v1/health', { cache: 'no-store' }).catch(() => null);
    if (r?.status === 401) return 'gate';
  }
  return 'server';
}

/** Throws the server's own error, or one coded 'unreachable'. On the preview, a locked door reloads to its password page. */
async function fail(error: unknown): Promise<never> {
  const why = await authTrouble(error);
  if (why === 'credentials') throw error;
  if (why === 'gate') location.reload();
  throw Object.assign(new Error('unreachable'), { code: 'unreachable' });
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) await fail(error);
}

export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
  if (error) await fail(error);
  if (!data.session) throw new Error('No session');
}

/** Deletes the account and everything stored online; this phone keeps its own data. */
export async function deleteAccount() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  const { error } = await supabase.functions.invoke('account', { body: { action: 'delete', confirm: data.user.id } });
  if (error) throw error;
  await AsyncStorage.removeItem(META_KEY);
  await forgetConsent();
  // The readings are data of this phone like the rest, and now exist nowhere else.
  useCgm.setState({ userId: undefined, cursor: null, status: null });
  await signOut();
  // After the run the sign-out started, which files the notes under the account that is gone.
  await syncNow();
  const guest = await loadGuestNotes();
  if (guest) await saveGuestNotes(forgetAccount(guest, data.user.id));
}

/** Signs out of this device: its notifications stop too, or they would go on showing this account's health data. */
export async function signOut() {
  // First, while the account may still remove them. Offline, the phone's own side is enough.
  await disablePush().catch(() => undefined);
  await leaveAccount();
  forgetShared();
  await supabase.auth.signOut({ scope: 'local' });
  await forgetTutors();
  useSync.setState({ status: 'off', email: undefined, error: undefined });
}

/** A lost phone: every device is signed out, and their notifications and widgets stop. What they hold stays on them. */
export async function signOutEverywhere() {
  const subs = await supabase.from('push_subscriptions').delete().neq('endpoint', '');
  if (subs.error) throw subs.error;
  const widgets = await supabase.from('widget_tokens').delete().neq('hash', '');
  if (widgets.error) throw widgets.error;
  const { error } = await supabase.auth.signOut({ scope: 'global' });
  if (error) throw error;
  await signOut();
}

/** Changes made here that the account doesn't have yet, after one more try to send them (a short one: offline, it would go on for a while). */
export async function unsentChanges(): Promise<number> {
  await Promise.race([syncNow(), new Promise((r) => setTimeout(r, 3000))]);
  const { data, error } = await supabase.auth.getSession();
  const raw = await AsyncStorage.getItem(META_KEY);
  // Out of reach: counted against what this device last synced.
  if (!data.session && error) {
    const meta = JSON.parse(raw ?? 'null') as Meta | null;
    // Never synced: nothing is known to be in the account.
    return planPush(readLocal(), meta?.known ?? {}, '').rows.length + (meta ? unsentMessages(meta.userId) : 0);
  }
  if (!data.session || heldByOther(raw, data.session.user.id)) return 0;
  // Refused: whatever this device believed was online no longer is.
  const known = knownAnswer(data.session.user.id) === 'no' ? {} : (await loadMeta(data.session.user.id)).known;
  return planPush(readLocal(), known, '').rows.length + unsentMessages(data.session.user.id);
}

/** Everything else was erased, but the prescription photos could not be. */
export class PhotosNotErased extends Error {}

/** Removes the person's data from this device, keeping its theme, language and bar. Reload right after: the stores still hold it in memory. */
export async function clearPersonalData() {
  closed = true;
  clearTimeout(timer);
  await closeOutbox();
  // Health documents first: kept in their own database, not among the keys below. If that
  // database fails, the rest is still erased, and the failure thrown once it is.
  let photos: { error: unknown } | undefined;
  await eraseRxPhotos().catch((error: unknown) => (photos = { error }));
  // A run under way writes its state when it ends; offline, it isn't worth the wait.
  await Promise.race([running, new Promise((r) => setTimeout(r, 3000))]);
  for (const k of personalKeys(await AsyncStorage.getAllKeys())) await AsyncStorage.removeItem(k);
  await forgetConsent();
  await forgetTutors();
  if (photos) throw new PhotosNotErased('prescription photos not erased', { cause: photos.error });
}

/* ---------- "Garder sur cet appareil", "Ne plus stocker en ligne" ---------- */

/** Writes every store now, and throws if the device refuses (full): each one's own saving would fail in silence. */
async function saveAll() {
  for (const s of SAVED) {
    const { name, storage, partialize, version } = (s.persist as unknown as { getOptions: () => { name: string; storage?: { setItem: (k: string, v: unknown) => unknown }; partialize?: (x: unknown) => unknown; version?: number } }).getOptions();
    const state = s.getState() as unknown;
    await storage?.setItem(name, { state: partialize ? partialize(state) : state, version: version ?? 0 });
  }
}

/** Everything of the account that this app keeps, read again from the start and saved here. Throws unless all of it is here. */
async function copyHere(userId: string) {
  const meta = await loadMeta(userId);
  const rows: Row[] = [];
  for (;;) {
    // By key, not by time: no row can slip between two pages.
    const { data, error, count } = await supabase.from('records').select('store,id,data,deleted,updated_at,synced_at', { count: 'exact' }).eq('user_id', userId).neq('store', 'cgm').order('store').order('id').range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < PAGE || rows.length >= (count ?? Infinity)) {
      if (count !== null && rows.length < count) throw new Error('copy: rows missing');
      break;
    }
  }
  const { known, base } = takeIn(rows, meta.known, meta.base ?? {});
  if (missingHere(readLocal(), meta.known, rows).length) throw new Error('copy: not everything could be kept');
  await pullReadings(userId);
  await saveAll();
  await AsyncStorage.setItem(META_KEY, JSON.stringify({ ...meta, known, base } satisfies Meta));
}

export type EraseResult = 'done' | 'other' | 'not-copied' | 'not-erased';

/**
 * The answer is no, now or after a yes. In this order: nothing more is sent; everything online is
 * copied to this device; only then the server deletes it all, at once. Nothing here is ever deleted.
 * Any failure before the last step leaves things as they were.
 */
export async function keepHere(onStep: (step: 'copy' | 'erase') => void = () => undefined): Promise<EraseResult> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) throw new Error('signed out');
  if (heldByOther(await AsyncStorage.getItem(META_KEY), user.id)) return 'other';
  erasing = true;
  clearTimeout(timer);
  try {
    await running;
    try {
      onStep('copy');
      if (!hydrated()) throw new Error('stores not read yet');
      if ((await askConsent(user.id)).stored) await copyHere(user.id);
    } catch {
      return 'not-copied';
    }
    onStep('erase');
    const state = await eraseOnline(user.id).catch(() => null);
    if (!state) return 'not-erased';
    // Still this account's device: another one that signs in here is asked before anything is mixed.
    await AsyncStorage.setItem(META_KEY, JSON.stringify({ userId: user.id, known: {}, cursor: null, v: META_V, w: state.withdrawn_at } satisfies Meta));
    await dropLinks();
    useSync.setState({ status: 'consent', email: user.email, error: undefined, lastSync: undefined });
    return 'done';
  } finally {
    erasing = false;
  }
}

/** A new password, once the current one is confirmed. The other devices are signed out. */
export async function changePassword(current: string, next: string): Promise<'ok' | 'wrong' | 'refused'> {
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) throw new Error('signed out');
  const check = await supabase.auth.signInWithPassword({ email: data.user.email, password: current });
  if (check.error) {
    if (check.error.code === 'invalid_credentials') return 'wrong';
    throw check.error;
  }
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) {
    if (error.code === 'weak_password' || error.code === 'same_password') return 'refused';
    throw error;
  }
  await supabase.auth.signOut({ scope: 'others' });
  return 'ok';
}
