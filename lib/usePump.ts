import { useCgm } from './cgmStore';
import { type GlucosePart, hiddenParts } from './diabetes';
import { useDiabetes } from './diabetesStore';
import { basalWords } from './i18n';
import { usesPump } from './pump';
import { useStore } from './store';

// Long lists, read by every row of the log: the answer is kept per array.
const known = new WeakMap<object, boolean>();
function once<T extends object>(list: T, ask: (list: T) => boolean): boolean {
  let v = known.get(list);
  if (v === undefined) known.set(list, (v = ask(list)));
  return v;
}

/** True for someone on an insulin pump (their own choice, else read from their data). */
export function usePump(): boolean {
  const therapy = useDiabetes((s) => s.settings.therapy);
  const logged = useDiabetes((s) => once(s.entries, (entries) => usesPump({ entries })));
  const stocked = useStore((s) => once(s.items, (items) => usesPump({ items })));
  const linked = useCgm((s) => usesPump({ carelink: s.status }));
  return therapy ? therapy === 'pump' : logged || stocked || linked;
}

/** The glucose parts to leave out (see hiddenParts). */
export function useHidden(): { hide: (part: GlucosePart) => boolean; chosen: boolean; pump: boolean } {
  const pump = usePump();
  const hidden = useDiabetes((s) => s.settings.hidden);
  const list = hiddenParts({ hidden }, pump);
  return { hide: (part) => list.includes(part), chosen: !!hidden, pump };
}

/** "Lente" with pens, "Basale" with a pump. */
export const useBasalWords = () => basalWords(usePump());
