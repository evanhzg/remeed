import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type Person, telOf } from './care';
import { useCare } from './careStore';
import { useEmergency } from './emergencyStore';

/** Phone numbers of people in the circle, typed here: kept on this device, never sent. */
export const useCalls = create<{ tels: Record<string, string>; save: (id: string, tel: string) => void }>()(
  persist(
    (set) => ({ tels: {}, save: (id, tel) => set((s) => ({ tels: { ...s.tels, [id]: tel.trim().slice(0, 30) } })) }),
    { name: 'remeed-calls', storage: createJSONStorage(() => AsyncStorage), partialize: (s) => ({ tels: s.tels }) },
  ),
);

const plain = (s: string) => s.trim().toLowerCase();

/** The number typed for them, else the one of the only person with that very name on the emergency card or in the support plan. */
export function telFor(id: string, name: string, tels: Record<string, string>, known: Person[]): string {
  const own = telOf(tels[id]);
  if (own || !name.trim()) return own;
  const found = [...new Set(known.filter((p) => plain(p.name) === plain(name)).map((p) => telOf(p.phone)).filter(Boolean))];
  return found.length === 1 ? found[0] : '';
}

export function useTel(id: string, name: string): string {
  const tels = useCalls((s) => s.tels);
  const card = useEmergency((s) => s.card);
  const plan = useCare((s) => s.care?.plan);
  return telFor(id, name, tels, [...(card?.people ?? []), ...(plan?.people ?? [])]);
}
