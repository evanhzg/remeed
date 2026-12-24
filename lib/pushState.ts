import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onReturn } from './lifecycle';
import { askOnTime, enablePush, isSubscribed, onTime, openPhoneSettings, pushPermission, pushSupport } from './push';

/** This device's notifications. 'unknown' until read, and where they can't be turned on at all. */
type PushState = 'unknown' | 'on' | 'off' | 'blocked';
/** "Not now" on Today holds this long, on this device. */
const SNOOZE_MS = 14 * 86_400_000;
const SNOOZE_KEY = 'push-prompt-later';

type State = {
  push: PushState;
  /** Android, notifications on: it may still ring up to an hour late, until allowed to be on time. */
  late: boolean;
  /** Epoch ms until which Today doesn't ask; undefined until read. */
  until?: number;
  refresh: () => Promise<void>;
  /** From a tap only: the phone then asks for its permission. */
  turnOn: () => Promise<void>;
  /** iPhone and Android app, once refused: the phone's settings, and on again by itself when they are allowed there. */
  viaSettings: () => void;
  beOnTime: () => Promise<void>;
  snooze: () => void;
};

export const usePushState = create<State>()((set, get) => ({
  push: 'unknown',
  late: false,
  refresh: async () => {
    if (!['ok', 'phone'].includes(pushSupport())) return;
    const until = Number(await AsyncStorage.getItem(SNOOZE_KEY).catch(() => null)) || 0;
    // Refused once, the phone never asks again: only its settings can undo it.
    const push = (await pushPermission()) === 'denied' ? 'blocked' : (await isSubscribed().catch(() => false)) ? 'on' : 'off';
    set({ push, until, late: push === 'on' && !(await onTime().catch(() => true)) });
  },
  turnOn: async () => {
    const r = await enablePush();
    set({ push: r === 'on' ? 'on' : (await pushPermission()) === 'denied' ? 'blocked' : 'off', late: r === 'on' && !(await onTime().catch(() => true)) });
  },
  beOnTime: async () => {
    set({ late: !(await askOnTime()) });
  },
  viaSettings: () => {
    const stop = onReturn(() => {
      stop();
      void get().turnOn().catch(() => undefined);
    });
    void openPhoneSettings().catch(stop);
  },
  snooze: () => {
    const until = Date.now() + SNOOZE_MS;
    set({ until });
    void AsyncStorage.setItem(SNOOZE_KEY, String(until));
  },
}));
