import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CarelinkStatus } from './carelinkParse';
import { type Reading, withReadings } from './cgm';
import type { Entry } from './diabetes';
import { useDiabetes } from './diabetesStore';

// Sensor readings and pump status from CareLink, pulled by lib/sync.ts.
// Read-only on the phone: the carelink function is their only writer.

type CgmState = {
  /** Account the readings belong to; another account starts over. */
  userId?: string;
  /** synced_at of the newest pulled reading. */
  cursor: string | null;
  readings: Reading[];
  status: CarelinkStatus | null;
};

export const useCgm = create<CgmState>()(
  persist(() => ({ cursor: null, readings: [], status: null }) as CgmState, {
    name: 'remeed-cgm',
    storage: createJSONStorage(() => AsyncStorage),
  }),
);

/** Manual log entries plus sensor readings, newest first. */
export function useGlucoseEntries(): Entry[] {
  const entries = useDiabetes((s) => s.entries);
  const readings = useCgm((s) => s.readings);
  return useMemo(() => withReadings(entries, readings), [entries, readings]);
}
