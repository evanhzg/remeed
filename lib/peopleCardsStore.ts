import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Emergency } from './emergency';
import { type Cards, cleanCards, mergeCards, setCard } from './peopleCards';

type State = {
  cards: Cards;
  save: (id: string, card: Emergency, pet: boolean) => void;
  /** Another device's cards, or ones moved from elsewhere: put together card by card. */
  mergeIn: (other: Cards) => void;
};

/** The emergency cards of the people looked after: synced as settings/people-cards (lib/sync.ts), never shared. */
export const usePeopleCards = create<State>()(
  persist(
    (set, get) => ({
      cards: {},
      save: (id, card, pet) => set({ cards: setCard(get().cards, id, card, pet, Date.now()) }),
      mergeIn: (other) => {
        if (!Object.keys(other).length) return;
        const go = () => set({ cards: mergeCards(get().cards, other) });
        // Not before what is saved here is read, or reading it would put this back.
        if (usePeopleCards.persist.hasHydrated()) go();
        else {
          const off = usePeopleCards.persist.onFinishHydration(() => {
            off();
            go();
          });
        }
      },
    }),
    {
      name: 'remeed-people-cards',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ cards: s.cards }),
      merge: (saved, cur) => ({ ...cur, cards: cleanCards((saved as Partial<State> | undefined)?.cards) }),
    },
  ),
);
