import { type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { callNumber, CrisisLines } from '@/components/CrisisLines';
import { Body, Button, Card, Eyebrow, Field, goBack, IconButton, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard } from '@/components/ui';
import { space } from '@/constants/theme';
import { type Person, type Plan, telOf } from '@/lib/care';
import { useCare, useCareReady } from '@/lib/careStore';
import { tca } from '@/lib/careText';

const close = () => goBack('/' as Href);
const FIELDS = [
  { key: 'helps', label: tca.helps, hint: tca.helpsEx },
  { key: 'reasons', label: tca.reasons, hint: tca.reasonsEx },
  { key: 'signs', label: tca.signs, hint: tca.signsEx },
] as const;

/** The support plan: who to call first, then what helps. Read on a hard day, written on a better one. */
export default function Support() {
  const ready = useCareReady();
  const plan = useCare((s) => s.care?.plan);
  const [editing, setEditing] = useState(false);
  if (!ready) return null;
  if (editing) return <Edit plan={plan ?? {}} onDone={() => setEditing(false)} />;
  const people = (plan?.people ?? []).filter((p) => p.name || p.phone);
  const written = people.length > 0 || FIELDS.some((f) => plan?.[f.key]);
  return (
    <Screen>
      <PageHeader title={tca.support} onClose={close} right={written ? <Button compact variant="soft" icon="create-outline" label={tca.edit} onPress={() => setEditing(true)} /> : undefined} />
      {people.length ? (
        <Card testID="plan-people" style={{ gap: space.sm }}>
          <Eyebrow>{tca.people}</Eyebrow>
          {people.map((p, i) => {
            const tel = telOf(p.phone);
            return tel ? <Button key={i} icon="call" label={tca.call(p.name || p.phone!)} onPress={() => callNumber(tel)} /> : <Body key={i}>{p.name}</Body>;
          })}
        </Card>
      ) : null}
      <CrisisLines />
      {FIELDS.filter((f) => plan?.[f.key]).map((f) => (
        <Card key={f.key} style={{ gap: space.xs }}>
          <Eyebrow>{f.label}</Eyebrow>
          <Body>{plan![f.key]}</Body>
        </Card>
      ))}
      {written ? null : (
        <Card style={{ gap: space.md }}>
          <Body>{tca.supportBody}</Body>
          <Button variant="soft" icon="create-outline" label={tca.start} onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
        </Card>
      )}
      <Muted style={{ fontSize: 13 }}>{tca.private}</Muted>
    </Screen>
  );
}

function Edit({ plan, onDone }: { plan: Plan; onDone: () => void }) {
  const initial = { helps: plan.helps ?? '', reasons: plan.reasons ?? '', signs: plan.signs ?? '', people: plan.people?.length ? plan.people : [{ name: '', phone: '' }] };
  const [f, setF] = useState(initial);
  const [start] = useState(initial);
  const dirty = useDirty(start, f);
  const { leave, dialog } = useLeaveGuard(dirty);
  const person = (i: number, p: Partial<Person>) => setF({ ...f, people: f.people.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const save = () => {
    const text = (v: string) => v.trim() || undefined;
    useCare.getState().setPlan({
      helps: text(f.helps),
      reasons: text(f.reasons),
      signs: text(f.signs),
      people: f.people.map((p) => ({ name: p.name.trim(), phone: p.phone?.trim() || undefined })).filter((p) => p.name || p.phone),
    });
    onDone();
  };
  return (
    <>
      <Screen>
        <PageHeader title={tca.support} guarded onClose={() => leave(onDone)} />
        <Muted>{tca.supportBody}</Muted>
        <Card style={{ gap: space.md }}>
          <Eyebrow>{tca.people}</Eyebrow>
          {f.people.map((p, i) => (
            <Row key={i} style={{ alignItems: 'flex-end', gap: space.sm }}>
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Field label={tca.personName} value={p.name} onChangeText={(name) => person(i, { name })} maxLength={60} autoComplete="off" />
                <Field label={tca.personPhone} value={p.phone} onChangeText={(phone) => person(i, { phone })} maxLength={30} keyboardType="phone-pad" inputMode="tel" autoComplete="off" />
              </View>
              <IconButton icon="trash-outline" tone="ghost" label={tca.removePerson(p.name || String(i + 1))} onPress={() => setF({ ...f, people: f.people.filter((_, j) => j !== i) })} />
            </Row>
          ))}
          <Button compact variant="soft" icon="add" label={tca.addPerson} onPress={() => setF({ ...f, people: [...f.people, { name: '', phone: '' }] })} style={{ alignSelf: 'flex-start' }} />
        </Card>
        {FIELDS.map((x) => (
          <Row key={x.key}>
            <Field label={x.label} value={f[x.key]} onChangeText={(v) => setF({ ...f, [x.key]: v })} placeholder={x.hint} multiline maxLength={2000} />
          </Row>
        ))}
        <SaveBar icon="checkmark" onSave={save} disabled={!dirty} />
      </Screen>
      {dialog}
    </>
  );
}
