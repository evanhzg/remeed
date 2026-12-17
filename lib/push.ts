import { Platform } from 'react-native';
import { isIos } from './backup';
import { isFr } from './i18n';
import { isStandalone } from './remindersExport';
import { supabase } from './supabase';

// Public half of the VAPID pair; the private half is a secret of the push function.
const VAPID_PUBLIC_KEY = 'BJHJDBObMVRWbgOXgTEK6vnpoGcrN7G7I3YT8z1DRgRgCEV3EvGC6Gq4hc6btjP5E-Q_eaLWsuid3ZgwyZydqzo';

export type PushSupport = 'ok' | 'install' | 'unsupported';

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

export async function isSubscribed(): Promise<boolean> {
  if (pushSupport() !== 'ok') return false;
  return !!(await (await registration()).pushManager.getSubscription()) && Notification.permission === 'granted';
}

const key = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Must run from a tap: iOS only shows the permission prompt for a user gesture. */
export async function enablePush(): Promise<'on' | 'denied'> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
      lang: isFr ? 'fr' : 'en',
    },
    { onConflict: 'endpoint' },
  );
  if (error) throw error;
  return 'on';
}

export async function disablePush() {
  // Not `ready`: without a service worker it would wait for ever.
  const reg = Platform.OS === 'web' && 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/remeed/') : undefined;
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  // The phone's side first: it works offline, and the server drops a dead address by itself.
  await sub.unsubscribe();
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
}

/** Sends a notification to this account's devices; resolves with how many got it. */
export async function testPush(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('push', { body: { test: true } });
  if (error) throw error;
  return (data as { sent?: number }).sent ?? 0;
}
