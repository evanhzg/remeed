import { type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { callNumber } from '@/components/CrisisLines';
import { Chip } from '@/components/diabetes';
import { QrCode } from '@/components/QrCode';
import { DateField } from '@/components/DateField';
import { Body, Button, Card, Eyebrow, Field, FieldLabel, goBack, H2, IconButton, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { saveFile } from '@/lib/backup';
import { knownConditions, type Person, telOf } from '@/lib/care';
import { treatmentLine } from '@/lib/careFormat';
import { useCare } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { BLOOD, cleanEmergency, type Emergency, EMPTY_EMERGENCY, isBlank, type Line, MAX, vcard } from '@/lib/emergency';
import { emergencyImage } from '@/lib/emergencyImage';
import { useEmergency } from '@/lib/emergencyStore';
import { tem } from '@/lib/emergencyText';
import { dateLocale, tName } from '@/lib/i18n';
import { typeOf } from '@/lib/itemTypes';
import type { Item } from '@/lib/predict';
import { qrMatrix } from '@/lib/qr';
import { useStore } from '@/lib/store';

const close = () => goBack('/settings' as Href);
const isTreatment = (i: Item) => ['medication', 'insulin'].includes(typeOf(i));

/** What someone who helps needs to know: readable at arm's length, without a network. */
export default function EmergencyScreen() {
  const [ready, setReady] = useState(useEmergency.persist.hasHydrated());
  useEffect(() => useEmergency.persist.onFinishHydration(() => setReady(true)), []);
  const card = useEmergency((s) => s.card);
  const [editing, setEditing] = useState(false);
  if (!ready) return null;
  if (editing) return <Edit card={card ?? EMPTY_EMERGENCY} onDone={() => setEditing(false)} />;
  if (!card || isBlank(card))
    return (
      <Screen>
        <PageHeader title={tem.title} onClose={close} />
        <Card style={{ gap: space.md }}>
          <Body>{tem.intro}</Body>
          <Button icon="create-outline" label={tem.start} onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
        </Card>
        <Muted>{tem.medical}</Muted>
      </Screen>
    );
  return <Show card={card} onEdit={() => setEditing(true)} />;
}

function Show({ card, onEdit }: { card: Emergency; onEdit: () => void }) {
  const c = usePalette();
  const items = useStore((s) => s.items);
  const [failed, setFailed] = useState(false);
  const birth = card.birth && new Date(`${card.birth}T12:00:00`).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' });
  const lines: Line[] = [
    { label: tem.conditions, value: card.conditions ?? '' },
    { label: tem.allergies, value: card.allergies ?? '' },
    { label: tem.meds, value: items.filter((i) => card.meds.includes(i.id)).map(treatmentLine).join('\n') },
    { label: tem.notes, value: card.notes ?? '' },
    { label: tem.birth, value: birth ?? '' },
    { label: tem.blood, value: card.blood ?? '' },
  ].filter((l) => l.value);
  const qr = qrMatrix(vcard([tem.heading, card.name].filter(Boolean).join(' '), lines, card.people));
  const picture = async () => {
    setFailed(false);
    try {
      const people = card.people.map((p) => [p.name, p.phone].filter(Boolean).join(' ')).join('\n');
      await saveFile(await emergencyImage(card.name ?? '', people ? [...lines.slice(0, 3), { label: tem.people, value: people }, ...lines.slice(3)] : lines, qr));
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setFailed(true);
    }
  };
  return (
    <Screen>
      <PageHeader title={tem.title} onClose={close} right={<Button compact variant="soft" icon="create-outline" label={tem.edit} onPress={onEdit} />} />
      <Card testID="emergency-card" style={{ gap: space.md, borderColor: c.danger, borderWidth: 2 }}>
        <View>
          <Body style={{ color: c.danger, letterSpacing: 1 }}>{tem.heading}</Body>
          {card.name ? <H2 style={{ fontSize: 28, lineHeight: 34 }}>{card.name}</H2> : null}
        </View>
        {lines.map((l) => (
          <View key={l.label}>
            <Muted>{l.label}</Muted>
            <Body style={{ fontSize: 20, lineHeight: 28 }}>{l.value}</Body>
          </View>
        ))}
        {card.people.length ? (
          <View style={{ gap: space.sm }}>
            <Muted>{tem.people}</Muted>
            {card.people.map((p, i) => {
              const tel = telOf(p.phone);
              return tel ? <Button key={i} icon="call" label={tem.call(p.name || p.phone!)} onPress={() => callNumber(tel)} /> : <Body key={i}>{p.name}</Body>;
            })}
          </View>
        ) : null}
      </Card>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tem.qr}</Eyebrow>
        {qr ? (
          <>
            <QrCode matrix={qr} size={260} label={tem.qr} />
            <Muted style={{ fontSize: 13 }}>{tem.qrHint}</Muted>
          </>
        ) : (
          <Muted>{tem.qrLong}</Muted>
        )}
      </Card>
      {Platform.OS === 'web' ? (
        <Card style={{ gap: space.sm }}>
          <Button variant="soft" icon="phone-portrait-outline" label={tem.image} onPress={() => void picture()} />
          {failed ? <Muted role="alert">{tem.failed}</Muted> : null}
          <Muted style={{ fontSize: 13 }}>{tem.imageHint}</Muted>
        </Card>
      ) : null}
      <Muted>{tem.medical}</Muted>
      <Muted style={{ fontSize: 13 }}>{tem.private}</Muted>
    </Screen>
  );
}

function Edit({ card, onDone }: { card: Emergency; onDone: () => void }) {
  const items = useStore((s) => s.items).filter(isTreatment);
  const care = useCare((s) => s.care);
  const [start] = useState(() => ({
    name: card.name ?? '',
    birth: card.birth ?? '',
    blood: card.blood ?? '',
    conditions: card.conditions ?? '',
    allergies: card.allergies ?? '',
    notes: card.notes ?? '',
    meds: card.meds,
    people: card.people.length ? card.people : ([{ name: '', phone: '' }] as Person[]),
  }));
  const [f, setF] = useState(start);
  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));
  const dirty = useDirty(start, f);
  const { leave, dialog } = useLeaveGuard(dirty);
  const save = () => {
    const next = cleanEmergency(f);
    if (next) useEmergency.getState().save(next);
    onDone();
  };
  const person = (i: number, p: Partial<Person>) => set({ people: f.people.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  // Offered, never put on the card for them: some are nobody else's business.
  const known = knownConditions(care?.conditions).map((id) => (id === 'other' && care?.other) || tca.conditions[id]).filter((x) => !f.conditions.includes(x));
  return (
    <>
      <Screen>
        <PageHeader title={tem.title} guarded onClose={() => leave(onDone)} />
        <Muted>{tem.intro}</Muted>
        <Field label={tem.name} value={f.name} onChangeText={(name) => set({ name })} maxLength={MAX.name} autoComplete="name" />
        <Row>
          <DateField label={tem.birth} value={f.birth} onChange={(birth) => set({ birth })} />
        </Row>
        <View style={{ gap: space.sm }}>
          <Field label={tem.conditions} value={f.conditions} onChangeText={(conditions) => set({ conditions })} maxLength={MAX.conditions} />
          {known.length ? (
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {known.map((x) => (
                <Chip key={x} label={`+ ${x}`} onPress={() => set({ conditions: [f.conditions.trim(), x].filter(Boolean).join(', ').slice(0, MAX.conditions) })} />
              ))}
            </Row>
          ) : null}
        </View>
        <Field label={tem.allergies} value={f.allergies} onChangeText={(allergies) => set({ allergies })} maxLength={MAX.allergies} />
        {items.length ? (
          <View testID="emergency-meds" style={{ gap: space.sm }}>
            <FieldLabel>{tem.meds}</FieldLabel>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {items.map((i) => {
                const on = f.meds.includes(i.id);
                return <Chip key={i.id} label={tName(i.name)} on={on} onPress={() => set({ meds: on ? f.meds.filter((x) => x !== i.id) : [...f.meds, i.id] })} />;
              })}
            </Row>
            <Muted style={{ fontSize: 13 }}>{tem.medsHint}</Muted>
          </View>
        ) : null}
        <Field label={tem.notes} value={f.notes} onChangeText={(notes) => set({ notes })} placeholder={tem.notesPh} maxLength={MAX.notes} />
        <View style={{ gap: space.sm }}>
          <FieldLabel>{tem.blood}</FieldLabel>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {BLOOD.map((b) => (
              <Chip key={b} label={b} on={f.blood === b} onPress={() => set({ blood: f.blood === b ? '' : b })} />
            ))}
          </Row>
          <Muted style={{ fontSize: 13 }}>{tem.bloodHint}</Muted>
        </View>
        <Card style={{ gap: space.md }}>
          <Eyebrow>{tem.people}</Eyebrow>
          {f.people.map((p, i) => (
            <Row key={i} style={{ alignItems: 'flex-end', gap: space.sm }}>
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Field label={tca.personName} value={p.name} onChangeText={(name) => person(i, { name })} maxLength={60} autoComplete="off" />
                <Field label={tca.personPhone} value={p.phone} onChangeText={(phone) => person(i, { phone })} maxLength={30} keyboardType="phone-pad" inputMode="tel" autoComplete="off" />
              </View>
              <IconButton icon="trash-outline" tone="ghost" label={tca.removePerson(p.name || String(i + 1))} onPress={() => set({ people: f.people.filter((_, j) => j !== i) })} />
            </Row>
          ))}
          {f.people.length < MAX.people ? <Button compact variant="soft" icon="add" label={tca.addPerson} onPress={() => set({ people: [...f.people, { name: '', phone: '' }] })} style={{ alignSelf: 'flex-start' }} /> : null}
        </Card>
        <SaveBar icon="checkmark" onSave={save} disabled={!dirty} />
      </Screen>
      {dialog}
    </>
  );
}
