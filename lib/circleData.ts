// Everything the circle pages show, read online, with what was last known when it can't be.

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { circlesIBelong, myCircle, myName, profiles, shareViews } from './circleApi';
import { forAccount, type Snapshot, useCircleDevice } from './circleDeviceStore';
import { groupPeople } from './circlePeople';
import { myWords, pendingInvites, recentlySaid } from './circleRelationsApi';

/** 'stale': what was last known, because it can't be read now. */
export type Status = 'loading' | 'ok' | 'stale' | 'error';

async function readAll(me: string): Promise<Snapshot> {
  const since = (await forAccount(me)).since!;
  const [mine, theirs, name] = await Promise.all([myCircle(me), circlesIBelong(me), myName(me)]);
  const ids = [...mine.map((p) => p.member_id), ...theirs.map((p) => p.owner_id)];
  const [who, words, seen, said, invites] = await Promise.all([
    profiles(ids),
    myWords(me),
    shareViews(me),
    recentlySaid(me, since).catch(() => []),
    pendingInvites(me),
  ]);
  const link = ({ name: _, ...l }: (typeof mine)[number]) => l;
  return { at: new Date().toISOString(), myName: name, mine: mine.map(link), theirs: theirs.map(link), profiles: who, words, seen, said, invites };
}

export function useCircle(me: string) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const device = useCircleDevice();
  const mine = device.account === me;

  const reload = useCallback(async () => {
    try {
      const next = await readAll(me);
      setData(next);
      setStatus('ok');
      useCircleDevice.setState({ last: next });
    } catch {
      const last = (await forAccount(me)).last;
      setData((d) => d ?? last);
      setStatus((s) => (last || s === 'ok' || s === 'stale' ? 'stale' : 'error'));
    }
  }, [me]);

  // On opening, and on coming back from a person's page or a discussion.
  useFocusEffect(useCallback(() => void reload(), [reload]));
  useEffect(() => {
    // Back from sending a link: they may have accepted meanwhile.
    if (typeof document === 'undefined') return;
    const back = () => document.visibilityState === 'visible' && void reload();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [reload]);

  const people = useMemo(
    () =>
      data
        ? groupPeople({
            me,
            mine: data.mine,
            theirs: data.theirs,
            profiles: data.profiles,
            words: data.words ?? {},
            seen: data.seen,
            said: data.said,
            read: mine ? device.read : {},
            since: (mine && device.since) || data.at,
            visited: mine ? device.visited : {},
            now: Date.now(),
          })
        : [],
    [data, me, mine, device.read, device.since, device.visited],
  );

  return { data, people, status, reload };
}
