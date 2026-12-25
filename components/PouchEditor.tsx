import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Fold } from '@/components/Flow';
import { Segments } from '@/components/GoalsBits';
import { IconField } from '@/components/ItemIcon';
import { StepperField } from '@/components/StepperField';
import { Body, Button, Card, Eyebrow, Field, Icon, IconButton, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { tName } from '@/lib/i18n';
import { normalize } from '@/lib/lists';
import { lineKey, linesAllowed, linesOf, MAX_COUNT, MAX_NAME, mostIn, type Pouch, POUCH_ICON, type PouchLine, suggested } from '@/lib/pouches';
import { type PouchDraft, usePouches } from '@/lib/pouchesStore';
import { tpo } from '@/lib/pouchesText';
import type { Item } from '@/lib/predict';

type Fill = 'full' | 'none' | 'count';
/** Lines shown before "see the others", and items before a search field is worth it. */
const FIRST = 8;
const NEW: readonly Item[] = [];

/** A pouch's name, icon and content; for a new one, what is in it now. `pouches`: all of them, as shown. */
export function PouchEditor({ pouch, pouches, items, onDone }: { pouch?: Pouch; pouches: Pouch[]; items: Item[]; onDone: (id?: string) => void }) {
  const c = usePalette();
  const diabetes = useHasDiabetes();
  const [start] = useState(() => ({ name: pouch?.name ?? (pouches.length ? '' : tpo.defaultName), icon: pouch?.icon, lines: pouch?.lines ?? [], fill: 'full' as Fill }));
  const [name, setName] = useState(start.name);
  const [icon, setIcon] = useState(start.icon);
  const [lines, setLines] = useState<PouchLine[]>(start.lines);
  const [fill, setFill] = useState<Fill>(start.fill);
  const [recount, setRecount] = useState(false);
  const [q, setQ] = useState('');
  const [other, setOther] = useState('');
  const dirty = useDirty(start, { name, icon, lines, fill });
  const { leave, dialog } = useLeaveGuard(dirty);

  // What is already in it first, then by name: the order of when the page opened, so nothing moves under the finger.
  const [order] = useState(() => {
    const inIt = new Set(start.lines.map((l) => l.itemId));
    return [...items].sort((a, b) => Number(inIt.has(b.id)) - Number(inIt.has(a.id)) || tName(a.name).localeCompare(tName(b.name))).map((i) => i.id);
  });
  const stock = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i]));
    return order.map((id) => byId.get(id)).filter((i): i is Item => !!i);
  }, [order, items]);
  const found = q.trim() ? stock.filter((i) => normalize(tName(i.name)).includes(normalize(q))) : stock;
  const offers = useMemo(() => (pouch || !diabetes ? NEW : suggested(items)), [pouch, diabetes, items]).filter((i) => !lines.some((l) => l.itemId === i.id));
  // Not in the stock, or no longer there.
  const others = lines.filter((l) => !l.itemId || !items.some((i) => i.id === l.itemId));

  const full = lines.length >= linesAllowed(pouches, pouch?.id);
  const most = (l: PouchLine) => (l.itemId && items.some((i) => i.id === l.itemId) ? mostIn(pouches, items, l.itemId, pouch?.id) : MAX_COUNT);
  const counting = pouch ? recount : fill === 'count';
  const patch = (key: string, p: Partial<PouchLine>) => setLines((ls) => ls.map((l) => (lineKey(l) === key ? { ...l, ...p } : l)));
  const drop = (key: string) => setLines((ls) => ls.filter((l) => lineKey(l) !== key));
  const take = (list: readonly Item[]) => setLines((ls) => [...ls, ...list.map((i) => ({ itemId: i.id, name: i.name, want: 1, have: 0 }))].slice(0, linesAllowed(pouches, pouch?.id)));
  const typed = other.trim().slice(0, MAX_NAME);
  const addOther = () => {
    if (!typed || full || lines.some((l) => lineKey(l) === lineKey({ name: typed }))) return;
    setLines([...lines, { name: typed, want: 1, have: 0 }]);
    setOther('');
  };

  const save = () => {
    // Used or filled meanwhile, here or on another device: only a recount replaces what is in it.
    const now = new Map(pouch ? linesOf(pouches, items, pouch.id).map((r) => [r.key, r.line.have]) : []);
    const have = (l: PouchLine) => {
      if (counting) return Math.min(l.have, most(l));
      if (pouch) return now.get(lineKey(l)) ?? 0;
      return fill === 'full' ? Math.min(l.want, most(l)) : 0;
    };
    const draft: PouchDraft = { ...(pouch ? { id: pouch.id } : {}), name: name.trim(), icon, lines: lines.map((l) => ({ ...l, have: have(l) })) };
    onDone(usePouches.getState().save(draft));
  };

  const steppers = (l: PouchLine, label: string) => (
    <StepperField name={tpo.want(label)} value={l.want} min={1} max={MAX_COUNT} onChange={(n) => patch(lineKey(l), { want: Math.round(n) })} />
  );
  const counted = (l: PouchLine, label: string) =>
    counting ? (
      <Row style={{ justifyContent: 'space-between', paddingLeft: 36, paddingBottom: space.sm }}>
        <Muted style={{ flex: 1 }}>{tpo.haveNow}</Muted>
        <StepperField name={tpo.have(label)} value={Math.min(l.have, most(l))} max={most(l)} onChange={(n) => patch(lineKey(l), { have: Math.floor(n) })} />
      </Row>
    ) : null;

  return (
    <Screen>
      <PageHeader back title={pouch ? tpo.editTitle : tpo.newTitle} guarded onClose={() => leave(() => onDone())} />

      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Field label={tpo.name} value={name} onChangeText={setName} placeholder={tpo.namePh} maxLength={MAX_NAME} />
        <IconField value={icon} auto={POUCH_ICON} onChange={setIcon} />
      </Row>

      <View style={{ gap: space.sm }}>
        <Eyebrow>{tpo.fromStock}</Eyebrow>
        {offers.length ? (
          <Row testID="pouch-offer" style={{ gap: space.sm }}>
            <Muted style={{ flex: 1, fontSize: 13 }}>{tpo.suggest(offers.map((i) => tName(i.name)).join(', '))}</Muted>
            <Button compact variant="soft" icon="checkmark-done" label={tpo.suggestAdd} disabled={full} onPress={() => take(offers)} />
          </Row>
        ) : null}
        {stock.length > FIRST ? <Row><Field bare label={tpo.search} value={q} onChangeText={setQ} autoComplete="off" inputMode="search" enterKeyHint="search" /></Row> : null}
        {!stock.length || !found.length ? (
          <Muted>{stock.length ? tpo.noFind : tpo.noStock}</Muted>
        ) : (
          <Card testID="pouch-stock" style={{ paddingVertical: space.xs, gap: 0 }}>
            <Fold key={q} items={found} first={Math.max(FIRST, start.lines.length)}>
              {(i, n) => {
                const line = lines.find((l) => l.itemId === i.id);
                const label = tName(i.name);
                const off = !line && full;
                return (
                  <View key={i.id} style={{ borderTopWidth: n ? 1 : 0, borderTopColor: c.line }}>
                    <Row style={{ gap: space.sm }}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={label}
                        accessibilityState={{ checked: !!line, disabled: off }}
                        aria-checked={!!line}
                        disabled={off}
                        onPress={() => (line ? drop(lineKey(line)) : take([i]))}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 12, opacity: off ? 0.5 : 1 }}>
                        <Icon name={line ? 'checkbox' : 'square-outline'} size={24} color={line ? c.accentText : c.muted} />
                        <View style={{ flex: 1, paddingVertical: space.xs }}>
                          <Body numberOfLines={2}>{label}</Body>
                          <Muted numberOfLines={1} style={{ fontSize: 13 }}>{tpo.inStock(i.qty, i.unit)}</Muted>
                        </View>
                      </Pressable>
                      {line ? steppers(line, label) : null}
                    </Row>
                    {line ? counted(line, label) : null}
                  </View>
                );
              }}
            </Fold>
          </Card>
        )}
      </View>

      <View style={{ gap: space.sm }}>
        <Eyebrow>{tpo.other}</Eyebrow>
        {others.length ? (
          <Card testID="pouch-others" style={{ paddingVertical: space.xs, gap: 0 }}>
            {others.map((l, n) => {
              const label = tName(l.name);
              return (
                <View key={lineKey(l)} style={{ borderTopWidth: n ? 1 : 0, borderTopColor: c.line }}>
                  <Row style={{ gap: space.sm, minHeight: size.tap + 12 }}>
                    <View style={{ flex: 1 }}>
                      <Body numberOfLines={2}>{label}</Body>
                      {l.itemId ? <Muted style={{ fontSize: 13 }}>{tpo.gone}</Muted> : null}
                    </View>
                    {steppers(l, label)}
                    <IconButton tone="ghost" icon="close" label={tpo.dropLine(label)} onPress={() => drop(lineKey(l))} />
                  </Row>
                  {counted(l, label)}
                </View>
              );
            })}
          </Card>
        ) : null}
        {full ? (
          <Muted>{tpo.tooMany}</Muted>
        ) : (
          <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
            <Field label={tpo.otherField} value={other} onChangeText={setOther} placeholder={tpo.otherPh} maxLength={MAX_NAME} onSubmitEditing={addOther} />
            <Button compact variant="soft" icon="add" label={tpo.addOther} disabled={!typed} onPress={addOther} />
          </Row>
        )}
      </View>

      {!lines.length ? null : pouch ? (
        recount ? null : <Button compact variant="ghost" icon="create-outline" label={tpo.recount} onPress={() => setRecount(true)} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <View testID="pouch-now" style={{ gap: space.sm }}>
          <Eyebrow>{tpo.now}</Eyebrow>
          <Segments options={(['full', 'none', 'count'] as const).map((key) => ({ key, label: tpo.fills[key] }))} value={fill} onChange={setFill} />
          {fill === 'full' && lines.some((l) => l.want > most(l)) ? <Muted style={{ fontSize: 13 }}>{tpo.limited}</Muted> : null}
        </View>
      )}

      <SaveBar disabled={!name.trim() || !lines.length || (!!pouch && !dirty)} onSave={save} />
      {dialog}
    </Screen>
  );
}
