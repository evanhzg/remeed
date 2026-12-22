import Ionicons from '@expo/vector-icons/Ionicons';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Body, Button, Eyebrow, Field, Muted, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette, type IconName, PageHeader, goBack, pressedState } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { isFr, t, tit, tName } from '@/lib/i18n';
import { useHasDiabetes } from '@/lib/careStore';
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
  normTime,
  normUnit,
  posologyUsage,
} from '@/lib/itemTypes';
import type { Item } from '@/lib/predict';
import { defaultIcon } from '@/lib/icons';
import { tic } from '@/lib/iconsText';
import { makeItem, TEMPLATES, useStore } from '@/lib/store';
import { sharedItemPath } from '@/lib/household';
import { addShared } from '@/lib/householdApi';
import { useHousehold } from '@/lib/householdStore';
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

const num = (s: string | undefined) => {
  const n = parseFloat((s ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
/** "comprimé" → "comprimés" for the stock unit; mg and ml stay as they are. */
const plural = (u: string) => (/^(mg|ml|g|µg|mcg)$/i.test(u.trim()) || u.trim().endsWith('s') ? u.trim() : `${u.trim()}s`);

/** What the form holds right after choosing a kind. */
const defaults = (x: ItemType): Record<string, string> =>
  x === 'insulin'
    ? { format: 'pen', unitsPerContainer: '300', kind: 'rapid', qty: '' }
    : x === 'medication'
      ? { doseUnit: tit.doseUnits[0], dose: '1', unit: plural(tit.doseUnits[0]), qty: '' }
      : { qty: '' };

export default function Add() {
  const words = useBasalWords();
  const c = usePalette();
  const add = useStore((s) => s.add);
  const diabetes = useHasDiabetes();
  // From a scan: the product's name, and its code to remember.
  const scanned = useLocalSearchParams<{ name?: string; code?: string; expires?: string; owner?: string }>();
  // Into someone else's stock: written there, online, never in this phone's own.
  const { owner } = scanned;
  const host = useHousehold((s) => s.hosts.find((h) => h.id === owner));
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [type, setType] = useState<ItemType | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [times, setTimes] = useState<string[]>(['08:00']);
  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const patch = (o: Record<string, string>) => setF((p) => ({ ...p, ...o }));

  const pick = (x: ItemType) => {
    setType(x);
    setTimes(['08:00']);
    setF({ ...defaults(x), ...(scanned.name && (x === 'other' || x === 'supply' || x === 'medication') ? { name: scanned.name } : {}) });
  };

  const nameOf = () => {
    if (type === 'sensor' || type === 'pumpSite') return f.model?.trim() ?? '';
    if (type === 'insulin') return f.brand?.trim() ?? '';
    return f.name?.trim() ?? '';
  };

  const save = async () => {
    if (!type || sending) return;
    const tpl = TEMPLATES.find((x) => x.key === (type === 'supply' && f.supply ? f.supply : TEMPLATE_KEY[type]))!;
    const name = nameOf() || tName(tpl.name) || t.custom;
    const qty = Math.max(0, parseInt(f.qty ?? '', 10) || 0);
    const now = Date.now();
    const extra: Partial<Item> = { type, name, ...(scanned.code ? { codes: [scanned.code] } : {}), ...(Number(scanned.expires) > 0 ? { expiresAt: Number(scanned.expires) } : {}) };
    if (type === 'sensor' || type === 'pumpSite') {
      extra.changeEveryDays = num(f.changeEveryDays) ?? tpl.changeEveryDays;
      extra.lastChangedAt = now;
      extra.details = { model: f.model?.trim() || undefined, warmupHours: type === 'sensor' ? num(f.warmupHours) : undefined };
    } else if (type === 'insulin') {
      const format = (f.format as InsulinFormat) || 'pen';
      extra.unit = tit.formatUnits[format];
      extra.usagePerDay = undefined; // comes from the logged doses
      extra.details = {
        brand: f.brand?.trim() || undefined,
        kind: f.kind === 'basal' ? 'basal' : 'rapid',
        format,
        unitsPerContainer: num(f.unitsPerContainer) ?? FORMAT_UNITS[format],
      };
    } else if (type === 'medication') {
      const details = { dose: num(f.dose), doseUnit: f.doseUnit?.trim() || undefined, times };
      extra.unit = f.unit?.trim() || tpl.unit;
      extra.details = details;
      extra.usagePerDay = posologyUsage(details, extra.unit);
    } else if (type === 'supply') {
      extra.usagePerDay = num(f.perDay) ?? (f.supply ? tpl.usagePerDay : undefined);
      extra.minQty = f.supply ? tpl.minQty : 1;
    } else {
      extra.unit = f.unit?.trim() || tpl.unit;
      extra.brand = f.brand?.trim() || undefined;
      extra.variant = f.variant?.trim() || undefined;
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
        router.replace(sharedItemPath(owner, item.id) as Href);
      } catch {
        setFailed(true);
      } finally {
        setSending(false);
      }
      return;
    }
    const id = add(tpl, name, qty, extra);
    router.replace(`/item/${id}`);
  };

  // Leaving asks only once something was chosen or typed beyond the defaults.
  const dirty = useDirty(type ? { f: defaults(type), times: ['08:00'] } : {}, type ? { f, times } : {});
  const { leave, dialog } = useLeaveGuard(dirty);
  // A new item: Save is on as soon as the required fields are valid.
  const canSave =
    type === null ? false : type === 'medication' ? !!nameOf() && !!num(f.dose) : type === 'sensor' || type === 'pumpSite' || type === 'insulin' ? !!nameOf() : type === 'other' || !diabetes ? !!nameOf() : true;

  const qtyField = (unit?: string) => (
    <Field label={`${t.qty}${unit ? ` (${unit})` : ''}`} value={f.qty} onChangeText={set('qty')} keyboardType="number-pad" inputMode="numeric" placeholder="0" style={{ maxWidth: 160 }} />
  );
  const chips = (children: React.ReactNode) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>;

  return (
    <Screen>
      <PageHeader title={owner ? thh.addTo(host?.name ?? thh.someone) : t.add} onClose={() => leave(() => goBack(owner ? '/stock' : '/'))} />
      <Eyebrow>{tit.pickKind}</Eyebrow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {(diabetes || owner ? ITEM_TYPES : OTHER_TYPES).map((x) => {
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
              <Text style={{ fontFamily: font.text, fontSize: 12, color: on ? c.onAccent : c.muted }}>{x === 'supply' && !diabetes ? tca.supplyHint : tit.typeHints[x]}</Text>
            </Pressable>
          );
        })}
      </View>

      {type && (
        <View style={{ gap: space.lg }}>
          {(type === 'sensor' || type === 'pumpSite') && (
            <>
              <Field label={type === 'sensor' ? tit.model : tit.setName} value={f.model} onChangeText={set('model')} autoFocus />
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
                <Field
                  label={type === 'sensor' ? tit.wearDays : t.changeEvery}
                  value={f.changeEveryDays ?? String(TEMPLATES.find((x) => x.key === TEMPLATE_KEY[type])?.changeEveryDays ?? '')}
                  onChangeText={set('changeEveryDays')}
                  keyboardType="number-pad"
                  inputMode="numeric"
                />
                {qtyField()}
              </Row>
              <Muted>{isFr ? 'Posé maintenant : modifiable sur la fiche.' : 'Placed now: editable on the item screen.'}</Muted>
            </>
          )}

          {type === 'insulin' && (
            <>
              <Field label={tit.brand} value={f.brand} onChangeText={set('brand')} autoFocus />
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
                <Field label={tit.perContainer} value={f.unitsPerContainer} onChangeText={set('unitsPerContainer')} keyboardType="number-pad" inputMode="numeric" />
                {qtyField(tit.formatUnits[(f.format as InsulinFormat) || 'pen'])}
              </Row>
              <Muted>{tit.disclaimer}</Muted>
            </>
          )}

          {type === 'medication' && (
            <>
              <Field label={t.name} value={f.name} onChangeText={set('name')} autoFocus />
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label={tit.dose} value={f.dose} onChangeText={set('dose')} keyboardType="decimal-pad" inputMode="decimal" style={{ maxWidth: 140 }} />
                <Field label={tit.doseUnit} value={f.doseUnit} onChangeText={(v) => patch({ doseUnit: v, unit: plural(v) })} />
              </Row>
              {chips(tit.doseUnits.map((u) => <Chip key={u} label={u} on={normUnit(f.doseUnit) === normUnit(u)} onPress={() => patch({ doseUnit: u, unit: plural(u) })} />))}
              <View style={{ gap: 6 }}>
                <Body style={{ fontSize: 14 }}>{tit.times}</Body>
                {chips(
                  <>
                    {times.map((hm) => (
                      <Chip key={hm} label={`${hm}  ✕`} on onPress={() => setTimes(times.filter((x) => x !== hm))} />
                    ))}
                  </>,
                )}
                <Row style={{ alignItems: 'flex-end' }}>
                  <Field label={tit.time} value={f.newTime} onChangeText={set('newTime')} placeholder="20:00" keyboardType="numbers-and-punctuation" style={{ maxWidth: 140 }} />
                  <Button
                    compact
                    variant="soft"
                    icon="add"
                    label={tit.addTime}
                    disabled={!normTime(f.newTime ?? '')}
                    onPress={() => {
                      const hm = normTime(f.newTime ?? '');
                      if (hm) {
                        setTimes([...new Set([...times, hm])].sort());
                        set('newTime')('');
                      }
                    }}
                  />
                </Row>
              </View>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label={t.unit} value={f.unit} onChangeText={set('unit')} />
                {qtyField()}
              </Row>
              <Muted>{tit.disclaimer}</Muted>
            </>
          )}

          {type === 'supply' && (
            <>
              <Field label={tit.supplyName} value={f.name} onChangeText={set('name')} autoFocus />
              {diabetes && chips(
                SUPPLIES.map((k) => {
                  const tpl = TEMPLATES.find((x) => x.key === k)!;
                  return <Chip key={k} label={tName(tpl.name)} on={f.supply === k} onPress={() => patch({ supply: k, name: tName(tpl.name), perDay: String(tpl.usagePerDay ?? '') })} />;
                }),
              )}
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label={t.perDay} value={f.perDay} onChangeText={set('perDay')} keyboardType="decimal-pad" inputMode="decimal" placeholder="—" />
                {qtyField()}
              </Row>
            </>
          )}

          {type === 'other' && (
            <>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label={t.name} value={f.name} onChangeText={set('name')} autoFocus />
                {qtyField()}
              </Row>
              <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label={tic.brand} value={f.brand} onChangeText={set('brand')} placeholder="Fleur du Pays" maxLength={60} />
                <Field label={tic.variant} value={f.variant} onChangeText={set('variant')} placeholder={tic.variantHint} maxLength={60} />
              </Row>
            </>
          )}

          <Muted>{isFr ? 'Le reste se règle ensuite sur la fiche.' : 'You can fine-tune the rest on the item screen.'}</Muted>
        </View>
      )}
      {failed ? <Muted role="alert" style={{ color: c.danger }}>{thh.notDone}</Muted> : null}
      <SaveBar icon="checkmark" onSave={() => void save()} disabled={!canSave || sending} />
      {dialog}
    </Screen>
  );
}
