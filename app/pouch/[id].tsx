import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { dropped } from '@/components/Drop';
import { FoldCard, PageSummary } from '@/components/Flow';
import { ItemIcon } from '@/components/ItemIcon';
import { ListSendButton } from '@/components/ListSendButton';
import { PouchEditor } from '@/components/PouchEditor';
import { lineName, putBackNow } from '@/components/Pouches';
import { PushPrompt } from '@/components/PushPrompt';
import { TimeField } from '@/components/Reminders';
import { Body, Button, Card, Eyebrow, goBack, Mono, Muted, PageHeader, Pill, Row, Screen, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { longDay } from '@/lib/careFormat';
import { tpush } from '@/lib/i18n';
import { normTime } from '@/lib/itemTypes';
import { expirySoon, type LineView, linesOf, type Pouch, POUCH_ICON, pouchPreset, REMIND_AT, remindAt } from '@/lib/pouches';
import { usePouches, useShownPouches } from '@/lib/pouchesStore';
import { tpo } from '@/lib/pouchesText';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import { useToast } from '@/lib/toast';
import { useConfirm } from '@/lib/useConfirm';

const back = () => goBack('/stock?tab=pouches' as Href);

export default dropped(PouchScreen);

/** One pouch: what is to put back, what is in it. `/pouch/new` makes one. */
function PouchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const all = useShownPouches();
  if (!all) return null;
  if (id === 'new') {
    // Its page takes the place of the form, so that "back" leads to the list.
    return <PouchEditor pouches={all.pouches} items={all.items} onDone={(made) => (made ? router.replace(`/pouch/${encodeURIComponent(made)}` as Href) : back())} />;
  }
  const pouch = all.pouches.find((p) => p.id === id);
  if (!pouch) {
    return (
      <Screen>
        <PageHeader back onClose={back} />
        <Muted>{tpo.missing}</Muted>
      </Screen>
    );
  }
  return <PouchPage key={pouch.id} pouch={pouch} all={all} />;
}

function PouchPage({ pouch, all }: { pouch: Pouch; all: NonNullable<ReturnType<typeof useShownPouches>> }) {
  const [editing, setEditing] = useState(false);
  const [options, setOptions] = useState(false);
  const [armed, press, disarm] = useConfirm(tpo.removeSure);
  if (editing) return <PouchEditor pouch={pouch} pouches={all.pouches} items={all.items} onDone={() => setEditing(false)} />;

  const rows = linesOf(all.pouches, all.items, pouch.id);
  const missing = rows.filter((r) => r.missing > 0);
  const remove = () => {
    const gone = usePouches.getState().remove(pouch.id);
    if (gone) useToast.getState().show({ text: tpo.removed, action: tpo.undo, onUndo: gone.undo });
    back();
  };

  return (
    <Screen>
      <PageHeader
        back
        mark={<ItemIcon name={pouch.icon ?? POUCH_ICON} size={22} />}
        title={pouch.name}
        onClose={back}
        right={
          <Button
            variant="ghost"
            icon="ellipsis-horizontal"
            accessibilityLabel={tpo.options(pouch.name)}
            aria-expanded={options}
            onPress={() => {
              setOptions(!options);
              disarm();
            }}
          />
        }
      />
      {options ? (
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button
            compact
            variant="soft"
            icon="create-outline"
            label={tpo.edit}
            onPress={() => {
              setOptions(false);
              setEditing(true);
            }}
          />
          <Button compact variant="danger" icon="trash-outline" label={armed ? tpo.removeSure : tpo.remove} onPress={() => press(remove)} />
        </Row>
      ) : null}

      <PageSummary facts={`${tpo.linesN(rows.length)} · ${missing.length ? tpo.toPut(missing.length) : tpo.full.toLowerCase()}`} />

      {missing.length ? (
        <View testID="pouch-missing" style={{ gap: space.sm }}>
          <Eyebrow>{tpo.toPutTitle}</Eyebrow>
          <Card style={{ paddingVertical: space.xs, gap: 0 }}>
            {missing.map((r, i) => (
              <MissingRow key={r.key} pouchId={pouch.id} r={r} line={i > 0} />
            ))}
          </Card>
          {missing.some((r) => r.can > 0) ? <Button icon="checkmark-done" label={tpo.putAll} onPress={() => putBackNow(pouch.id, pouch.name)} /> : null}
        </View>
      ) : null}

      <View testID="pouch-inside" style={{ gap: space.sm }}>
        <Eyebrow>{tpo.inside}</Eyebrow>
        <Card style={{ paddingVertical: space.xs, gap: 0 }}>
          {rows.map((r, i) => (
            <InsideRow key={r.key} pouchId={pouch.id} r={r} line={i > 0} />
          ))}
        </Card>
      </View>

      <PouchReminder pouch={pouch} />
    </Screen>
  );
}

function MissingRow({ pouchId, r, line }: { pouchId: string; r: LineView; line: boolean }) {
  const c = usePalette();
  const name = lineName(r);
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm, minHeight: size.tap + 12, paddingVertical: space.xs, borderTopWidth: line ? 1 : 0, borderTopColor: c.line }}>
      <View style={{ flex: 1, minWidth: 130 }}>
        <Body numberOfLines={2}>{name}</Body>
        <Muted style={{ fontSize: 13 }}>{[tpo.ofMissing(r.missing), r.home === null ? '' : tpo.home(r.home)].filter(Boolean).join(' · ')}</Muted>
      </View>
      {r.can > 0 ? <Button compact variant="soft" icon="checkmark" label={tpo.put} accessibilityLabel={tpo.putOf(name)} onPress={() => putBackNow(pouchId, name, [r.key])} /> : null}
      {/* Not enough at home: onto the list it belongs to. */}
      {r.item && r.can < r.missing ? <ListSendButton item={r.item} /> : null}
    </Row>
  );
}

/** A line of the content; the rarer things are under its name, a tap away. */
function InsideRow({ pouchId, r, line }: { pouchId: string; r: LineView; line: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const name = lineName(r);
  const expiry = r.line.have > 0 ? expirySoon(r.item, Date.now()) : null;
  const more = r.line.have > 0 || !!r.item;
  const say = (text: string, onUndo: () => void) => useToast.getState().show({ text, action: tpo.undo, onUndo });
  const use = () => {
    const done = usePouches.getState().use(pouchId, r.key);
    if (done) say(done.kind === 'free' ? tpo.freeToast(name) : done.kind === 'changed' ? tpo.changedToast(name) : tpo.usedToast(name), done.undo);
  };
  const takeOut = () => {
    const done = usePouches.getState().takeOut(pouchId, r.key);
    if (done) say(r.item ? tpo.outToast(name) : tpo.freeToast(name), done.undo);
  };
  return (
    <View testID="pouch-line" style={{ borderTopWidth: line ? 1 : 0, borderTopColor: c.line }}>
      <Row style={{ gap: space.sm }}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={open}
          disabled={!more}
          onPress={() => setOpen(!open)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 12, paddingVertical: space.xs }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Row style={{ gap: space.sm }}>
              <Body numberOfLines={2} style={{ flexShrink: 1 }}>{name}</Body>
              <Mono style={{ color: r.missing ? c.warn : c.muted }}>{`${r.line.have}/${r.line.want}`}</Mono>
            </Row>
            {r.gone || !r.item ? <Muted style={{ fontSize: 13 }}>{r.gone ? tpo.gone : tpo.notStock}</Muted> : null}
            {expiry ? <Pill text={tpo.expires(longDay(expiry.at), expiry.past)} level={expiry.past ? 'now' : 'soon'} /> : null}
          </View>
        </Pressable>
        {r.line.have > 0 ? <Button compact variant="soft" label={tpo.used} accessibilityLabel={tpo.usedOf(name)} onPress={use} /> : null}
      </Row>
      {open && more ? (
        <Row style={{ flexWrap: 'wrap', gap: space.xs, paddingBottom: space.sm }}>
          {r.line.have > 0 ? <Button compact variant="ghost" icon="arrow-undo-outline" label={tpo.takeOut} onPress={takeOut} /> : null}
          {r.item ? <Button compact variant="ghost" icon="cube-outline" label={tpo.seeItem} onPress={() => router.push(`/item/${r.item!.id}` as Href)} /> : null}
        </Row>
      ) : null}
    </View>
  );
}

/** When to be reminded, on one line; changed or turned off inside. */
function PouchReminder({ pouch }: { pouch: Pouch }) {
  const { setRemind } = usePouches.getState();
  const mine = useResolvedReminders().filter((r) => r.preset === pouchPreset(pouch.id));
  // Moved from the reminder's own page: the line says when it really rings.
  const moved = useReminders((s) => s.reminders.find((r) => r.preset === pouchPreset(pouch.id))?.time);
  const time = remindAt(pouch) && (moved ?? remindAt(pouch));
  const [typed, setTyped] = useState(time ?? REMIND_AT);
  const valid = normTime(typed);
  return (
    <FoldCard testID="pouch-reminder" title={time ? tpo.remindAt(time) : tpo.remindOff}>
      <Muted style={{ fontSize: 13 }}>{tpo.remindHint}</Muted>
      <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: space.sm }}>
        <TimeField label={tpo.time} value={typed} onChange={setTyped} />
        <Button compact variant="soft" icon="checkmark" label={tpo.saveTime} disabled={!valid || valid === time} onPress={() => valid && setRemind(pouch.id, valid)} />
      </Row>
      {time ? <Button compact variant="ghost" icon="notifications-off-outline" label={tpo.stopRemind} onPress={() => setRemind(pouch.id, null)} style={{ alignSelf: 'flex-start' }} /> : null}
      {time ? <PushPrompt text={tpush.offReminder} list={mine} /> : null}
    </FoldCard>
  );
}
