import { router, useLocalSearchParams } from 'expo-router';
import { ForRow, NamePill } from '@/components/People';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { tfl } from '@/lib/flowText';
import { BoxRestock } from '@/components/BoxRestock';
import { Prop3D } from '@/components/Prop3D';
import { Paged } from '@/components/Flow';
import { PageTabs } from '@/components/PageTabs';
import { DiscussionButton } from '@/components/CircleDiscussion';
import { defaultIcon } from '@/lib/icons';
import { tic } from '@/lib/iconsText';
import { longDay } from '@/lib/careFormat';
import { tscan } from '@/lib/scanText';
import { cardInfo } from '@/components/ItemCard';
import { KeepToMyself, MoveBy } from '@/components/Household';
import { ItemPouches } from '@/components/Pouches';
import { ItemRx } from '@/components/ItemRx';
import { useRx } from '@/lib/rxStore';
import { SharedItem } from '@/components/SharedItem';
import { useMe } from '@/lib/circleApi';
import { useNames } from '@/lib/householdApi';
import { AmountField } from '@/components/AmountField';
import { ExpiryField } from '@/components/DateField';
import { buildDetails, cyclic, detailsValid, formChangedAt, formTimes, initDetailsForm, TypeEditor, TypeSummary } from '@/components/ItemDetails';
import { IconField } from '@/components/ItemIcon';
import { Body, Button, Card, Eyebrow, Field, Mono, Muted, PageHeader, Pill, Ring, Row, SaveBar, Screen, Stepper, Title, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { moveSource, staleIntakeDays, todaysIntakes } from '@/lib/consume';
import { uncompleteReminder } from '@/lib/consumeActions';
import { tdose } from '@/lib/doseText';
import { reconcileIntakes, reconciles } from '@/lib/intakes';
import { useToast } from '@/lib/toast';
import { ListSendButton } from '@/components/ListSendButton';
import { useLists } from '@/lib/listsStore';
import { listKindFor } from '@/lib/lists';
import { num as fmtNum, t, tcs, tit, tName, tpk, ts, tsv, tval, unitFor, showTime, dateLocale, num, HM } from '@/lib/i18n';
import { amountOf, anyInvalid, type Rule, RULES } from '@/lib/input';
import { categoriesOf, cleanCategory, MAX_CATEGORY } from '@/lib/stockView';
import { boxSuggestion, derivedBefore, intakeReminders, medicationUsage, nextSite, posologyUsage, resolveItem, sitesFor, typeOf, upcomingIntakes, usageFromNow, dayOf } from '@/lib/itemTypes';
import { expiryAt } from '@/lib/expiry';
import { boxWord } from '@/lib/packs';
import { fill, type Item } from '@/lib/predict';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';
import type { Reminder } from '@/lib/reminders';
import { NoRing } from '@/components/PushPrompt';
import { TEMPLATES, useStore } from '@/lib/store';
import { changeItem, deleteItem, recountStock, stepStock } from '@/lib/undo';
import { tun } from '@/lib/undoText';
import { tes } from '@/lib/estimateText';
import { useConfirm } from '@/lib/useConfirm';
import { MoveRow } from '@/components/MoveRow';

/** A figure for a field: no binary tail (0.2 pens × 300 U is 60). */
const shown = (n: number) => String(Math.round(n * 1000) / 1000);

/** The form of an item. Every N days, the date shown is the next dose as its reminders will ring it. */
function detailsForm(item: Item, reminders: Reminder[]): Record<string, string> {
  const form = initDetailsForm(item);
  if (!cyclic(typeOf(item), form)) return form;
  const next = upcomingIntakes(item, reminders, Date.now(), 1)[0];
  return next === undefined ? form : { ...form, startDay: dayOf(next) };
}

/** One of my items, or with `owner` one of someone who shares their stock with me. */
export default function ItemScreen() {
  const { id, owner } = useLocalSearchParams<{ id: string; owner?: string }>();
  const me = useMe();
  if (!owner) return <MyItem id={id} />;
  if (me === undefined) return null;
  return me?.id === owner ? <MyItem id={id} /> : <SharedItem key={`${owner}/${id}`} owner={owner} id={id} me={me?.id} />;
}

function MyItem({ id }: { id: string }) {
  const c = usePalette();
  const me = useMe();
  const item = useStore((s) => s.items.find((i) => i.id === id));
  const allMoves = useStore((s) => s.moves);
  const allItems = useStore((s) => s.items);
  const moves = useMemo(() => allMoves.filter((m) => m.itemId === id), [allMoves, id]);
  const who = useNames(moves.map((m) => m.by));
  const entries = useDiabetes((st) => st.entries);
  const reminders = useReminders((st) => st.reminders);
  const resolvedReminders = useResolvedReminders();
  const lists = useLists((st) => st.lists);
  // How many there are, and what is set: two halves of the page, the one used every day first.
  const [part, setPart] = useState<'stock' | 'details'>('stock');
  const [taps, setTaps] = useState(0);
  const [counting, setCounting] = useState<string | null>(null);
  // "Recompter" on a card opens the page with the count field ready.
  const { count: asked } = useLocalSearchParams<{ count?: string }>();
  const askedCount = useRef(false);
  const { update } = useStore.getState();

  const [form, setForm] = useState<Record<string, string>>({});
  const [times, setTimes] = useState<string[]>([]);
  const [remindersMsg, setRemindersMsg] = useState<string | null>(null);
  const rxList = useRx((s) => s.list);
  const [confirmDelete, pressDelete] = useConfirm();
  // The form as last loaded or saved: Save stays grey while the form matches it.
  const [base, setBase] = useState<{ form: Record<string, string>; times: string[] } | null>(null);
  useEffect(() => {
    if (!item) return;
    const loaded: Record<string, string> = {
      name: tName(item.name),
      unit: item.unit,
      usagePerDay: item.usagePerDay?.toString() ?? '',
      // Insulin is thought of in units, not in pens.
      // No size yet: left out, so that it follows the stored use once the size is typed.
      ...(item.details?.unitsPerContainer ? { unitsPerDay: item.usagePerDay ? shown(item.usagePerDay * item.details.unitsPerContainer) : '' } : {}),
      changeEveryDays: item.changeEveryDays?.toString() ?? '',
      minQty: item.minQty.toString(),
      leadDays: item.leadDays.toString(),
      boxSize: item.box?.size.toString() ?? '',
      boxLabel: item.box?.label ?? '',
      category: item.category ?? '',
      brand: item.brand ?? '',
      variant: item.variant ?? '',
      icon: item.icon,
      ...detailsForm(item, useReminders.getState().reminders),
    };
    setForm(loaded);
    setTimes(item.details?.times ?? []);
    setBase({ form: loaded, times: item.details?.times ?? [] });
  }, [item?.id]);
  // The date and site also change from outside the form (a change, its undo, the history): those fields follow.
  const last = useRef<{ id: string; form: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!item) return;
    const next = detailsForm(item, reminders);
    const before = last.current;
    last.current = { id: item.id, form: next };
    if (before?.id !== item.id) return;
    const moved = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== before.form[k]));
    if (!Object.keys(moved).length) return;
    setForm((f) => ({ ...f, ...moved }));
    setBase((b) => (b ? { ...b, form: { ...b.form, ...moved } } : b));
  }, [item?.id, item?.lastChangedAt, item?.details, item?.expiresAt, reminders]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/stock'));
  const dirty = useDirty(base, { form, times }) && !!base;
  const { leave, dialog } = useLeaveGuard(dirty);
  useEffect(() => {
    if (!asked || askedCount.current || !item) return;
    askedCount.current = true;
    const seen = resolveItem(item, useDiabetes.getState().entries, useStore.getState().moves, Date.now());
    setCounting(String(Math.round(seen.qty * 10) / 10));
  }, [asked, item]);
  if (!item) {
    return (
      <Screen>
        <PageHeader back onClose={close} />
      </Screen>
    );
  }

  const categories = categoriesOf(allItems);
  const type = typeOf(item);
  const covered = !!rxList?.some((r) => r.items.includes(item.id));
  const now = Date.now();
  const resolved = resolveItem(item, entries, allMoves, now);
  const info = cardInfo(item, entries, allMoves, now);
  // What the count field starts from: the estimate when there is one.
  const likely = String(Math.round((info.estimate ? resolved.qty : item.qty) * 10) / 10);
  const intakes = todaysIntakes(reminders, allMoves, item.id, now);
  const stale = staleIntakeDays(item, reminders, allMoves, now);
  const listName = (lid: string) => lists.find((l) => l.id === lid)?.name;
  // A card when the count is in doubt, a plain button otherwise.
  const CountBox = stale !== null ? Card : View;
  const timed = type === 'sensor' || type === 'pumpSite';
  // Stock use per day is typed by hand unless the posologie or the dose log gives it.
  const derivedUsage = type === 'insulin' ? resolved.usagePerDay !== item.usagePerDay || !!resolved.usagePerDay : type === 'medication' ? posologyUsage(buildDetails(type, item.details, form, times), form.unit || item.unit, now) !== undefined : false;
  const showChangeEvery = timed || type === 'other' || !!item.changeEveryDays;
  const showPerDay = !timed && !(type === 'medication' && derivedUsage);
  // Insulin with a size per pen is typed in units a day; without one, in pens.
  const perContainer = type === 'insulin' ? amountOf(form.unitsPerContainer, RULES.container) : undefined;
  const pens = amountOf(form.usagePerDay, RULES.perDay);
  const unitsPerDay = form.unitsPerDay ?? (perContainer && pens !== undefined ? shown(pens * perContainer) : (form.usagePerDay ?? ''));
  // A figure the posologie gave, and no longer can, isn't shown as if someone had typed it.
  const outdated = type === 'medication' && !derivedUsage && form.usagePerDay === base?.form.usagePerDay && derivedBefore(item);
  // What is on screen and can't be saved as typed: Save waits.
  const numbers: [string | undefined, Rule][] = [
    ...(showPerDay ? [(perContainer ? [unitsPerDay, RULES.unitsPerDay] : [outdated ? '' : form.usagePerDay, RULES.perDay]) as [string | undefined, Rule]] : []),
    ...(showChangeEvery ? [[form.changeEveryDays, RULES.cycle] as [string | undefined, Rule]] : []),
    [form.minQty, RULES.stock],
    [form.leadDays, RULES.lead],
    [form.boxSize, RULES.box],
  ];
  const valid = !anyInvalid(...numbers) && detailsValid(type, form, covered);
  const suggested = boxSuggestion(item);
  // Without one of its own: the one its name gives, else its kind's.
  const autoIcon = defaultIcon(form.name ?? item.name) ?? TEMPLATES.find((x) => x.type === type)?.icon ?? 'cube-outline';
  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  // What the posologie or the units a day give, else what was typed.
  const usageFor = (details: ReturnType<typeof buildDetails>, unit: string) => {
    if (type === 'medication') {
      const typed = showPerDay || outdated ? amountOf(form.usagePerDay, RULES.perDay) : item.usagePerDay;
      return medicationUsage(item, { details, unit }, typed, form.usagePerDay !== base?.form.usagePerDay, now);
    }
    if (!showPerDay) return item.usagePerDay;
    const units = amountOf(unitsPerDay, RULES.unitsPerDay);
    const typed = perContainer ? (units === undefined ? undefined : units / perContainer) : amountOf(form.usagePerDay, RULES.perDay);
    return typed || undefined;
  };
  /** The form now holds what is saved: a pending time joins the list. */
  const saved = (details: ReturnType<typeof buildDetails>, usage: number | undefined) => {
    const next = { ...form, newTime: '', usagePerDay: usage?.toString() ?? '' };
    const list = type === 'medication' ? formTimes(form, times) : times;
    setForm(next);
    setTimes(list);
    return { form: next, times: list };
  };
  const save = () => {
    if (!valid) return;
    const details = buildDetails(type, item.details, form, times);
    const unit = form.unit?.trim() || item.unit;
    const usage = usageFor(details, unit);
    const boxSize = amountOf(form.boxSize, RULES.box) ?? 0;
    const patch: Partial<Item> = {
      type,
      details,
      name: form.name?.trim() || item.name,
      unit,
      // Medication use follows the posologie (stored, so sync and push see it too).
      usagePerDay: usage,
      changeEveryDays: showChangeEvery ? amountOf(form.changeEveryDays, RULES.cycle) || undefined : item.changeEveryDays,
      category: cleanCategory(form.category),
      minQty: amountOf(form.minQty) ?? 0,
      leadDays: amountOf(form.leadDays, RULES.lead) ?? 0,
      box: boxSize ? { size: boxSize, label: form.boxLabel?.trim() || undefined } : undefined,
      brand: form.brand?.trim() || undefined,
      variant: form.variant?.trim() || undefined,
      icon: form.icon || item.icon,
      // The same day as stored: the moment stays.
      expiresAt: item.expiresAt && form.expiry === dayOf(item.expiresAt) ? item.expiresAt : expiryAt(form.expiry),
    };
    const typed = timed ? formChangedAt(form, item.lastChangedAt) : undefined;
    if (typed) patch.lastChangedAt = typed;
    else if (patch.changeEveryDays && !item.lastChangedAt) patch.lastChangedAt = Date.now();
    update(item.id, usageFromNow(item, patch, entries, useStore.getState().moves, Date.now()));
    if (type === 'medication') followReminders(details, patch.name!, unit);
    // Stay on the item: the form is now what is saved, so Save greys out again.
    setBase(saved(details, usage));
  };
  // Intake reminders follow what was just saved, and say so.
  const followReminders = (details: NonNullable<Item['details']>, name: string, unit: string) => {
    const store = useReminders.getState();
    const change = reconcileIntakes(item, { name: item.name, unit: item.unit, details: { ...item.details, startDay: base?.form.startDay || item.details?.startDay } }, { name, unit, details }, store.reminders, Date.now(), fmtNum, unitFor);
    if (!reconciles(change)) return 0;
    change.remove.forEach(store.remove);
    change.update.forEach((u) => store.update(u.id, u.patch));
    change.add.forEach((r) => store.add(r));
    const times = useReminders.getState().reminders.filter((r) => r.preset?.startsWith(`med:${item.id}:`)).map((r) => r.time).sort().join(', ');
    useToast.getState().show({ text: tdose.updated(times), action: tdose.see, icon: 'chevron-forward', onUndo: () => router.push('/plan'), ms: 8000 });
    return change.add.length;
  };
  const createReminders = () => {
    const details = buildDetails(type, item.details, form, times);
    const usage = usageFor(details, form.unit?.trim() || item.unit);
    update(item.id, usageFromNow(item, { details, usagePerDay: usage }, entries, useStore.getState().moves, Date.now()));
    const { form: next } = saved(details, usage);
    // Saved, not typed: a later change of unit may still drop it.
    setBase((b) => (b ? { ...b, form: { ...b.form, usagePerDay: next.usagePerDay } } : b));
    const added = followReminders(details, form.name?.trim() || item.name, form.unit?.trim() || item.unit);
    const store = useReminders.getState();
    const made = intakeReminders({ id: item.id, name: form.name?.trim() || item.name }, details, store.reminders, Date.now(), item.createdAt, fmtNum, unitFor);
    made.forEach((r) => store.add(r));
    const count = made.length + added;
    setRemindersMsg(count ? tit.remindersDone(count) : tit.remindersUpToDate);
  };
  const ring = <Ring value={fill(resolved)} level={info.level} icon={item.icon} sizePx={72} />;
  // Tablets, capsules…: a blister that empties with the stock. Drops and syrups stay a ring.
  const inBlister = type === 'medication' && !/^(ml|cl|g|mg|gouttes?|drops?|doses?|flacons?)$/i.test(item.unit.trim());
  const tap = (d: number) => {
    stepStock(item.id, d);
    setTaps((n) => n + 1);
  };
  const fmt = (ts: number) =>
    new Date(ts).toLocaleString(dateLocale, { day: 'numeric', month: 'short', ...HM, ...(new Date(ts).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });

  return (
    <Screen>
      <PageHeader
        name={tName(item.name)}
        back
        guarded onClose={() => leave(close)}
        right={
          <Row>
          <DiscussionButton kind="item" id={item.id} title={tName(item.name)} />
          <Button
            variant="danger"
            compact
            icon="trash-outline"
            label={confirmDelete ? t.confirmDelete : t.delete}
            onPress={() =>
              pressDelete(() => {
                deleteItem(item.id);
                close();
              })
            }
          />
          </Row>
        }
      />

      <Row style={{ flexWrap: 'wrap', gap: space.lg }}>
        {inBlister ? (
          <Prop3D scene="blister" size={112} count={Math.min(8, Math.max(0, Math.ceil(item.qty)))} pokes={taps} fallback={ring} />
        ) : (
          ring
        )}
        <View style={{ flex: 1, minWidth: 140, gap: space.sm }}>
          <Title>{tName(item.name)}</Title>
          {item.for ? <NamePill tag={item.for} /> : null}
          <Pill text={info.pill} level={info.level} />
        </View>
      </Row>

      <PageTabs tabs={[{ key: 'stock', label: tfl.inStock }, { key: 'details', label: tfl.details }]} value={part} onChange={setPart} />

      {part === 'stock' ? (
        <>
          <TypeSummary item={item} type={type} resolved={resolved} entries={entries} reminders={reminders} now={now} />

          <Row style={{ flexWrap: 'wrap' }}>
            <Stepper name={tName(item.name)} value={item.qty} unit={item.unit} onMinus={() => tap(-1)} onPlus={() => tap(1)} onSet={(n) => recountStock(item.id, n)} lastCount={!!info.estimate} />
            <Button compact variant="soft" label="+10" onPress={() => stepStock(item.id, 10)} />
            {item.changeEveryDays || type === 'insulin' ? (
              <Button
                compact
                variant="soft"
                icon="refresh"
                label={type === 'insulin' ? tit.openNew : t.changed}
                onPress={() => changeItem(item.id, { site: nextSite(item.details?.sites, sitesFor(type)) })}
              />
            ) : null}
          </Row>

          <ItemPouches item={item} />

          <BoxRestock item={item} />

          {listKindFor(type, item.name) === 'pharmacy' ? <ItemRx itemId={item.id} /> : null}

          {item.qty <= 0 && (
            <View style={{ gap: space.sm }}>
              <Muted>{tcs.outOfStock(lists.find((l) => l.kind === listKindFor(type, item.name))?.name ?? tcs.pharmacy)}</Muted>
              <Row>
                <ListSendButton item={item} />
              </Row>
            </View>
          )}

          {intakes.length > 0 && (
            <View style={{ gap: space.sm }}>
              <Eyebrow>{tcs.intakes}</Eyebrow>
              <Card style={{ gap: space.sm }}>
                {intakes.map((k) => (
                  <Row key={k.reminder.id} testID="intake" style={{ justifyContent: 'space-between' }}>
                    <Mono>{showTime(k.time)}</Mono>
                    {k.state === 'taken' && <Button compact variant="ghost" icon="arrow-undo" label={tcs.notYet} onPress={() => uncompleteReminder(k.reminder)} />}
                    <Pill text={k.state === 'taken' ? tcs.taken_ : k.state === 'late' ? tcs.late : tcs.due} level={k.state === 'taken' ? 'ok' : k.state === 'late' ? 'now' : 'soon'} />
                  </Row>
                ))}
              </Card>
            </View>
          )}

          <CountBox style={{ gap: space.sm }}>
            {info.estimate ? <Muted testID="estimate">{info.estimate}</Muted> : null}
            {stale !== null ? <Muted>{tcs.stale(stale)}</Muted> : null}
            {counting === null ? (
              <Row>
                <Button compact variant="soft" icon="create-outline" label={stale !== null ? tcs.fix : info.estimate ? tes.recount : tun.setCount} onPress={() => setCounting(likely)} />
              </Row>
            ) : (
              <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <AmountField label={tcs.count} value={counting} onChangeText={setCounting} rule={RULES.stock} style={{ maxWidth: 160 }} />
                <Button
                  compact
                  icon="checkmark"
                  label={tcs.saveCount}
                  disabled={amountOf(counting) === undefined}
                  onPress={() => {
                    const n = amountOf(counting)!;
                    recountStock(item.id, n);
                    setCounting(null);
                  }}
                />
              </Row>
            )}
          </CountBox>
          {item.expiresAt ? (
            <Row style={{ justifyContent: 'space-between', gap: space.sm }} testID="item-expiry">
              <Body style={{ flex: 1 }}>{tscan.expiry(longDay(item.expiresAt))}</Body>
              <Button compact variant="soft" icon="close" accessibilityLabel={tscan.noExpiry} onPress={() => useStore.getState().update(item.id, { expiresAt: undefined })} />
            </Row>
          ) : null}
          {moves.length > 0 && (
            <View style={{ gap: space.sm }}>
              <Eyebrow>{t.history}</Eyebrow>
              <Card style={{ gap: space.sm }}>
                <Paged items={moves} first={3} page={20}>{(m) => m.by ? <MoveBy key={m.id} move={m} item={item} name={who[m.by]} /> : (
                  <MoveRow key={m.id} move={m} label={fmt(m.at)}>
                    <Mono style={{ color: c.muted, fontSize: 13 }}>{fmt(m.at)}</Mono>
                    <Mono style={{ color: c.muted, fontSize: 13, flex: 1, paddingHorizontal: space.sm }} numberOfLines={1}>
                      {(() => {
                        const src = moveSource(m, reminders, listName);
                        const from = !src ? '' : src.kind === 'reminder' ? tcs.sourceReminder(src.time ?? '') : src.kind === 'pack' ? tcs.sourcePack : tcs.sourceList(src.name ?? '');
                        // What happened, then where it came from.
                        return [tun.why[m.reason], from].filter(Boolean).join(' · ');
                      })()}
                    </Mono>
                    <Mono style={{ color: m.delta < 0 ? c.ink : c.success }}>
                      {m.reason === 'change' ? t.changedMove(num(m.delta)) : m.delta > 0 ? `+${num(m.delta)}` : num(m.delta)}
                      {m.boxes ? ` · ${m.boxes} ${boxWord(item.box?.label, m.boxes, tpk.words)}` : ''}
                    </Mono>
                  </MoveRow>
                )}</Paged>
              </Card>
            </View>
          )}
        </>
      ) : (
        <>
          <Card style={{ gap: space.lg }}>
            <TypeEditor type={type} form={form} set={set} times={times} setTimes={setTimes} onReminders={createReminders} remindersMsg={remindersMsg} rx={covered ? 'record' : item.details?.rxEnd ? 'typed' : 'none'} />
            {remindersMsg ? <NoRing list={resolvedReminders.filter((r) => r.preset?.startsWith(`med:${item.id}:`))} many /> : null}
            <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <Field label={t.name} value={form.name} onChangeText={set('name')} />
              <Field label={t.unit} value={form.unit} onChangeText={set('unit')} />
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <ExpiryField label={tscan.field} value={form.expiry ?? ''} onChange={set('expiry')} />
            </Row>
            <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <Field label={tic.brand} value={form.brand} onChangeText={set('brand')} maxLength={60} />
              <Field label={tic.variant} value={form.variant} onChangeText={set('variant')} placeholder={tic.variantHint} maxLength={60} />
            </Row>
            <IconField value={form.icon === autoIcon ? undefined : form.icon} auto={autoIcon} onChange={(n) => set('icon')(n ?? autoIcon)} />
            {(showPerDay || (showChangeEvery && !timed)) && (
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                {showPerDay && (perContainer ? (
                  <AmountField label={tval.unitsPerDay} value={unitsPerDay} onChangeText={set('unitsPerDay')} rule={RULES.unitsPerDay} placeholder="—" />
                ) : (
                  <AmountField label={`${t.perDay} (${form.unit || item.unit})`} value={outdated ? '' : form.usagePerDay} onChangeText={set('usagePerDay')} rule={RULES.perDay} placeholder="—" />
                ))}
                {showChangeEvery && !timed && <AmountField label={t.changeEvery} value={form.changeEveryDays} onChangeText={set('changeEveryDays')} rule={RULES.cycle} placeholder="—" />}
              </Row>
            )}
            <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <AmountField label={t.minQty} value={form.minQty} onChangeText={set('minQty')} rule={RULES.stock} />
              <AmountField label={t.lead} value={form.leadDays} onChangeText={set('leadDays')} rule={RULES.lead} />
            </Row>
            <View style={{ gap: space.sm }}>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label={tsv.category} value={form.category} onChangeText={set('category')} placeholder={tsv.categoryPlaceholder} maxLength={MAX_CATEGORY} />
              </Row>
              {categories.length > 0 && (
                <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                  {categories.map((name) => (
                    <Button key={name} compact variant={name === (form.category ?? '').trim() ? 'primary' : 'soft'} label={name} accessibilityLabel={`${tsv.category}: ${name}`} onPress={() => set('category')(name === (form.category ?? '').trim() ? '' : name)} />
                  ))}
                </Row>
              )}
              <Muted style={{ fontSize: 13 }}>{tsv.categoryHint}</Muted>
            </View>
            <View style={{ gap: space.sm }}>
              <Eyebrow>{tpk.packaging}</Eyebrow>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <AmountField label={tpk.perBox} value={form.boxSize} onChangeText={set('boxSize')} rule={RULES.box} placeholder={String(suggested ?? '—')} />
                <Field label={tpk.boxName} value={form.boxLabel} onChangeText={set('boxLabel')} placeholder={boxWord(undefined, 1, tpk.words)} maxLength={20} />
              </Row>
              {suggested && !form.boxSize ? <Button compact variant="soft" label={tpk.suggest(suggested)} onPress={() => set('boxSize')(String(suggested))} /> : null}
            </View>
            {item.codes?.length ? (
              <View style={{ gap: space.xs }} testID="item-codes">
                <Eyebrow>{tscan.codes}</Eyebrow>
                <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                  {item.codes.map((code) => (
                    <Button key={code} compact variant="soft" icon="close" label={code} accessibilityLabel={tscan.unlink(code)} onPress={() => useStore.getState().update(item.id, { codes: item.codes!.filter((x) => x !== code) })} />
                  ))}
                </Row>
              </View>
            ) : null}
          </Card>
          <Card>
            <ForRow value={item.for} onChange={(tag) => update(item.id, { for: tag })} />
          </Card>
          {me ? <KeepToMyself on={!!item.private} onChange={(on) => update(item.id, { private: on })} /> : null}
        </>
      )}
      {/* Not lost from sight with changes left on the other half. */}
      {part === 'details' || dirty ? <SaveBar disabled={!dirty || !valid} onSave={save} /> : null}
      {dialog}
    </Screen>
  );
}
