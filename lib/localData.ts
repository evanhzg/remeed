// What stays on a device when someone signs out of it, and whose data it holds.

import { KEY_PREFIX } from './backup-format';

/** The device's own choices. Everything else under our prefix belongs to the person, new stores included. */
const DEVICE_KEYS = ['remeed-theme', 'remeed-lang', 'remeed-icon', 'remeed-nav-prefs', 'remeed-calendar'];

export const personalKeys = (keys: readonly string[]) => keys.filter((k) => k.startsWith(KEY_PREFIX) && !DEVICE_KEYS.includes(k));

/**
 * The device still holds what was synced with another account (`remeed-sync`
 * names it). Syncing now would copy one person's health data into the other's.
 */
export function heldByOther(meta: string | null, userId: string): boolean {
  try {
    const owner = (JSON.parse(meta ?? 'null') as { userId?: unknown } | null)?.userId;
    return typeof owner === 'string' && owner !== userId;
  } catch {
    return false;
  }
}
