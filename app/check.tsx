import { type Href, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { MeasureField } from '@/components/CareInputs';
import { Chip, clock } from '@/components/diabetes';
import { Button, Card, Field, goBack, Muted, PageHeader, Row, SaveBar, Screen, useDirty, useLeaveGuard } from '@/components/ui';
import { space } from '@/constants/theme';
import { type Check, EMPTY_CARE, keysOf, MEASURES, pairOk } from '@/lib/care';
import { dayLabel, idsIn } from '@/lib/careFormat';
import { dayOf } from '@/lib/care';
import { useCare, useCareReady, useChecks } from '@/lib/careStore';
import { tca } from '@/lib/careText';
import { ask } from '@/lib/i18n';
import { useConfirm } from '@/lib/useConfirm';

const close = () => goBack('/' as Href);

/** The check-in: whatever the person wants to note today, nothing compulsory. /check?id= edits one. */
export default function CheckIn() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const ready = useCareReady();
  const checks = useChecks();
  if (!ready) return null;
  const entry = checks.find((x) => x.id === id);
  return <Form key={entry?.id ?? 'new'} entry={entry} checks={checks} />;
}

function Form({ entry, checks }: { entry?: Check; checks: Check[] }) {
  const care = useCare((s) => s.care) ?? EMPTY_CARE;
  const { addCheck, editCheck, remove } = useCare.getState();
  const [values, setValues] = useState<Record<string, number>>(entry?.values ?? {});
  const [note, setNote] = useState(entry?.note ?? '');
  const [yesterday, setYesterday] = useState(false);
  const [confirm, press] = useConfirm(ask(tca.deleteCheck));
  const form = { values, note, yesterday };
  const [start] = useState(form);
  const dirty = useDirty(start, form);
  const { leave, dialog } = useLeaveGuard(dirty);

  // Typed numbers (weight, blood pressure…) step from the last one noted.
  const last: Record<string, number> = {};
  for (const x of checks) for (const [k, v] of Object.entries(x.values)) if (!(k in last)) last[k] = v;

  const ids = [...new Set([...(care.measures.length ? care.measures : ['mood']), ...(entry ? idsIn(entry, care) : [])])].filter((m) => Object.hasOwn(MEASURES, m) || care.custom.some((x) => x.id === m));
  const set = (key: string, v: number | undefined) =>
    setValues((old) => {
      const next = { ...old };
      if (v === undefined) delete next[key];
      else next[key] = v;
      return next;
    });
  const some = Object.keys(values).length > 0 || !!note.trim();
  const canSave = some && pairOk(values) && dirty;
  const save = () => {
    if (!canSave) return;
    const text = note.trim() || undefined;
    if (entry) editCheck(entry.id, { at: entry.at, values, note: text });
    else {
      const at = new Date();
      // Yesterday's check-in is an evening one.
      if (yesterday) {
        at.setDate(at.getDate() - 1);
        at.setHours(21, 0, 0, 0);
      }
      addCheck({ at: at.toISOString(), values, note: text });
    }
    close();
  };

  return (
    <>
      <Screen>
        <PageHeader title={entry ? tca.editCheck : tca.check} guarded onClose={() => leave(close)} />
        {entry ? (
          <Muted>{`${dayLabel(dayOf(entry.at))}, ${clock(entry.at)}`}</Muted>
        ) : (
          <Row style={{ gap: space.sm }}>
            <Chip label={tca.doneToday} on={!yesterday} onPress={() => setYesterday(false)} />
            <Chip label={tca.yesterday} on={yesterday} onPress={() => setYesterday(true)} />
          </Row>
        )}
        {ids.map((m) => (
          <Card key={m} style={{ paddingVertical: space.md }}>
            <MeasureField id={m} custom={care.custom} values={Object.fromEntries(keysOf(m).flatMap((k) => (k in values ? [[k, values[k]]] : [])))} last={last} onChange={set} />
          </Card>
        ))}
        <Row>
          <Field label={tca.note} value={note} onChangeText={setNote} multiline maxLength={2000} />
        </Row>
        {entry ? (
          <Button
            variant="danger"
            icon="trash-outline"
            label={confirm ? ask(tca.deleteCheck) : tca.deleteCheck}
            onPress={() =>
              press(() => {
                remove(entry.id);
                close();
              })
            }
          />
        ) : null}
        <View>{some ? null : <Muted>{tca.nothing}</Muted>}</View>
        <SaveBar icon="checkmark" onSave={save} disabled={!canSave} />
      </Screen>
      {dialog}
    </>
  );
}
