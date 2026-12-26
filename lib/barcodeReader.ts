import { Platform } from 'react-native';
import { inApp } from './site';

/**
 * Without a built-in detector (iPhone, most computers), codes are read by a WebAssembly file of
 * about 1 MB served by remeed itself, never fetched from elsewhere. The service worker keeps it
 * once it has been fetched (public/sw.js), so a scan also works with no network.
 */
// In the app's folder: a branch's preview lives under /b/<branch>/ (lib/site.ts).
export const READER_URL = inApp('/zxing_reader.wasm');

const needed = () => Platform.OS === 'web' && typeof window !== 'undefined' && !('BarcodeDetector' in globalThis);

/** Whether the reader is there to be had: in the cache, or over the network. */
async function fetchReader(): Promise<boolean> {
  try {
    const res = await fetch(READER_URL);
    // A file that isn't there is answered with the app's own page.
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) return false;
    // To the end: a download cut short is not a reader.
    await res.arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

let ready: Promise<boolean> | undefined;

/** Before the first scan. False when the reader can't be had (no network, and never fetched yet). */
export function prepareReader(): Promise<boolean> {
  if (!needed()) return Promise.resolve(true);
  ready ??= Promise.all([import('barcode-detector'), fetchReader()])
    .then(([m, got]) => {
      if (got) m.prepareZXingModule({ overrides: { locateFile: (file: string, prefix: string) => (file.endsWith('.wasm') ? READER_URL : prefix + file) } });
      return got;
    })
    .catch(() => false)
    .then((got) => {
      // Asked for again next time.
      if (!got) ready = undefined;
      return got;
    });
  return ready;
}

type Connection = { saveData?: boolean; effectiveType?: string };

/** Worth 1 MB nobody asked for: online, and not on a slow or metered line. An iPhone doesn't say. */
export const goodConnection = (online: boolean, connection?: Connection) =>
  online && !connection?.saveData && !/^(slow-2g|2g|3g)$/.test(connection?.effectiveType ?? '');

let warmed = false;

/** Fetched ahead, at a quiet moment, so the first scan can be made with no network. */
export function warmReader(): void {
  if (warmed || !needed() || !('serviceWorker' in navigator)) return;
  if (!goodConnection(navigator.onLine, (navigator as { connection?: Connection }).connection)) return;
  warmed = true;
  const fetchIt = () => void fetchReader().then((got) => (warmed = got));
  const quiet = () => (window.requestIdleCallback ? window.requestIdleCallback(fetchIt) : setTimeout(fetchIt, 0));
  // Only a page the service worker answers gets it kept.
  const later = () => setTimeout(quiet, 4000);
  if (navigator.serviceWorker.controller) later();
  else navigator.serviceWorker.addEventListener('controllerchange', later, { once: true });
}
