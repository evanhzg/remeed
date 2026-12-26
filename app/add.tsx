import Ionicons from '@expo/vector-icons/Ionicons';
import { newTag } from '@/lib/showForStore';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { AmountField } from '@/components/AmountField';
import { Chip } from '@/components/diabetes';
import { DateField, ExpiryField } from '@/components/DateField';
import { TimeField } from '@/components/Reminders';
import { Body, Button, Eyebrow, Field, Muted, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette, type IconName, PageHeader, goBack, pressedState } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { isFr, num as fmtNum, t, tcs, tit, tName, tpush, tsv, tval, unitFor, showTime } from '@/lib/i18n';
import { NoRing, PushPrompt } from '@/components/PushPrompt';
import { useSignedIn } from '@/lib/account';
import { useReminders } from '@/lib/remindersStore';
import { tplan } from '@/lib/planText';
import { amountOf, anyInvalid, type Rule, RULES } from '@/lib/input';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { useBasalWords } from '@/lib/usePump';
import {
  FORMAT_UNITS,
  INSULINS,
  type InsulinFormat,
  ITEM_TYPES,
  type ItemType,
  PUMP_SETS,
  SENSOR_MODELS,
  badDay,
  intakeReminders,
  dayOf,
  defaultMinQty,
  normTime,
  normUnit,
  posologyUsage,
  sameUnit,
  stockUnitFor,
} from '@/lib/itemTypes';
import type { Item } from '@/lib/predict';
import { expiryAt } from '@/lib/expiry';
import { tscan } from '@/lib/scanText';
import { defaultIcon } from '@/lib/icons';
import { tic } from '@/lib/iconsText';
import { makeItem, TEMPLATES, useStore } from '@/lib/store';
import { sharedItemPath } from '@/lib/household';
import { addShared } from '@/lib/householdApi';
import { useHousehold } from '@/lib/householdStore';
import { ForRow, SharedForRow } from '@/components/People';
import type { Tag } from '@/lib/people';
import { thh } from '@/lib/householdText';

const ICON: Record<ItemType, IconName> = {
  sensor: 'pulse',
  pumpSite: 'git-commit',
  insulin: 'eyedrop',
  medication: 'medical',
  supply: 'cube',
  other: 'ellipsis-horizontal',
};
const TEMPLATE_KEY: Record<ItemType, string> = { sensor: 'cgm', pumpSite: 'site', insulin: 'pen', medication: 'pill', supply: 'needle', other: 'custom' };
const SUPPLIES = ['needle', 'strip'] as const;
/** Without diabetes: medicines first, no sensor, pump or insulin. */
const OTHER_TYPES: ItemType[] = ['medication', 'supply', 'other'];

/** The stock unit of a medication, unless the dose unit gives another. */
const PIECES = () => stockUnitFor(tit.doseUnits[0], undefined, tit.doseUnits[0]);

/** What the form holds right after choosing a kind. */
const defaults = (x: ItemType): Record<string, string> =>
  x === 'insulin'
    ? { format: 'pen', unitsPerContainer: '300', kind: 'rapid', qty: '' }
    : x === 'medication'
      ? { doseUnit: tit.doseUnits[0], dose: '1', unit: PIECES(), qty: '' }
      : { qty: '' };

export default function Add() {
  const words = useBasalWords();
  const guest = !useSignedIn();
  const c = usePalette();
  const add = useStore((s) => s.add);
  const diabetes = useHasDiabetes();
  // Not asked yet (the tour was skipped): every kind is offered, rather than hidden without a word.
  const unsaid = useCare((s) => s.care === null);
  const allKinds = diabetes || unsaid;
  // From a scan: the product's name, and its code to remember.
  const scanned = useLocalSearchParams<{ name?: string; code?: string; expires?: string; owner?: string }>();
  // Into someone else's stock: written there, online, never in this phone's own.
  const { owner } = scanned;
  const host = useHousehold((s) => s.hosts.find((h) => h.id === owner));
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [type, setType] = useState<ItemType | null>(null);
  const me = useHousehold((s) => s.me);
  // Whom it is for (R068): the person shown on the switch, else the main person; into someone's stock, nobody named.
  const [firstFor] = useState<Tag | undefined>(() => (owner ? undefined : newTag()));
  const [forTag, setFor] = useState<Tag | undefined>(firstFor);
  const [f, setF] = useState<Record<string, string>>({});
  const [times, setTimes] = useState<string[]>([]);
  // Giving intake times means being reminded at them, unless said otherwise.
  const [remind, setRemind] = useState(true);
  // What was added without leaving the form: then Enter goes on to the next one too.
  const [added, setAdded] = useState<string[]>([]);
  // A scan's name, code and date are for the first item only.
  const scan = added.length ? {} : scanned;
  const scannedDay = Number(scan.expires) > 0 ? dayOf(Number(scan.expires)) : '';
  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const patch = (o: Record<string, string>) => setF((p) => ({ ...p, ...o }));

  const pick = (x: ItemType) => {
    setType(x);
    setTimes([]);
    setF({ ...defaults(x), ...(scan.name && (x === 'other' || x === 'supply' || x === 'medication') ? { name: scan.name } : {}), ...(scannedDay ? { expiry: scannedDay } : {}) });
  };

  const nameOf = () => {
    if (type === 'sensor' || type === 'pumpSite') return f.model?.trim() ?? '';
    if (type === 'insulin') return f.brand?.trim() ?? '';
    return f.name?.trim() ?? '';
  };

  // A medication is taken at set times, or only when needed: no time is assumed.
  const asNeeded = type === 'medication' && f.schedule === 'needed';
  // A time typed and not yet added counts too: Save never drops it.
  const pending = asNeeded ? null : normTime(f.newTime ?? '');
  const badTime = !asNeeded && !!f.newTime?.trim() && !pending;
  const allTimes = asNeeded ? [] : pending ? [...new Set([...times, pending])].sort() : times;
  const everyN = type === 'medication' && !asNeeded && (amountOf(f.everyDays, RULES.days) ?? 1) > 1;
  const needsStrength = type === 'medication' && !!f.doseUnit?.trim() && !sameUnit(f.doseUnit, f.unit);
  const changeDefault = String(TEMPLATES.find((x) => x.key === (type ? TEMPLATE_KEY[type] : ''))?.changeEveryDays ?? '');
  // Every number on screen, with what it may be: what can't be saved as typed blocks Save and says why.
  const numbers: [string | undefined, Rule][] = !type
    ? []
    : [
        [f.qty, RULES.stock],
        ...(type === 'sensor' || type === 'pumpSite' ? [[f.changeEveryDays ?? changeDefault, { ...RULES.cycle, required: true }] as [string, Rule]] : []),
        ...(type === 'insulin' ? ([[f.unitsPerContainer, { ...RULES.container, required: true }], [f.unitsPerDay, RULES.unitsPerDay]] as [string | undefined, Rule][]) : []),
        ...(type === 'medication' ? ([[f.dose, RULES.dose], ...(needsStrength ? [[f.strength, RULES.dose]] : []), ...(asNeeded ? [[f.minQty, RULES.stock]] : [[f.everyDays, RULES.days]])] as [string | undefined, Rule][]) : []),
        ...(type === 'supply' ? [[f.perDay, RULES.perDay] as [string | undefined, Rule]] : []),
        ...(type === 'supply' || type === 'other' ? [[f.changeEveryDays, RULES.cycle] as [string | undefined, Rule]] : []),
      ];
  const valid = !anyInvalid(...numbers) && !badTime && !badDay(f.expiry) && !(everyN && badDay(f.startDay));

  const save = async (another = false) => {
    if (!type || sending || !canSave) return;
    const tpl = TEMPLATES.find((x) => x.key === (type === 'supply' && f.supply ? f.supply : TEMPLATE_KEY[type]))!;
    const name = nameOf() || tName(tpl.name) || t.custom;
    const qty = amountOf(f.qty) ?? 0;
    const now = Date.now();
    const extra: Partial<Item> = { type, name, ...(scan.code ? { codes: [scan.code] } : {}), ...(forTag ? { for: forTag } : {}) };
    // The scanned day keeps its moment; a typed one lasts until its end.
    const expiresAt = scannedDay && f.expiry === scannedDay ? Number(scan.expires) : expiryAt(f.expiry);
    if (expiresAt !== undefined) extra.expiresAt = expiresAt;
    if (type === 'sensor' || type === 'pumpSite') {
      extra.changeEveryDays = amountOf(f.changeEveryDays) ?? tpl.changeEveryDays;
      extra.lastChangedAt = now;
      extra.details = { model: f.model?.trim() || undefined, warmupHours: type === 'sensor' ? amountOf(f.warmupHours) : undefined };
    } else if (type === 'insulin') {
      const format = (f.format as InsulinFormat) || 'pen';
      extra.unit = tit.formatUnits[format];
      const perContainer = amountOf(f.unitsPerContainer) ?? FORMAT_UNITS[format];
      const units = amountOf(f.unitsPerDay);
      // From the logged doses; until there are some, from the dose typed here.
      extra.usagePerDay = units ? units / perContainer : undefined;
      extra.details = {
        brand: f.brand?.trim() || undefined,
        kind: f.kind === 'basal' ? 'basal' : 'rapid',
        format,
        unitsPerContainer: perContainer,
      };
      extra.minQty = defaultMinQty('insulin', extra.details, extra.unit);
    } else if (type === 'medication') {
      const details = { dose: amountOf(f.dose), doseUnit: f.doseUnit?.trim() || undefined, strength: needsStrength ? amountOf(f.strength) : undefined, times: allTimes, ...(asNeeded ? {} : { everyDays: amountOf(f.everyDays), startDay: everyN ? f.startDay || undefined : undefined }) };
      extra.unit = f.unit?.trim() || tpl.unit;
      extra.details = details;
      extra.usagePerDay = posologyUsage(details, extra.unit);
      if (asNeeded) {
        // Only the count and the expiry date: no run-out, and a small minimum to keep.
        extra.minQty = amountOf(f.minQty) ?? 1;
      } else extra.minQty = defaultMinQty('medication', details, extra.unit);
    } else if (type === 'supply') {
      extra.usagePerDay = amountOf(f.perDay);
      extra.minQty = f.supply ? tpl.minQty : 1;
    } else {
      extra.unit = f.unit?.trim() || tpl.unit;
      extra.brand = f.brand?.trim() || undefined;
      extra.variant = f.variant?.trim() || undefined;
    }
    const every = type === 'supply' || type === 'other' ? amountOf(f.changeEveryDays, RULES.cycle) : undefined;
    if (every) {
      extra.changeEveryDays = every;
      extra.lastChangedAt = now;
    }
    // Tobacco, a lighter, a product of the catalogue: its own drawing from the start.
    const drawn = type === 'other' || (type === 'supply' && !f.supply) ? defaultIcon(name) : undefined;
    if (drawn) extra.icon = drawn;
    if (owner) {
      const item = makeItem(tpl, name, qty, extra);
      setSending(true);
      setFailed(false);
      try {
        await addShared(owner, item);
        if (another) next(name);
        else router.replace(sharedItemPath(owner, item.id) as Href);
      } catch {
        setFailed(true);
      } finally {
        setSending(false);
      }
      return;
    }
    const id = add(tpl, name, qty, extra);
    if (remind && type === 'medication' && !asNeeded) {
      const reminders = useReminders.getState();
      intakeReminders({ id, name, unit: extra.unit }, extra.details!, reminders.reminders, now, now, fmtNum, unitFor).forEach((r) => reminders.add(r));
    }
    if (another) next(name);
    else router.replace(`/item/${id}`);
  };
  // The same kind again, empty.
  const next = (name: string) => {
    setAdded((a) => [...a, name]);
    setF(defaults(type!));
    setTimes([]);
  };
  /** Enter. */
  const submit = () => void save(added.length > 0);

  // Leaving asks only once something was chosen or typed beyond the defaults.
  const dirty = useDirty(type ? { f: defaults(type), times: [], for: firstFor?.id ?? '' } : {}, type ? { f, times, for: forTag?.id ?? '' } : {});
  const { leave, dialog } = useLeaveGuard(dirty);
  // A new item: Save is on as soon as the required fields are valid.
  const filled =
    type === null ? false : type === 'medication' ? !!nameOf() && !!amountOf(f.dose) && (asNeeded || allTimes.length > 0) : type === 'sensor' || type === 'pumpSite' || type === 'insulin' ? !!nameOf() : type === 'other' || !allKinds ? !!nameOf() : true;
  // Right after one was added, the emptied form is not another item: something must be typed or chosen.
  const canSave = filled && valid && (!added.length || dirty);
  // What the greyed button waits for, named as its field is.
  const lacking = !type
    ? []
    : [
        !nameOf() && (type === 'sensor' ? tit.model : type === 'pumpSite' ? tit.setName : type === 'insulin' ? tit.brand : type === 'supply' && allKinds ? tit.supplyName : t.name),
        type === 'medication' && !amountOf(f.dose) && tit.dose,
        type === 'medication' && !asNeeded && !allTimes.length && tit.time,
      ].filter((x): x is string => !!x);
  const why = !type ? undefined : !valid ? tval.fixRed : lacking.length ? tval.missing(lacking) : undefined;

  const qtyField = (unit?: string) => (
    <AmountField onSubmitEditing={submit} label={`${t.qty}${unit ? ` (${unit})` : ''}`} value={f.qty} onChangeText={set('qty')} rule={RULES.stock} placeholder="0" style={{ maxWidth: 160 }} />
  );
  const chips = (children: React.ReactNode) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>;

  return (
    <Screen>
      <PageHeader title={owner ? thh.addTo(host?.name ?? thh.someone) : t.add} guarded onClose={() => leave(() => goBack(owner ? '/stock' : '/'))} />
      <Eyebrow>{tit.pickKind}</Eyebrow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {(allKinds || owner ? ITEM_TYPES : OTHER_TYPES).map((x) => {
          const on = x === type;
          return (
            <Pressable
              key={x}
              accessibilityRole="button"
              {...pressedState(on)}
              onPress={() => pick(x)}
              style={{
                flexBasis: '47%',
                flexGrow: 1,
                minHeight: 92,
                padding: space.md,
                gap: 6,
                alignItems: 'flex-start',
                justifyContent: 'center',
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: on ? c.accent : c.lineDefault,
                backgroundColor: on ? c.accent : c.surface,
              }}>
              <Ionicons name={ICON[x]} size={26} color={on ? c.onAccent : c.ink} />
              <Text style={{ fontFamily: font.textMedium, fontSize: 16, color: on ? c.onAccent : c.ink }}>{tit.types[x]}</Text>
              <Text style={{ fontFamily: font.text, fontSize: 13, color: on ? c.onAccent : c.muted }}>{x === 'supply' && !allKinds ? tca.supplyHint : tit.typeHints[x]}</Text>
            </Pressable>
          );
        })}
      </View>
      {!diabetes && !owner ? <Button compact variant="ghost" icon="heart-outline" label={tca.missingType} onPress={() => router.push('/settings/care')} style={{ alignSelf: 'flex-start' }} /> : null}

      {added.length ? <Muted role="status" testID="added">{tsv.added(added[added.length - 1])}</Muted> : null}
      {type && (
        // A new one each time: the first field takes the focus again.
        <View key={added.length} style={{ gap: space.lg }}>
          {(type === 'sensor' || type === 'pumpSite') && (
            <>
              <Field onSubmitEditing={submit} label={type === 'sensor' ? tit.model : tit.setName} value={f.model} onChangeText={set('model')} autoFocus />
              {chips(
                (type === 'sensor' ? SENSOR_MODELS : PUMP_SETS).map((m) => (
                  <Chip
                    key={m.name}
                    label={m.name}
                    on={f.model === m.name}
                    onPress={() => patch({ model: m.name, changeEveryDays: String(m.days), ...('warmup' in m ? { warmupHours: String(m.warmup) } : {}) })}
                  />
                )),
              )}
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <AmountField onSubmitEditing={submit} label={type === 'sensor' ? tit.wearDays : t.changeEvery} value={f.changeEveryDays ?? changeDefault} onChangeText={set('changeEveryDays')} rule={{ ...RULES.cycle, required: true }} />
                {qtyField()}
              </Row>
              <Muted>{isFr ? 'Posé maintenant : modifiable sur la fiche.' : 'Placed now: editable on the item screen.'}</Muted>
            </>
          )}

          {type === 'insulin' && (
            <>
              <Field onSubmitEditing={submit} label={tit.brand} value={f.brand} onChangeText={set('brand')} autoFocus />
              {chips(INSULINS.map((i) => <Chip key={i.name} label={i.name} on={f.brand === i.name} onPress={() => patch({ brand: i.name, kind: i.kind })} />))}
              {chips(
                <>
                  <Chip label={tit.rapid} on={f.kind !== 'basal'} onPress={() => set('kind')('rapid')} />
                  <Chip label={words.basal} on={f.kind === 'basal'} onPress={() => set('kind')('basal')} />
                </>,
              )}
              {chips(
                (['pen', 'cartridge', 'vial'] as InsulinFormat[]).map((k) => (
                  <Chip key={k} label={tit.formats[k]} on={f.format === k} onPress={() => patch({ format: k, unitsPerContainer: String(FORMAT_UNITS[k]) })} />
                )),
              )}
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <AmountField onSubmitEditing={submit} label={tit.perContainer} value={f.unitsPerContainer} onChangeText={set('unitsPerContainer')} rule={{ ...RULES.container, required: true }} />
                {qtyField(tit.formatUnits[(f.format as InsulinFormat) || 'pen'])}
              </Row>
              <Row>
                <AmountField onSubmitEditing={submit} label={tval.unitsPerDay} value={f.unitsPerDay} onChangeText={set('unitsPerDay')} rule={RULES.unitsPerDay} placeholder="—" />
              </Row>
              <Muted>{tit.disclaimer}</Muted>
            </>
          )}

          {type === 'medication' && (
            <>
              <Field onSubmitEditing={submit} label={t.name} value={f.name} onChangeText={set('name')} autoFocus />
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <AmountField onSubmitEditing={submit} label={tit.dose} value={f.dose} onChangeText={set('dose')} rule={RULES.dose} style={{ maxWidth: 140 }} />
                <Field onSubmitEditing={submit} label={tit.doseUnit} value={f.doseUnit} onChangeText={(v) => patch({ doseUnit: v, ...(f.ownUnit ? {} : { unit: stockUnitFor(v, f.unit, PIECES()) }) })} />
              </Row>
              {chips(tit.doseUnits.map((u) => <Chip key={u} label={u} on={normUnit(f.doseUnit) === normUnit(u)} onPress={() => patch({ doseUnit: u, ...(f.ownUnit ? {} : { unit: stockUnitFor(u, f.unit, PIECES()) }) })} />))}
              {needsStrength ? (
                <View style={{ gap: 4 }}>
                  <Row>
                    <AmountField onSubmitEditing={submit} label={tcs.strength(f.doseUnit!.trim())} value={f.strength} onChangeText={set('strength')} rule={RULES.dose} placeholder="1000" />
                  </Row>
                  <Muted style={{ fontSize: 13 }}>{f.strength?.trim() ? tcs.strengthHint : tval.noStrength}</Muted>
                </View>
              ) : null}
              <View style={{ gap: 6 }}>
                <Body style={{ fontSize: 14 }}>{tit.times}</Body>
                {chips(
                  <>
                    <Chip label={tval.atTimes} on={f.schedule === 'times' || (!asNeeded && times.length > 0)} onPress={() => set('schedule')('times')} />
                    <Chip label={tval.asNeeded} on={asNeeded} onPress={() => set('schedule')('needed')} />
                  </>,
                )}
                {asNeeded ? (
                  <Muted style={{ fontSize: 13 }}>{tval.asNeededHint}</Muted>
                ) : (
                  <>
                    {times.length > 0 &&
                      chips(
                        times.map((hm) => (
                          <Chip key={hm} label={`${showTime(hm)}  ✕`} on onPress={() => setTimes(times.filter((x) => x !== hm))} />
                        )),
                      )}
                    <Row style={{ alignItems: 'flex-start' }}>
                      <TimeField
                        label={tit.time}
                        value={f.newTime ?? ''}
                        onChange={set('newTime')}
                        onSubmitEditing={() => {
                          if (!pending) return;
                          setTimes(allTimes);
                          set('newTime')('');
                        }}
                      />
                      <Button
                        compact
                        variant="soft"
                        icon="add"
                        label={tit.addTime}
                        disabled={!pending}
                        style={{ marginTop: 22 }}
                        onPress={() => {
                          setTimes(allTimes);
                          set('newTime')('');
                        }}
                      />
                    </Row>
                    {!allTimes.length ? <Muted style={{ fontSize: 13 }}>{tval.whenHint}</Muted> : null}
                    {/* Someone else's stock: their reminders are theirs. */}
                    {owner ? null : (
                      <>
                        <Row style={{ justifyContent: 'space-between', minHeight: size.tap }}>
                          <Body style={{ flex: 1 }}>{tplan.remindTimes}</Body>
                          <Switch
                            accessibilityLabel={tplan.remindTimes}
                            value={remind}
                            onValueChange={setRemind}
                            trackColor={{ true: c.accent, false: c.lineDefault }}
                            thumbColor={c.onAccent}
                            {...({ activeThumbColor: c.onAccent } as object)}
                          />
                        </Row>
                        {remind && allTimes.length > 0 ? guest ? <NoRing /> : <PushPrompt text={tpush.offReminder} /> : null}
                      </>
                    )}
                  </>
                )}
              </View>
              {!asNeeded ? (
                <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <AmountField onSubmitEditing={submit} label={tit.everyN} value={f.everyDays} onChangeText={set('everyDays')} rule={RULES.days} whyWhole={tval.wholeDays} placeholder="1" />
                  {everyN ? <DateField label={tit.startDay} value={f.startDay ?? ''} onChange={set('startDay')} /> : null}
                </Row>
              ) : null}
              {asNeeded ? (
                <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <AmountField onSubmitEditing={submit} label={t.minQty} value={f.minQty} onChangeText={set('minQty')} rule={RULES.stock} placeholder="1" />
                </Row>
              ) : null}
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <Field onSubmitEditing={submit} label={t.unit} value={f.unit} onChangeText={(v) => patch({ unit: v, ownUnit: '1' })} />
                {qtyField(f.unit?.trim())}
              </Row>
              <Muted>{tit.disclaimer}</Muted>
            </>
          )}

          {type === 'supply' && (
            <>
              <Field onSubmitEditing={submit} label={tit.supplyName} value={f.name} onChangeText={set('name')} autoFocus />
              {allKinds && chips(
                SUPPLIES.map((k) => {
                  const tpl = TEMPLATES.find((x) => x.key === k)!;
                  return <Chip key={k} label={tName(tpl.name)} on={f.supply === k} onPress={() => patch({ supply: k, name: tName(tpl.name), perDay: String(tpl.usagePerDay ?? '') })} />;
                }),
              )}
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <AmountField onSubmitEditing={submit} label={t.perDay} value={f.perDay} onChangeText={set('perDay')} rule={RULES.perDay} placeholder="—" />
                {qtyField()}
              </Row>
            </>
          )}

          {type === 'other' && (
            <>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field onSubmitEditing={submit} label={t.name} value={f.name} onChangeText={set('name')} autoFocus />
                {qtyField()}
              </Row>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field onSubmitEditing={submit} label={tic.brand} value={f.brand} onChangeText={set('brand')} maxLength={60} />
                <Field onSubmitEditing={submit} label={tic.variant} value={f.variant} onChangeText={set('variant')} placeholder={tic.variantHint} maxLength={60} />
              </Row>
            </>
          )}

          {type === 'supply' || type === 'other' ? (
            <Row>
              <AmountField onSubmitEditing={submit} label={t.changeEvery} value={f.changeEveryDays} onChangeText={set('changeEveryDays')} rule={RULES.cycle} placeholder="—" />
            </Row>
          ) : null}
          <Row style={{ alignItems: 'flex-start' }}>
            <ExpiryField onSubmitEditing={submit} label={tscan.field} value={f.expiry ?? ''} onChange={set('expiry')} />
          </Row>
          {owner ? me ? <SharedForRow owner={owner} me={me} value={forTag} onChange={setFor} /> : null : <ForRow value={forTag} onChange={setFor} />}

          <Muted>{isFr ? 'Le reste se règle ensuite sur la fiche.' : 'You can fine-tune the rest on the item screen.'}</Muted>
        </View>
      )}
      {failed ? <Muted role="alert" style={{ color: c.danger }}>{thh.notDone}</Muted> : null}
      <SaveBar icon="checkmark" onSave={() => void save()} disabled={!canSave || sending} why={why} {...(type ? { cancelLabel: tsv.another, cancelDisabled: !canSave || sending, onCancel: () => void save(true) } : {})} />
      {dialog}
    </Screen>
  );
}
