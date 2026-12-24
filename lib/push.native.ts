import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { useAlertsStore } from './alertsStore';
import { useCgm } from './cgmStore';
import { useDays } from './daysStore';
import { useDiabetes } from './diabetesStore';
import { useGoals } from './goalsStore';
import { isFr } from './i18n';
import { onLeaveApp, onReturn } from './lifecycle';
import { tna } from './nativeText';
import { planPhone, type Ring } from './phonePlan';
import type { PushSupport } from './push';
import { useReminders } from './remindersStore';
import { useRx } from './rxStore';
import { useStore } from './store';

// lib/push.ts, on a phone. No server and no address of the device: the app hands the phone what is to
// ring (phonePlan.ts), and the phone rings it with the app closed. Written again after each change and
// each opening. What only the server knows (the circle, messages, sensors) doesn't ring here.

/** On or off, chosen on this phone. */
const CHOICE = 'phone-rings';
/** What the phone was last given, and the keys already rung: { key: time }. */
const GIVEN = 'phone-rings-given';
const CHANNEL = 'reminders';
/** A stock that stays low is told again after this long. */
const FORGET_MS = 120 * 86_400_000;

export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
export const pushSupport = (): PushSupport => 'phone';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function pushPermission(): Promise<'granted' | 'denied' | 'default'> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'default' : 'denied';
}

export async function isSubscribed(): Promise<boolean> {
  return (await AsyncStorage.getItem(CHOICE)) === 'on' && (await pushPermission()) === 'granted';
}

/** Ours on Android, named in the phone's settings. Expo Go refuses it: its own then does. */
async function channel(): Promise<{ channelId?: string }> {
  if (Platform.OS !== 'android') return {};
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: tna.channel, importance: Notifications.AndroidImportance.HIGH, enableVibrate: true });
    return { channelId: CHANNEL };
  } catch {
    return {};
  }
}

/** From a tap: the phone then asks for its permission. */
export async function enablePush(): Promise<'on' | 'denied'> {
  // Android asks only once there is a channel.
  await channel();
  const p = await Notifications.requestPermissionsAsync();
  if (!p.granted) return 'denied';
  await AsyncStorage.setItem(CHOICE, 'on');
  await plan(true);
  return 'on';
}

export async function disablePush(): Promise<void> {
  await AsyncStorage.setItem(CHOICE, 'off');
  await plan();
}

/** The phone's clock may have changed zone: the same hours, where the person is now. */
export const keepPushZone = () => plan();
/** Nothing online to follow. */
export const dropPushIfGone = async () => undefined;

export async function testPush(): Promise<number> {
  await Notifications.scheduleNotificationAsync({
    content: { title: 'remeed', body: tna.test, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, ...(await channel()) },
  });
  return 1;
}

/** Android 14 and later: a ring may come up to an hour late until this is allowed, in its settings. */
export const onTime = async () => Platform.OS !== 'android' || (await Notifications.getExactAlarmPermissionsAsync()).granted;
export async function askOnTime(): Promise<boolean> {
  const { granted } = await Notifications.requestExactAlarmPermissionsAsync();
  if (granted) await plan(true);
  return granted;
}
export const openPhoneSettings = () => Linking.openSettings();

/* ---------- Keeping the phone up to date ---------- */

const STORES = [useReminders, useStore, useDiabetes, useGoals, useAlertsStore, useRx, useDays, useCgm];

function wanted(rung: ReadonlySet<string>): Ring[] {
  const { items, moves } = useStore.getState();
  const { entries, settings } = useDiabetes.getState();
  const { goals, steps } = useGoals.getState();
  const { days, push } = useDays.getState();
  return planPhone(
    {
      now: Date.now(),
      lang: isFr ? 'fr' : 'en',
      reminders: useReminders.getState().reminders,
      entries,
      items,
      moves,
      settings,
      carelink: useCgm.getState().status,
      goals,
      steps,
      alerts: useAlertsStore.getState().prefs,
      days,
      dayPush: push,
      prescriptions: useRx.getState().list,
    },
    rung,
  );
}

type Given = Record<string, { at: number; same: string }>;
const read = async (): Promise<Given> => {
  try {
    return (JSON.parse((await AsyncStorage.getItem(GIVEN)) ?? '{}') as Given) ?? {};
  } catch {
    return {};
  }
};

/** The first time in each run, all is given again: a phone that stopped the app by force forgot everything. */
let fresh = true;

async function give(all: boolean): Promise<void> {
  // A store still being read looks empty: what is already set must not be taken away for that.
  if (!STORES.every((s) => s.persist.hasHydrated())) return;
  const now = Date.now();
  const before = await read();
  const next: Given = Object.fromEntries(Object.entries(before).filter(([, g]) => g.at <= now && g.at > now - FORGET_MS));
  const rings = (await isSubscribed()) ? wanted(new Set(Object.keys(next))) : [];
  if (all || fresh) await Notifications.cancelAllScheduledNotificationsAsync();
  const kept = all || fresh ? new Set<string>() : new Set((await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier));
  fresh = false;
  const same = (r: Ring) => JSON.stringify(r);
  const stay = new Set(rings.filter((r) => kept.has(r.key) && before[r.key]?.same === same(r)).map((r) => r.key));
  for (const key of kept) if (!stay.has(key)) await Notifications.cancelScheduledNotificationAsync(key);
  const on = rings.length ? await channel() : {};
  for (const r of rings) {
    if (!stay.has(r.key) && r.at > Date.now())
      await Notifications.scheduleNotificationAsync({
        identifier: r.key,
        content: { title: r.title, body: r.body, sound: true, data: { url: r.url } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, ...on, delivery: r.firm ? 'alarmClock' : 'bestEffort' },
      });
    next[r.key] = { at: r.at, same: same(r) };
  }
  await AsyncStorage.setItem(GIVEN, JSON.stringify(next));
}

let queue: Promise<void> = Promise.resolve();
/** One at a time, in order. */
function plan(all = false): Promise<void> {
  queue = queue.catch(() => undefined).then(() => give(all));
  return queue;
}

let soon: ReturnType<typeof setTimeout> | undefined;
const now = () => {
  clearTimeout(soon);
  soon = undefined;
  plan().catch((e) => console.warn('reminders not set on the phone', (e as Error).message));
};
/** After a change: once the taps stop, or at once when the app is left. */
const later = () => {
  clearTimeout(soon);
  soon = setTimeout(now, 400);
};

/** Keeps the phone's rings right while the app runs. */
export function startPhoneRings(): void {
  for (const s of STORES) {
    s.subscribe(later);
    s.persist.onFinishHydration(later);
  }
  onLeaveApp(() => soon && now());
  onReturn(later);
  later();
}
