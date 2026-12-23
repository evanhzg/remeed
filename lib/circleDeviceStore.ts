// What this device alone keeps for the circle: an invitation being written, the links
// it sent (nobody else can read them again), the circle as last read (shown offline),
// and what was looked at. Never synced, and left out of the backup file (lib/backup.ts).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { CIRCLE_DEVICE_KEY } from './backup-format';
import type { Role, Scope } from './circle';
import { type Link, type Profiles, readKey, type Said } from './circlePeople';
import type { Choice, Relation, Words } from './circlePresets';
import type { Invitation } from './circleRelationsApi';
import type { SeenRow } from './seenText';

export type Draft = {
  step: 1 | 2 | 3;
  nickname: string;
  relation: Relation | null;
  label: string;
  choice: Choice | null;
  role: Role;
  scopes: Scope[];
  /** Once made: the link, when it ends, and the access it carries. */
  link?: string;
  expiresAt?: string;
  made?: string;
};

export const newDraft = (over: Partial<Draft> = {}): Draft => ({ step: 1, nickname: '', relation: null, label: '', choice: null, role: 'viewer', scopes: ['reminders'], ...over });

export type Sent = { link: string; expiresAt: string } & Words;

export type Snapshot = {
  at: string;
  myName: string;
  mine: Link[];
  theirs: Link[];
  profiles: Profiles;
  /** null: the database doesn't keep them. */
  words: Record<string, Words> | null;
  seen: SeenRow[] | null;
  said: Said[];
  invites: Invitation[];
};

type State = {
  account: string | null;
  draft: Draft | null;
  sent: Sent[];
  last: Snapshot | null;
  read: Record<string, string>;
  since: string | null;
  visited: Record<string, boolean>;
};

const empty = (account: string | null): State => ({ account, draft: null, sent: [], last: null, read: {}, since: null, visited: {} });

/** What existed before the first look at the circle is not news. */
const FIRST_LOOK_MS = 48 * 3_600_000;

export const useCircleDevice = create<State>()(persist(() => empty(null), { name: CIRCLE_DEVICE_KEY, version: 1, storage: createJSONStorage(() => AsyncStorage) }));

const hydrated = () =>
  new Promise<void>((done) => {
    if (useCircleDevice.persist.hasHydrated()) return done();
    const stop = useCircleDevice.persist.onFinishHydration(() => {
      stop();
      done();
    });
  });

/** Before reading or writing: loaded, and about this account (another one's is dropped). */
export async function forAccount(account: string): Promise<State> {
  await hydrated();
  const now = useCircleDevice.getState();
  if (now.account !== account) useCircleDevice.setState(empty(account), true);
  if (!useCircleDevice.getState().since) useCircleDevice.setState({ since: new Date(Date.now() - FIRST_LOOK_MS).toISOString() });
  return useCircleDevice.getState();
}

export const setDraft = (draft: Draft | null) => useCircleDevice.setState({ draft });
export const patchDraft = (patch: Partial<Draft>) => useCircleDevice.setState((s) => ({ draft: { ...(s.draft ?? newDraft()), ...patch } }));

export function keepSent(sent: Sent) {
  useCircleDevice.setState((s) => ({ sent: [sent, ...s.sent.filter((x) => Date.parse(x.expiresAt) > Date.now() && Date.parse(x.expiresAt) !== Date.parse(sent.expiresAt))].slice(0, 20) }));
}
/** The link this device sent for an invitation. */
export const sentFor = (sent: Sent[], expiresAt: string) => sent.find((s) => Date.parse(s.expiresAt) === Date.parse(expiresAt));

export const markVisited = (account: string, person: string) =>
  void forAccount(account).then((s) => !s.visited[person] && useCircleDevice.setState({ visited: { ...s.visited, [person]: true } }));

export const markRead = (account: string, owner: string, thread: string) =>
  void forAccount(account).then((s) => useCircleDevice.setState({ read: { ...s.read, [readKey(owner, thread)]: new Date().toISOString() } }));
