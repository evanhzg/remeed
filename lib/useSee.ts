import { useDiabetes } from './diabetesStore';
import { seeing } from './itemTypes';
import { useStore } from './store';

/** My own items as they should be judged today: what is probably left, what expires (`resolveItem`). */
export function useSee() {
  const entries = useDiabetes((s) => s.entries);
  const moves = useStore((s) => s.moves);
  return seeing(entries, moves, Date.now());
}
