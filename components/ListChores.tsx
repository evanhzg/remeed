import { useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { useListPeopleContext } from '@/components/ListPeople';
import { useListSource } from '@/components/ListSource';
import { resolveWho } from '@/lib/attribution';
import { Button, Eyebrow, Field, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { getActor } from '@/lib/actor';
import { NAME_MAX, peopleOn, personOf, typedName } from '@/lib/chores';
import { isFr, tcircle, two } from '@/lib/i18n';
import type { List, ListItem, Repeat } from '@/lib/lists';
import type { ListPerson } from '@/lib/listPeople';
import { useLists } from '@/lib/listsStore';
import { useLivePeople } from '@/lib/peopleStore';
import { tlx } from '@/lib/listsText';

/** Chores and routines on task and custom lists (lib/chores.ts): who does it, starting over, turns. */
export const choresOn = (list: Pick<List, 'kind'>) => list.kind === 'todo' || list.kind === 'custom';

/** Whose list it is: the signed-out key "me" on it stands for them. */
export function useListOwner(): string {
  const src = useListSource();
  return src.shared?.owner ?? getActor();
}

/** A person's key (account id, "me" signed out, or "~" and a typed name) as a name, with their colour when they have one. */
export function usePersonOf(): (key: string) => { name: string; self: boolean; person?: ListPerson } {
  const people = useListPeopleContext();
  const me = getActor();
  const owner = useListOwner();
  return (raw) => {
    if (raw.startsWith('~')) return { name: raw.slice(1), self: false };
    const key = resolveWho(raw, owner);
    if (key === me) return { name: tlx.me, self: true };
    const person = people.members.find((p) => p.id === key) ?? people.other(key);
    return { name: person?.name ?? tcircle.someone, self: false, person };
  };
}

/**
 * "Who does it?" in the entry sheet: me, the people who see the list, the people I look after (For
 * whom, lib/people.ts; pets don't do chores), the names already typed on it, or "Someone else…" with a
 * first name. Those without the app are kept as a typed name. `typing` is kept by the sheet, so its
 * guard covers it.
 */
export function WhoPicker({ value, onChange, typing, setTyping, entries }: { value: string | undefined; onChange: (key: string | undefined) => void; typing: string | null; setTyping: (s: string | null) => void; entries: ListItem[] }) {
  const people = useListPeopleContext();
  const nameOf = usePersonOf();
  const me = useListOwner();
  const lookedAfter = useLivePeople()
    .filter((p) => p.kind === 'person' && typedName(p.name))
    .map((p) => `~${typedName(p.name)}`);
  const typed = entries.map(personOf).filter((p): p is string => !!p && p.startsWith('~'));
  const keys = [...new Set([me, ...people.members.map((p) => p.id).filter((id) => id !== me), ...lookedAfter, ...typed])];
  if (value && !keys.includes(value)) keys.push(value);
  return (
    <View style={{ gap: space.xs }} testID="who-does">
      <Eyebrow>{tlx.whoDoes}</Eyebrow>
      <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
        <Chip label={tlx.nobody} on={!value && typing === null} onPress={() => (setTyping(null), onChange(undefined))} />
        {keys.map((k) => {
          const p = nameOf(k);
          return <Chip key={k} label={p.name} dot={p.person?.color} on={value === k && typing === null} onPress={() => (setTyping(null), onChange(k))} />;
        })}
        <Chip label={tlx.someoneElse} on={typing !== null} onPress={() => setTyping(typing ?? '')} />
      </Row>
      {typing !== null && (
        <Row>
          <Field label={tlx.firstName} value={typing} onChangeText={(s) => setTyping(s.slice(0, NAME_MAX))} maxLength={NAME_MAX} autoFocus />
        </Row>
      )}
    </View>
  );
}

/** What the picker chose: a typed first name wins while its field is open. */
export const pickedPerson = (value: string | undefined, typing: string | null): string | undefined => (typing !== null ? (typedName(typing) ? `~${typedName(typing)}` : value) : value);

/** A week day inside a sentence: lower case in French ("chaque lundi"), as it is in English ("each Monday"). */
const dayName = (d: number) => (isFr ? two.dayNames[d].toLowerCase() : two.dayNames[d]);

/** In the list's options: start over (never, every day, every week on a day), and take turns. */
export function RepeatOptions({ list, entries }: { list: List; entries: ListItem[] }) {
  const nameOf = usePersonOf();
  const owner = useListOwner();
  const r = list.repeat;
  const set = (repeat: Repeat | undefined) => useLists.getState().setRepeat(list.id, repeat);
  const [now] = useState(() => Date.now());
  const onList = peopleOn(list, entries, now, owner);
  // With turns, only those in them are numbered; anyone given a chore since is offered to join.
  const inTurns = list.rota?.people ?? [];
  const order = list.rota ? inTurns : onList;
  const outside = list.rota ? onList.filter((p) => !inTurns.includes(p)) : [];
  const up = (i: number) => useLists.getState().setRota(list.id, [...order.slice(0, i - 1), order[i], order[i - 1], ...order.slice(i + 1)]);
  return (
    <View style={{ gap: space.sm }} testID="repeat-options">
      <Eyebrow>{tlx.startOver}</Eyebrow>
      <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
        <Chip label={tlx.never} on={!r} onPress={() => set(undefined)} />
        <Chip label={tlx.everyDay} on={r?.every === 'day'} onPress={() => set({ every: 'day' })} />
        <Chip label={tlx.everyWeek} on={r?.every === 'week'} onPress={() => set({ every: 'week', day: r?.every === 'week' ? r.day : 1 })} />
      </Row>
      {r?.every === 'week' && (
        <View style={{ gap: space.xs }}>
          <Muted style={{ fontSize: 13 }}>{tlx.onDay}</Muted>
          <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <Chip key={d} label={two.dayNames[d]} on={r.day === d} onPress={() => set({ every: 'week', day: d })} />
            ))}
          </Row>
        </View>
      )}
      {r && <Muted style={{ fontSize: 13 }}>{tlx.repeatHint(r.every === 'week' ? dayName(r.day) : undefined)}</Muted>}
      {r && (
        <View style={{ gap: space.xs }} testID="turns">
          <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
            <Chip label={tlx.takeTurns} on={!!list.rota} onPress={() => useLists.getState().setRota(list.id, list.rota ? undefined : order)} />
          </Row>
          {order.length < 2 ? (
            <Muted style={{ fontSize: 13 }}>{tlx.turnsNeed}</Muted>
          ) : list.rota ? (
            <>
              <Muted style={{ fontSize: 13 }}>{tlx.turnsHint(r.every === 'week')}</Muted>
              {order.map((k, i) => (
                <Row key={k} style={{ gap: space.xs, alignItems: 'center' }}>
                  <Muted style={{ flex: 1 }}>{`${i + 1}. ${nameOf(k).name}`}</Muted>
                  <Button compact variant="ghost" icon="arrow-up" accessibilityLabel={tlx.moveUp(nameOf(k).name)} disabled={i === 0} onPress={() => up(i)} />
                </Row>
              ))}
              {outside.length > 0 && (
                <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                  {outside.map((k) => (
                    <Chip key={k} label={`+ ${nameOf(k).name}`} accessibilityLabel={tlx.addToTurns(nameOf(k).name)} onPress={() => useLists.getState().setRota(list.id, [...inTurns, k])} />
                  ))}
                </Row>
              )}
            </>
          ) : null}
        </View>
      )}
    </View>
  );
}
