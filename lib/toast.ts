import { create } from 'zustand';

/** One message with an "undo" (and maybe one more action), shown above the tab bar. */
export type Toast = { key: number; text: string; action: string; onUndo: () => void; extra?: { label: string; onPress: () => void } };

type State = { toast: Toast | null; show: (t: Omit<Toast, 'key'>) => void; hide: () => void };

let n = 0;
export const useToast = create<State>((set) => ({
  toast: null,
  show: (t) => set({ toast: { ...t, key: ++n } }),
  hide: () => set({ toast: null }),
}));
