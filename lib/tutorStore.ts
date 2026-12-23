// What the server last said about Meed Tutors and Meedlings (lib/tutorApi.ts), kept on the device so that a child
// finds their page, and the help lines, without a connection. Only ever written for someone it concerns.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { concerned, readTutors, type Tutors } from './tutors';

/** Not under our `remeed` prefix: it isn't part of a backup. */
const KEY = 'tutors-state';

/** `value` undefined: not known (yet). `failed`: the server couldn't be reached just now. */
type Store = { userId?: string; value?: Tutors; failed: boolean };
export const useTutorStore = create<Store>(() => ({ failed: false }));

export async function recallTutors(userId: string): Promise<void> {
  if (useTutorStore.getState().userId === userId) return;
  let value: Tutors | undefined;
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as { userId?: string; state?: unknown } | null;
    if (kept?.userId === userId) value = readTutors(kept.state);
  } catch {
    // Unreadable: not known.
  }
  if (useTutorStore.getState().userId !== userId) useTutorStore.setState({ userId, value, failed: false });
}

export async function keepTutors(userId: string, said: unknown): Promise<void> {
  const value = readTutors(said);
  useTutorStore.setState({ userId, value, failed: false });
  await (concerned(value) ? AsyncStorage.setItem(KEY, JSON.stringify({ userId, state: said })) : AsyncStorage.removeItem(KEY)).catch(() => undefined);
}

/** Signed out, or erased from this device: names and ages of children go too. */
export async function forgetTutors(): Promise<void> {
  useTutorStore.setState({ userId: undefined, value: undefined, failed: false });
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}
