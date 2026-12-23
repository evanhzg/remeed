import { useCallback, useEffect, useRef, useState } from 'react';
import { coarse, type ConnectState, isWaiting, VAGUE_M } from './connect';
import { ConnectFailed, connectState, type Place, type Step } from './connectApi';
import type { ConnectErrorCode } from './connectText';

const POLL_MS = 2000;

/** For this visit only (a reload included): which results were put away, and the code being read out. Never on the server's side. */
const memory: Record<string, string> = {};
const session = (): Storage | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};
const recall = (key: string): string | null => session()?.getItem(`connect-${key}`) ?? memory[key] ?? null;
function remember(key: string, value: string) {
  memory[key] = value;
  try {
    session()?.setItem(`connect-${key}`, value);
  } catch {
    // Private mode: this page's memory is enough until a reload.
  }
}

/** The code of this request, shown once by the server and kept here for a reload. */
export const keepCode = (id: string, code: string) => remember('code', `${id}:${code}`);
export function codeOf(id: string): string {
  const [of, code = ''] = (recall('code') ?? '').split(':');
  return of === id ? code : '';
}

export type Connect = {
  /** undefined: not known yet. null: this server doesn't have it. */
  state: ConnectState | null | undefined;
  /** When `state` came, to count down from. */
  at: number;
  lost: boolean;
  busy: boolean;
  error: ConnectErrorCode | '';
  /** Runs a step; its answer replaces the state. undefined: no answer came. */
  run: (fn: () => Promise<Step | null>) => Promise<Step | undefined>;
  setError: (e: ConnectErrorCode | '') => void;
  away: ReadonlySet<string>;
  /** Puts away how the last ones ended. */
  putAway: () => void;
};

/** Where the person stands, asked again every 2 seconds while something is under way, at once when the page comes back. */
export function useConnect(me: string | undefined): Connect {
  const [state, setState] = useState<ConnectState | null | undefined>(undefined);
  const [at, setAt] = useState(0);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ConnectErrorCode | ''>('');
  const [away, setAway] = useState<ReadonlySet<string>>(() => new Set((recall('away') ?? '').split(',').filter(Boolean)));
  // An answer that left before the last one we took says something older.
  const sent = useRef(0);
  const taken = useRef(0);
  const acting = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const take = useCallback((n: number, s: ConnectState | null) => {
    if (!alive.current || n < taken.current) return;
    taken.current = n;
    setState(s);
    setAt(Date.now());
    setLost(false);
  }, []);

  const poll = useCallback(async () => {
    if (acting.current) return;
    const n = ++sent.current;
    try {
      take(n, (await connectState()).state);
    } catch (e) {
      if (e instanceof ConnectFailed && e.why === 'unsupported') take(n, null);
      else if (alive.current) setLost(true);
    }
  }, [take]);

  const waiting = isWaiting(state ?? null) || lost || state === undefined;
  useEffect(() => {
    if (!me) return;
    void poll();
    if (typeof document === 'undefined') return;
    const back = () => document.visibilityState === 'visible' && void poll();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [me, poll]);
  useEffect(() => {
    if (!me || !waiting) return;
    let timer: ReturnType<typeof setTimeout>;
    let on = true;
    // One after the other: a slow connection doesn't pile them up.
    const next = () => {
      timer = setTimeout(() => {
        const seen = typeof document === 'undefined' || document.visibilityState === 'visible';
        void (seen ? poll() : Promise.resolve()).then(() => on && next());
      }, POLL_MS);
    };
    next();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [me, waiting, poll]);

  const run = useCallback(async (fn: () => Promise<Step | null>) => {
    if (acting.current) return undefined;
    acting.current = true;
    setBusy(true);
    setError('');
    const n = ++sent.current;
    try {
      const r = await fn();
      if (!alive.current) return undefined;
      if (!r) {
        setError('consent');
        return undefined;
      }
      take(n, r.state);
      if (r.error) setError(r.error);
      return r;
    } catch {
      // Whatever became of it on the server, the next poll tells.
      if (alive.current) setError('server');
      return undefined;
    } finally {
      acting.current = false;
      if (alive.current) setBusy(false);
    }
  }, [take]);

  const putAway = useCallback(() => {
    setAway((old) => {
      const next = new Set(old);
      for (const r of [state?.incoming, state?.outgoing]) if (r && (r.state === 'done' || r.state === 'ended')) next.add(r.id);
      remember('away', [...next].slice(-6).join(','));
      return next;
    });
    setError('');
  }, [state]);

  return { state, at, lost, busy, error, run, setError, away, putAway };
}

/** Seconds left of `left`, counted from when it was told. */
export function useLeft(left: number, at: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.ceil(left - Math.max(0, now - at) / 1000));
}

/** Can this browser tell where it is, as far as one can know without asking? */
export function canPlace(): boolean {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return false;
  // Chrome says when the site itself is not allowed to ask; elsewhere the request is simply refused.
  const policy = typeof document === 'undefined' ? undefined : (document as { featurePolicy?: { allowsFeature?: (f: string) => boolean } }).featurePolicy;
  return policy?.allowsFeature?.('geolocation') !== false;
}

/** The position, asked for at the tap and made coarse before anything else sees it. */
export function askPlace(): Promise<Place | 'denied' | 'vague' | 'failed'> {
  return new Promise((done) => {
    navigator.geolocation.getCurrentPosition(
      (p) => done(p.coords.accuracy > VAGUE_M ? 'vague' : coarse(p.coords)),
      (e) => done(e.code === 1 ? 'denied' : 'failed'),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  });
}
