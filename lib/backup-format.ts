// Backup file format. Pure, so it can be tested without a device.

export const KEY_PREFIX = 'remeed';
export const LAST_EXPORT_KEY = 'remeed-last-export';
/** lib/circleDeviceStore.ts: never in the backup file. */
export const CIRCLE_DEVICE_KEY = 'remeed-circle-device';

/** lib/outboxStore.ts: messages about to leave, not for the backup file either. */
export const OUTBOX_KEY = 'remeed-outbox';

/** lib/sharedLists.ts: the last copy of lists others share with me. Theirs, never in my backup file. */
export const SHARED_LISTS_KEY = 'remeed-shared-lists';

export type Backup = { app: 'remeed'; version: 1; exportedAt: string; keys: Record<string, string> };

export function makeBackup(entries: readonly (readonly [string, string | null])[], now: Date): Backup {
  const keys: Record<string, string> = {};
  for (const [k, v] of entries) if (v !== null) keys[k] = v;
  return { app: 'remeed', version: 1, exportedAt: now.toISOString(), keys };
}

/** Returns null unless the text is a remeed backup that is safe to write back. */
export function parseBackup(text: string): Backup | null {
  try {
    const b = JSON.parse(text);
    if (b?.app !== 'remeed' || b.version !== 1 || typeof b.keys !== 'object' || !b.keys || Array.isArray(b.keys)) return null;
    const entries = Object.entries(b.keys);
    if (entries.length === 0) return null;
    for (const [k, v] of entries) {
      if (!k.startsWith(KEY_PREFIX) || typeof v !== 'string') return null;
      // zustand stores are JSON; a corrupt one would wipe that store on load.
      if (v.startsWith('{')) JSON.parse(v);
    }
    return b as Backup;
  } catch {
    return null;
  }
}

export function backupFileName(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `remeed-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
}

export function needsBackup(lastExport: string | null, now: number): boolean {
  return !lastExport || now - Date.parse(lastExport) > 7 * 86_400_000;
}
