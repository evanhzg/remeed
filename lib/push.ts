import { Platform } from 'react-native';
import { isIos } from './backup';
import { isFr } from './i18n';
import { isStandalone } from './remindersExport';
import { supabase } from './supabase';

// Public half of the VAPID pair; the private half is a secret of the push function.
const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_KEY || 'BJHJDBObMVRWbgOXgTEK6vnpoGcrN7G7I3YT8z1DRgRgCEV3EvGC6Gq4hc6btjP5E-Q_eaLWsuid3ZgwyZydqzo';

/** 'phone': the app itself, which rings its own reminders (lib/push.native.ts). */
export type PushSupport = 'ok' | 'install' | 'unsupported' | 'phone';

/** iOS only delivers web push to the app installed on the home screen (iOS 16.4+). */
export function pushSupport(): PushSupport {
  if (Platform.OS !== 'web' || !('serviceWorker' in navigator)) return 'unsupported';
  if (isIos() && !isStandalone()) return 'install';
  if (!('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return 'ok';
}

async function registration() {
  return navigator.serviceWorker.ready;
}

export const pushPermission = async () => Notification.permission;

export async function isSubscribed(): Promise<boolean> {
  if (pushSupport() !== 'ok') return false;
  const sub = await (await registration()).pushManager.getSubscription();
  return !!sub && ownKey(sub) && Notification.permission === 'granted';
}

const key = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Made with this server's key. A browser that doesn't say is trusted. */
function ownKey(sub: PushSubscription): boolean {
  const used = sub.options?.applicationServerKey;
  if (!used) return true;
  const a = new Uint8Array(used);
  const b = key(VAPID_PUBLIC_KEY);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Must run from a tap: iOS only shows the permission prompt for a user gesture. */
export async function enablePush(): Promise<'on' | 'denied'> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  // The address of this device isn't health data: no consent needed (docs/RGPD.md). Someone who only helps in a circle needs it.
  const reg = await registration();
  const old = await reg.pushManager.getSubscription();
  const kept = old && ownKey(old) ? old : null;
  // Made for another server (dev.remeed.fr before it had its own): that one can't be used here.
  if (old && !kept) await old.unsubscribe();
  const sub = kept ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      tz: deviceZone(),
      lang: isFr ? 'fr' : 'en',
    },
    { onConflict: 'endpoint' },
  );
  if (error) throw error;
  localStorage.setItem(ZONE_KEY, deviceZone());
  return 'on';
}

const ZONE_KEY = 'remeed-push-zone';
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

/**
 * Reminders ring by the clock of the time zone saved with the subscription. After a flight the
 * phone's changes: saved again, so 8:00 stays 8:00 where the person is. Once per change.
 */
export async function keepPushZone(): Promise<void> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const tz = deviceZone();
  if (localStorage.getItem(ZONE_KEY) === tz) return;
  const sub = await (await registration()).pushManager.getSubscription();
  if (!sub || !ownKey(sub)) return;
  const { error } = await supabase.from('push_subscriptions').update({ tz }).eq('endpoint', sub.endpoint);
  if (!error) localStorage.setItem(ZONE_KEY, tz);
}

export async function disablePush() {
  // Not `ready`: without a service worker it would wait for ever.
  const reg = Platform.OS === 'web' && 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined;
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  // The phone's side first: it works offline, and the server drops a dead address by itself.
  await sub.unsubscribe();
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
}

/** The account said no: the server kept this device's address for someone in another's circle, else let it go. The phone follows. */
export async function dropPushIfGone() {
  const reg = Platform.OS === 'web' && 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined;
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  const { data, error } = await supabase.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint);
  if (!error && !data.length) await sub.unsubscribe();
}

/** For the iPhone and Android app only. */
export const onTime = async () => true;
export const askOnTime = onTime;
export const openPhoneSettings = async (): Promise<void> => undefined;
export const startPhoneRings = () => undefined;

/** Sends a notification to this account's devices; resolves with how many got it. */
export async function testPush(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('push', { body: { test: true } });
  if (error) throw error;
  return (data as { sent?: number }).sent ?? 0;
}
