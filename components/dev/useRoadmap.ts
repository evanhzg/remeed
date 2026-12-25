import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import snapshot from '@/dev/roadmap-snapshot.json';
import { parseRoadmap, type Roadmap } from '@/lib/devRoadmap';

/** Uploaded next to the app by the orchestrator; the deploys leave the folder alone (scripts/preview.sh). */
const LIVE = '/_live/roadmap.json';
const EVERY_MS = 2 * 60_000;
/** Longer, and the copy is shown: a dev page on a bad network never waits for ever. */
const WAIT_MS = 10_000;
const SHOWN_MS = 600;

const bundled = parseRoadmap(snapshot)!;

async function fetchLive(): Promise<Roadmap | null> {
  // Native has no "same origin": the bundled copy.
  if (Platform.OS !== 'web') return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const res = await fetch(LIVE, { cache: 'no-store', signal: stop.signal });
    return res.ok ? parseRoadmap(await res.json()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The live roadmap, read on opening, on coming back and every two minutes; the bundled copy when it can't be read. */
export function useRoadmap() {
  const [state, setState] = useState<{ data: Roadmap; offline: boolean } | null>(null);
  const running = useRef<Promise<void>>(null);
  // Only a refresh the person asked for says so: the automatic ones stay quiet (and unannounced).
  const [asked, setAsked] = useState(false);

  /** One read at a time: asking during one waits for it. */
  const refresh = useCallback(() => {
    running.current ??= fetchLive().then((live) => {
      // A live copy already shown is newer than the bundled one: a missed refresh keeps it.
      setState((was) => (live ? { data: live, offline: false } : was && !was.offline ? was : { data: bundled, offline: true }));
      running.current = null;
    });
    return running.current;
  }, []);

  const ask = useCallback(async () => {
    setAsked(true);
    // Long enough to be seen: a missing file answers at once, and nothing else would change.
    await Promise.all([refresh(), new Promise((done) => setTimeout(done, SHOWN_MS))]);
    setAsked(false);
  }, [refresh]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => AppState.currentState === 'active' && void refresh(), EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refresh());
    const onFocus = () => void refresh();
    const web = Platform.OS === 'web';
    if (web) window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      sub.remove();
      if (web) window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  return { data: state?.data, offline: !!state?.offline, asked, ask };
}
