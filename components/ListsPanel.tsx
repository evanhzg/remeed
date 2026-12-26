import { router } from 'expo-router';
import { ForRow, NamePill, PersonSwitch, useShowName } from '@/components/People';
import { tfor } from '@/lib/forText';
import { isListShown } from '@/lib/people';
import { newTag, useShowFor } from '@/lib/showForStore';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Sheet } from '@/components/GoalsBits';
import { Disc, Fill, Grid, GridToggle } from '@/components/Tinted';
import { Body, Button, Empty, Eyebrow, Field, FieldLabel, Icon, Mono, Muted, Row, SaveBar, usePalette, type IconName } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { euros } from '@/lib/costsText';
import { TEMPLATES } from '@/lib/exercises';
import { isFr, tcircle, tcs, tl, two } from '@/lib/i18n';
import { useMe } from '@/lib/circleApi';
import { openable, ownersFor, queueFor, type SharedOwner, useSharedLists } from '@/lib/sharedLists';
import { NotSent, useSharedListsLive } from '@/components/SharedLists';
import { useCurrentEntries } from '@/components/ListSource';
import { type List, type ListItem, type ListKind, listTotals, sortLists, splitEntries } from '@/lib/lists';
import { useLists, useListsReady } from '@/lib/listsStore';
import { tlx } from '@/lib/listsText';
import { tplan } from '@/lib/planText';
import { usePlanView } from '@/lib/planView';
import { KIND_ACCENT, tintOf } from '@/lib/tint';
import { blocksOf, buildPlan, estimateSec, exercisesOf, sessionsOf } from '@/lib/workout';
import { dayText } from '@/lib/workoutText';

export const LIST_ICONS: Record<ListKind, IconName> = { groceries: 'cart-outline', pharmacy: 'medkit-outline', todo: 'checkbox-outline', custom: 'list-outline', workout: 'barbell-outline' };

/** Plan → Listes: a card per list, in the colour of its kind, as lines or as a grid. Renaming and deleting are inside each list. */
export function ListsPanel() {
  const ready = useListsReady();
  const all = useLists((s) => s.lists);
  // One person's lists only, when chosen on the switch (as on Stock and Plan).
  const show = useShowFor();
  const showName = useShowName(show);
  const lists = all.filter((l) => isListShown(show, l));
  const [adding, setAdding] = useState(false);
  const grid = usePlanView((s) => !!s.grid.lists);
  if (!ready) return null;

  const cards = sortLists(lists).map((l) => <ListCard key={l.id} list={l} tile={grid} />);
  return (
    <View style={{ gap: space.md }}>
      {all.length > 0 ? <PersonSwitch /> : null}
      {all.length > 0 && lists.length === 0 ? (
        <Muted>{tfor.nothingFor(showName)}</Muted>
      ) : lists.length === 0 ? (
        <Empty icon="list-outline" scene="circle" title={tl.noLists} />
      ) : (
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
          <Eyebrow>{tplan.lists(lists.length)}</Eyebrow>
          <GridToggle what="lists" />
        </Row>
      )}
      {lists.length > 0 && (grid ? <Grid>{cards}</Grid> : <View style={{ gap: space.sm }}>{cards}</View>)}
      <Button variant="soft" icon="add" label={tl.newList} onPress={() => setAdding(true)} />
      <SharedWithMe tile={grid} />
      <Sheet open={adding} title={tl.newList} onClose={() => setAdding(false)} testID="new-list-sheet">
        {adding && <NewList close={() => setAdding(false)} />}
      </Sheet>
    </View>
  );
}

/** What kind it is, then its name. */
function NewList({ close }: { close: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ListKind>('groceries');
  // Workouts: a ready-made routine to start from, '' = blank.
  const [template, setTemplate] = useState('full');
  // For whom: the person shown on the switch, unless chosen here.
  const [forTag, setFor] = useState(newTag);
  const model = kind === 'workout' ? TEMPLATES.find((x) => x.id === template) : undefined;
  // A routine started from a model is named after it unless told otherwise.
  const title = name.trim() || (model ? (isFr ? model.fr : model.en) : '');

  const create = () => {
    if (!title) return;
    const id = kind === 'workout' ? useLists.getState().addRoutine(title, template || undefined) : useLists.getState().addList(title, kind);
    if (forTag) useLists.getState().setListFor(id, forTag);
    close();
    router.push(`/lists/${id}`);
  };

  return (
    <View style={{ gap: space.md }}>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {(['groceries', 'pharmacy', 'todo', 'workout', 'custom'] as const).map((k) => (
          <Chip key={k} label={k === 'pharmacy' ? tcs.pharmacy : k === 'workout' ? two.kind : tl.kinds[k]} on={k === kind} onPress={() => setKind(k)} />
        ))}
      </Row>
      {kind === 'workout' && (
        <View style={{ gap: space.sm }}>
          <FieldLabel>{two.startFrom}</FieldLabel>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {[...TEMPLATES, { id: '', fr: two.blank, en: two.blank }].map((m) => (
              <Chip key={m.id} label={isFr ? m.fr : m.en} on={m.id === template} onPress={() => setTemplate(m.id)} />
            ))}
          </Row>
        </View>
      )}
      <Row>
        <Field label={tl.listName} value={name} onChangeText={setName} onSubmitEditing={create} autoFocus placeholder={model ? title : undefined} />
      </Row>
      <ForRow value={forTag} onChange={setFor} />
      <SaveBar inline icon="checkmark" label={tl.create} onSave={create} disabled={!title} />
    </View>
  );
}

/** "6 exercices · environ 35 min · dernière : lundi". */
function routineFacts(list: List, entries: ListItem[]): string {
  const items = exercisesOf(entries, list.id);
  const last = sessionsOf(entries, list.id)[0];
  return [two.facts(items.length, Math.max(1, Math.round(estimateSec(buildPlan(blocksOf(list.chapters, items))) / 60))), last ? two.lastDone(dayText(last.session.startedAt)) : ''].filter(Boolean).join(' · ');
}

/** "3 à prendre · 12,40 €". */
function listFacts(list: List, entries: ListItem[]): string {
  const { open, home, done } = splitEntries(entries, list.id);
  if (!open.length && !home.length && !done.length) return tl.empty;
  const shop = list.kind === 'groceries' || list.kind === 'pharmacy';
  const remaining = (n: number) => (list.kind === 'todo' ? tlx.tasksLeft(n) : tl.left(n));
  if (!open.length) return shop ? tlx.allTaken : remaining(0);
  const { left } = listTotals(open);
  return [shop ? tlx.toGet(open.length) : remaining(open.length), left ? euros(left) : ''].filter(Boolean).join(' · ');
}

/** Plan → Lists, under my own: the lists others share with me, each with whose it is. Nothing signed out or with none. */
function SharedWithMe({ tile }: { tile: boolean }) {
  const me = useMe()?.id;
  useSharedListsLive(me);
  const owners = useSharedLists((s) => ownersFor(s, me));
  const queue = useSharedLists((s) => queueFor(s, me));
  const cards = owners.flatMap((o) => sortLists(openable(o)).map((l) => <ListCard key={`${o.id}/${l.id}`} list={l} tile={tile} owner={o} />));
  // Changes refused for a list that is no longer here: said here, since its screen is gone.
  const gone = queue.filter((w) => w.state === 'refused' && !owners.some((o) => o.id === w.owner && o.lists.some((l) => l.id === w.entry.listId)));
  if (!cards.length && !gone.length) return null;
  return (
    <View testID="shared-lists" style={{ gap: space.sm, marginTop: space.md }}>
      <Eyebrow>{tlx.sharedWithMe}</Eyebrow>
      <NotSent items={gone} />
      {tile ? <Grid>{cards}</Grid> : <View style={{ gap: space.sm }}>{cards}</View>}
    </View>
  );
}

/** Its colour fills up as things are ticked. `owner`: someone else's list, from the copy of what they share. */
function ListCard({ list, tile, owner }: { list: List; tile: boolean; owner?: SharedOwner }) {
  const c = usePalette();
  const accent = KIND_ACCENT[list.kind];
  const t = tintOf(c, accent);
  const own = useLists((s) => s.entries);
  const entries = useCurrentEntries(list, owner?.entries ?? own);
  const { open, home, done } = splitEntries(entries, list.id);
  const share = list.kind !== 'workout' && done.length ? done.length / (open.length + done.length) : 0;
  const over = share === 1 && !home.length;
  const facts = list.kind === 'workout' ? routineFacts(list, entries) : listFacts(list, entries);
  const disc = <Disc icon={list.icon ?? LIST_ICONS[list.kind]} accent={accent} size={44} />;
  const words = (
    <View style={{ flex: tile ? undefined : 1, gap: 4 }}>
      <Body style={{ fontSize: 17, fontFamily: font.textMedium }}>
        {list.name}
      </Body>
      {list.for ? <NamePill tag={list.for} /> : null}
      {owner ? <Mono testID="list-owner" style={{ color: c.ink2, fontSize: 13 }}>{tlx.whose(owner.name || tcircle.someone)}</Mono> : null}
      <Mono style={{ color: c.ink2, fontSize: 13 }}>{facts}</Mono>
    </View>
  );
  const end = over ? <Icon name="checkmark-circle" size={22} color={c.success} /> : <Icon name="chevron-forward" size={18} color={c.ink2} />;

  return (
    <View testID="list-card" style={{ flexGrow: 1, borderRadius: 20, borderWidth: 1, borderColor: t.line, backgroundColor: t.soft, overflow: 'hidden' }}>
      <Fill value={share} color={t.fill} />
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push(owner ? `/lists/${list.id}?owner=${owner.id}` : `/lists/${list.id}`)}
        style={({ pressed }) => [
          { gap: space.md, padding: space.md, backgroundColor: pressed ? t.fill : 'transparent' },
          tile ? { flexGrow: 1, minHeight: 138, justifyContent: 'space-between' } : { flexDirection: 'row', alignItems: 'center', minHeight: size.tap + 24 },
        ]}>
        {tile ? (
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            {disc}
            {end}
          </Row>
        ) : (
          disc
        )}
        {words}
        {tile ? null : end}
      </Pressable>
    </View>
  );
}
