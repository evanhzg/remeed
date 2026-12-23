import { useMemo } from 'react';
import type { CirclePerson } from '@/lib/circlePeople';
import { useMyColor } from '@/lib/myColor';
import { assignColors } from '@/lib/personColors';

/** One colour per person, the ones they picked where they don't collide (as on shared goals). */
export function useColors(me: string, people: CirclePerson[]): (id: string) => string {
  const mine = useMyColor((s) => s.color);
  const colors = useMemo(() => assignColors(me, [{ id: me, pref: mine }, ...people.map((p) => ({ id: p.id, pref: p.color }))]), [me, mine, people]);
  return (id) => colors[id];
}
