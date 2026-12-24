import { create } from 'zustand';

type Words = string | ((total: number) => string);
type Shown = {
  text: Words;
  action: string;
  onUndo: () => void;
  /** The action's icon, when it isn't an undo. */
  icon?: 'chevron-forward';
  extra?: { label: string; onPress: () => void };
  /** How long it stays (5 s by default). */
  ms?: number;
  /** A message with the same group as the one on screen adds to it: one "undo" takes all of them back. */
  group?: string;
  /** What this one adds to its group's total, given to `text`. */
  amount?: number;
};

/** One message with an "undo" (and maybe one more action), shown above the tab bar. */
export type Toast = Omit<Shown, 'text' | 'amount'> & { key: number; text: string; amount: number };

type State = {
  toast: Toast | null;
  show: (t: Shown) => void;
  hide: () => void;
  /** Sheets open: each shows the message itself, as it would be hidden behind them. */
  sheets: number;
};

let n = 0;
export const useToast = create<State>((set) => ({
  toast: null,
  sheets: 0,
  show: ({ text, amount = 0, onUndo, ...t }) =>
    set(({ toast: before }) => {
      const joins = !!t.group && before?.group === t.group;
      const total = Math.round(((joins ? before!.amount : 0) + amount) * 1000) / 1000;
      // Newest first: each step puts back what it found.
      const undo = joins
        ? () => {
            onUndo();
            before!.onUndo();
          }
        : onUndo;
      return { toast: { ...t, key: ++n, amount: total, onUndo: undo, text: typeof text === 'string' ? text : text(total) } };
    }),
  hide: () => set({ toast: null }),
}));
