import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type ShowFor, tagForShown, validShow } from './people';
import { usePeople } from './peopleStore';

/**
 * Whose things Stock, Plan and Lists show (D-43, decision 3 A): one choice for the three, kept by this
 * phone, never synced. Today, notifications and the widget always show everyone.
 */
export const useShowForStore = create<{ show: ShowFor; setShow: (show: ShowFor) => void }>()(
  persist((set) => ({ show: 'all', setShow: (show) => set({ show }) }), {
    name: 'remeed-show-for',
    storage: createJSONStorage(() => AsyncStorage),
    partialize: (s) => ({ show: s.show }),
  }),
);

/** The choice as it stands now ('all' once that person is removed). */
export const useShowFor = (): ShowFor => {
  const show = useShowForStore((s) => s.show);
  const people = usePeople((s) => s.people);
  return validShow(show, people);
};

/** What a new thing is for while someone is shown. */
export const newTag = () => tagForShown(validShow(useShowForStore.getState().show, usePeople.getState().people), usePeople.getState().people);
