import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { profileOf } from '@/components/PersonColors';
import { Mono, Row, usePalette } from '@/components/ui';
import { myCircle, type Profile, useMe } from '@/lib/circleApi';
import { useCircleDevice } from '@/lib/circleDeviceStore';
import { tcircle } from '@/lib/i18n';
import type { ListItem } from '@/lib/lists';
import { listPeople, type ListPeople, type ListPerson, NO_PEOPLE } from '@/lib/listPeople';
import { useMyColor } from '@/lib/myColor';

/** Who sees my lists, as read once this session (again when My circle reads the circle anew). In memory only. */
let seen: { me: string; members: string[]; of: string | null } | undefined;

/** The people of my circle who see my lists: read once a session, not at every list. */
function useListMembers(me: string | undefined): string[] {
  const snapshot = useCircleDevice((s) => (me && s.account === me ? s.last : null));
  const of = snapshot?.at ?? null;
  const [members, setMembers] = useState<string[] | undefined>(() => (seen && seen.me === me ? seen.members : undefined));
  useEffect(() => {
    if (!me) return;
    if (seen && seen.me === me && seen.of === of) return setMembers(seen.members);
    let alive = true;
    myCircle(me).then(
      (people) => {
        const ids = people.filter((p) => p.scopes.includes('lists')).map((p) => p.member_id);
        seen = { me, members: ids, of };
        if (alive) setMembers(ids);
      },
      // Offline: what was last known stays.
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [me, of]);
  return useMemo(() => members ?? (snapshot?.mine ?? []).filter((l) => l.scopes.includes('lists')).map((l) => l.member_id), [members, snapshot]);
}

/**
 * Who sees one list and who did what on it. `owner` is whose list it is (mine when left out);
 * signed out, or on a list nobody else sees, nothing is shown.
 */
export function useListPeople(entries: Pick<ListItem, 'addedBy' | 'doneBy'>[], owner?: string): ListPeople {
  const me = useMe()?.id;
  const mineToo = !owner || owner === me;
  const members = useListMembers(me && mineToo ? me : undefined);
  const snapshot = useCircleDevice((s) => (me && s.account === me ? s.last : null));
  const myColor = useMyColor((s) => s.color);
  const actors = entries.flatMap((e) => [e.addedBy, e.doneBy]).filter((x): x is string => !!x && x !== 'me');
  // Names are read only for a list someone else sees.
  const seenByOthers = !mineToo || members.length > 0;
  const key = seenByOthers ? [...new Set([owner ?? '', ...members, ...actors])].filter(Boolean).sort().join(',') : '';
  const [known, setKnown] = useState<Record<string, Profile | null>>({});
  useEffect(() => {
    if (!me || !key) return;
    let alive = true;
    for (const id of key.split(',')) void profileOf(id).then((p) => alive && setKnown((k) => (k[id] === p ? k : { ...k, [id]: p })));
    return () => {
      alive = false;
    };
  }, [key, me]);
  return useMemo(() => {
    if (!me) return NO_PEOPLE;
    const profiles = { ...snapshot?.profiles, ...Object.fromEntries(Object.entries(known).filter(([, p]) => p)) } as Record<string, Profile>;
    const nicknames = Object.fromEntries(Object.entries(snapshot?.words ?? {}).map(([id, w]) => [id, w.nickname ?? undefined]));
    return listPeople({ owner: owner ?? me, viewer: me, members: mineToo ? members : [], profiles, nicknames, myColor, entries, someone: tcircle.someone });
  }, [me, owner, mineToo, members, snapshot, known, myColor, entries]);
}

/** What the rows of one list read to say who did what; nothing outside a list someone else sees. */
export const ListPeopleContext = createContext<ListPeople>(NO_PEOPLE);
export const useListPeopleContext = () => useContext(ListPeopleContext);

/** A dot in the person's colour, then the words: "added by Manon", "taken by Lucas · 18:02". */
export function PersonLine({ person, text, testID }: { person?: ListPerson; text: string; testID?: string }) {
  const c = usePalette();
  return (
    <Row testID={testID} style={{ gap: 6 }}>
      {person ? <View aria-hidden style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: person.color }} /> : null}
      <Mono style={{ flexShrink: 1, color: c.muted, fontSize: 13 }}>{text}</Mono>
    </Row>
  );
}
