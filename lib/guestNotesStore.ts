import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { type GuestNotes, readGuestNotes } from './guestNotes';

/** Under our prefix and not a device choice: erasing the person's data erases it with the notes. */
const KEY = 'remeed-guest-notes';

export const loadGuestNotes = async () => readGuestNotes(await AsyncStorage.getItem(KEY));
export const saveGuestNotes = (v: GuestNotes) => AsyncStorage.setItem(KEY, JSON.stringify(v));

/** The question waiting on screen, if any. */
export const useGuestQuestion = create<{ ask: { userId: string; keys: string[] } | null }>(() => ({ ask: null }));
