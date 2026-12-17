import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isColor } from './personColors';

/** "Ma couleur": this person's colour preference. Local first; pushed to the profile once signed in. */
export const useMyColor = create<{ color?: string; setColor: (c: string | undefined) => void }>()(
  persist(
    (set) => ({
      color: undefined,
      setColor: (c) => set({ color: isColor(c) ? c : undefined }),
    }),
    { name: 'remeed-my-color', version: 1, storage: createJSONStorage(() => AsyncStorage) },
  ),
);
