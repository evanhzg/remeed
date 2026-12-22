// Who saw what: the member's side notes an opening, the owner's side shows the last one.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Muted, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import type { Scope } from '@/lib/circle';
import { markSeen, seenIsNoted } from '@/lib/circleApi';
import { tcircle } from '@/lib/i18n';
import { lastSeen, type SeenRow, tseen } from '@/lib/seenText';

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/**
 * Notes that `shown`, the sections of `owner`'s space on screen, were opened:
 * once per visit (leaving the app and coming back is a new one), never while
 * out of sight. `loaded` changes with each successful load. Returns whether the
 * database keeps these: only then is anything noted, and the member told so.
 */
export function useNoteSeen(owner: string, me: string, shown: Scope[], loaded: unknown): boolean {
  const [kept, setKept] = useState(false);
  const focused = useIsFocused();
  const noted = useRef(new Set<Scope>());
  const list = shown.join();

  useEffect(() => {
    if (!kept && loaded) void seenIsNoted(owner, me).then((ok) => ok && setKept(true));
  }, [owner, me, loaded, kept]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const left = () => hidden() && noted.current.clear();
    document.addEventListener('visibilitychange', left);
    return () => document.removeEventListener('visibilitychange', left);
  }, []);

  useEffect(() => {
    if (!kept || !focused || !loaded || hidden()) return;
    const fresh = (list ? (list.split(',') as Scope[]) : []).filter((s) => !noted.current.has(s));
    if (!fresh.length) return;
    fresh.forEach((s) => noted.current.add(s));
    void markSeen(owner, fresh);
  }, [owner, kept, focused, loaded, list]);

  return kept;
}

/** Under a person of my circle: when they last opened my space; each part of it on tap. */
export function SeenLine({ rows, member, name, scopes }: { rows: SeenRow[]; member: string; name: string; scopes: Scope[] }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const { at, latest } = lastSeen(rows, member, scopes);
  if (!latest) return <Muted style={{ fontSize: 13 }} testID="seen-line">{tseen.never}</Muted>;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name} · ${tseen.seen(latest)}`}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44 }}
        testID="seen-line"
      >
        <Muted style={{ fontSize: 13 }}>{tseen.seen(latest)}</Muted>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
      </Pressable>
      {open && (
        <View testID="seen-scopes">
          {scopes.map((s) => (
            <Muted key={s} style={{ fontSize: 13 }}>
              {tseen.scope(tcircle.scopeShort[s], at[s])}
            </Muted>
          ))}
        </View>
      )}
    </View>
  );
}
