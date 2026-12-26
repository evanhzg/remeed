import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Mono, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { setActor } from '@/lib/actor';
import { actorsOf, goalShares, ME, othersActed, resolveWho } from '@/lib/attribution';
import { profiles, type Profile, saveColor, useMe } from '@/lib/circleApi';
import type { Step } from '@/lib/goals';
import { tcircle, tpc } from '@/lib/i18n';
import { useMyColor } from '@/lib/myColor';
import { assignColors, isColor, PERSON_PALETTE } from '@/lib/personColors';

export type Person = { id: string; name: string; color: string };
export type PersonColorsValue = {
  /** Colours are shown: the goal is shared, or someone else acted on it. */
  active: boolean;
  /** The colour of whoever did something; undefined when unknown (the goal's own colour then). */
  colorOf: (by: string | undefined) => string | undefined;
  people: Person[];
  /** Segments of a goal bar. */
  bar: (steps: Step[]) => { color?: string; frac: number }[] | undefined;
};

const off: PersonColorsValue = { active: false, colorOf: () => undefined, people: [], bar: () => undefined };

/** What the steps of a goal read to show who did what; inactive outside a goal's page. */
export const PersonColorsContext = createContext<PersonColorsValue>(off);
export const usePersonColorsContext = () => useContext(PersonColorsContext);

/* Profiles are read once per person and kept for the session (shared goals and lists). */
const cache = new Map<string, Promise<Profile | null>>();
export function profileOf(id: string): Promise<Profile | null> {
  if (!cache.has(id)) {
    cache.set(
      id,
      profiles([id]).then((r) => r[id] ?? null, () => {
        cache.delete(id);
        return null;
      }),
    );
  }
  return cache.get(id)!;
}

/** The account acting here: its id, or 'me' when signed out. */
export function useViewer(): string {
  const me = useMe();
  return me?.id ?? ME;
}

/**
 * Colours for the people of one goal. `owner` is whose space it lives in;
 * `viewer` is whoever is looking (their own preference shows at once).
 */
export function usePersonColors({ owner, viewer, steps, shared }: { owner: string; viewer: string; steps: Step[]; shared?: boolean }): PersonColorsValue {
  const mine = useMyColor((s) => s.color);
  const ids = useMemo(() => [...new Set([owner, viewer, ...actorsOf(steps, owner)])].sort(), [owner, viewer, steps]);
  const key = ids.join(',');
  const [known, setKnown] = useState<Record<string, Profile | null>>({});
  // Signed out there is no profile to read (and no network call).
  const signedIn = !!useMe();
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    for (const id of key.split(',')) {
      if (id === ME || !id) continue;
      void profileOf(id).then((p) => alive && setKnown((k) => (k[id] === p ? k : { ...k, [id]: p })));
    }
    return () => {
      alive = false;
    };
  }, [key, signedIn]);

  const active = !!shared || othersActed(steps, owner);
  return useMemo(() => {
    if (!active) return off;
    const prefs = ids.map((id) => ({ id, pref: id === viewer && isColor(mine) ? mine : known[id]?.color }));
    const colors = assignColors(owner, prefs, PERSON_PALETTE);
    const firstName = (id: string) => (id === viewer ? tpc.you : (known[id]?.name ?? '').split(' ')[0] || tcircle.someone);
    const colorOf = (by: string | undefined) => (by ? colors[resolveWho(by, owner)] : undefined);
    return {
      active: true,
      colorOf,
      // Me first, then the owner, then the others.
      people: [...ids].sort((a, b) => Number(b === viewer) - Number(a === viewer) || Number(b === owner) - Number(a === owner) || a.localeCompare(b)).map((id) => ({ id, name: firstName(id), color: colors[id] })),
      bar: (all) => {
        const shares = goalShares(all, owner);
        return shares.some((s) => s.who) ? shares.map((s) => ({ color: s.who ? colors[s.who] : undefined, frac: s.share })) : undefined;
      },
    };
  }, [active, ids, known, mine, owner, viewer]);
}

/** Colours for one of my own goals. */
export function useOwnPersonColors(steps: Step[], shared?: boolean): PersonColorsValue {
  const me = useViewer();
  return usePersonColors({ owner: me, viewer: me, steps, shared });
}

export function PersonColorsProvider({ value, children }: { value: PersonColorsValue; children: ReactNode }) {
  return <PersonColorsContext.Provider value={value}>{children}</PersonColorsContext.Provider>;
}

/** Coloured dots and first names, at the top of a shared goal. */
export function PeopleLegend({ value }: { value: PersonColorsValue }) {
  const c = usePalette();
  if (!value.active || value.people.length < 2) return null;
  return (
    <Row testID="people-legend" accessibilityLabel={tpc.legend} style={{ flexWrap: 'wrap', gap: space.md }}>
      {value.people.map((p) => (
        <Row key={p.id} style={{ gap: 6 }}>
          <View aria-hidden style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
          <Mono style={{ fontSize: 13, color: c.muted }}>{p.name}</Mono>
        </Row>
      ))}
    </Row>
  );
}

/** Keeps the app aware of who is acting, and my colour in step with my profile once signed in. */
export function PersonSync() {
  const me = useMe();
  const local = useMyColor((s) => s.color);
  useEffect(() => {
    setActor(me?.id);
  }, [me]);

  const id = me?.id;
  const [loaded, setLoaded] = useState<string | null>(null);
  // First read the profile's colour (a new phone adopts it), then push local changes.
  useEffect(() => {
    if (!id) return setLoaded(null);
    let alive = true;
    void profileOf(id).then((p) => {
      if (!alive) return;
      if (!useMyColor.getState().color && p?.color) useMyColor.getState().setColor(p.color);
      setLoaded(id);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  useEffect(() => {
    if (!id || loaded !== id) return;
    void profileOf(id).then((p) => {
      if ((p?.color ?? undefined) === local) return;
      saveColor(id, local ?? null).then((ok) => {
        if (ok) cache.delete(id);
      }, () => undefined);
    });
  }, [id, loaded, local]);
  return null;
}

/** Eight swatches to pick from, and "automatic". */
export function ColorSwatches({ value, onChange }: { value?: string; onChange: (c: string | undefined) => void }) {
  const p = usePalette();
  return (
    <Row accessibilityRole="radiogroup" style={{ gap: space.xs, flexWrap: 'wrap' }}>
      {PERSON_PALETTE.map((hex, i) => {
        const on = hex === value;
        return (
          <Pressable
            key={hex}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            accessibilityLabel={tpc.swatches[i]}
            onPress={() => onChange(on ? undefined : hex)}
            style={{ width: size.icon, height: size.icon, alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: hex,
                borderWidth: on ? 3 : 0,
                borderColor: p.surface,
                boxShadow: on ? `0px 0px 0px 2px ${hex}` : undefined,
              }}
            />
          </Pressable>
        );
      })}
    </Row>
  );
}

