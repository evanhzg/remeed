import { useState } from 'react';
import { View } from 'react-native';
import { Faces } from '@/components/CareInputs';
import { Chip } from '@/components/diabetes';
import { Fold } from '@/components/Flow';
import { EscalationCard } from '@/components/Escalation';
import { saveEntries } from '@/components/QuickLog';
import type { Escalation } from '@/lib/medSafety';
import { Body, Button, Card, Eyebrow, Field, IconButton, Mono, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { fromUnit, isPlausible, parseNumber, RECHECK_MINUTES } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { dateLocale } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { cutNote, KETONES, type SickCheck, TEMP } from '@/lib/modes';
import { useModes } from '@/lib/modesStore';
import { checkValues, sickTime, tmo } from '@/lib/modesText';
import { doneOn, resolve } from '@/lib/reminders';
import { useReminders } from '@/lib/remindersStore';
import { useToast } from '@/lib/toast';

/** A check answers the sick-day rings of today that have rung, or are about to. */
function markChecksDone(now: number) {
  const { reminders, update } = useReminders.getState();
  for (const r of reminders) {
    if (!r.enabled || !r.preset?.startsWith('sick:')) continue;
    const { state, dueAt } = resolve(r, { now });
    if (state !== 'done' && dueAt !== null && dueAt <= now + 60 * 60_000) update(r.id, doneOn(r, now));
  }
}

/** "Faire le point": a few optional fields, one button. */
export function CheckForm() {
  const diabetes = useHasDiabetes();
  const ready = useDiabetesReady();
  const unit = useDiabetes((s) => s.settings.unit);
  const [glucose, setGlucose] = useState('');
  const [ketones, setKetones] = useState('');
  const [temp, setTemp] = useState('');
  const [drank, setDrank] = useState(false);
  const [vomit, setVomit] = useState(false);
  const [feel, setFeel] = useState<number>();
  const [note, setNote] = useState('');
  const [noting, setNoting] = useState(false);
  const [bad, setBad] = useState<string[]>([]);
  const [level, setLevel] = useState<Escalation>();
  const [saved, setSaved] = useState(false);
  const sugar = diabetes && ready;
  const filled = !!((sugar && (glucose.trim() || ketones.trim())) || temp.trim() || drank || vomit || feel || note.trim());
  const typed = <T,>(set: (v: T) => void) => (v: T) => (set(v), setBad([]), setSaved(false));

  const save = () => {
    const wrong: string[] = [];
    const read = (text: string, name: string, to: (n: number) => number, ok: (n: number) => boolean) => {
      if (!text.trim()) return undefined;
      const n = parseNumber(text);
      if (n !== undefined && ok(to(n))) return to(n);
      wrong.push(name);
      return undefined;
    };
    const same = (n: number) => n;
    const g = sugar ? read(glucose, tmo.kGlucose, (n) => fromUnit(n, unit), (n) => isPlausible('glucose', n)) : undefined;
    const k = sugar ? read(ketones, tmo.kKetones, same, (n) => n >= KETONES.min && n <= KETONES.max) : undefined;
    const t = read(temp, tmo.kTemp, same, (n) => n >= TEMP.min && n <= TEMP.max);
    if (wrong.length) return setBad(wrong);
    if (!useModes.getState().modes?.sick) return;
    const at = Date.now();
    let entryId: string | undefined;
    setLevel(undefined);
    if (g !== undefined) {
      setLevel(saveEntries([{ kind: 'glucose', value: g }], undefined, new Date(at)).level);
      entryId = useDiabetes.getState().entries[0]?.id;
    }
    useModes.getState().addCheck({
      at,
      ...(g !== undefined ? { glucose: g, entryId } : {}),
      ...(k !== undefined ? { ketones: k } : {}),
      ...(t !== undefined ? { temp: t } : {}),
      ...(drank ? { drank } : {}),
      ...(vomit ? { vomit } : {}),
      ...(feel ? { feel } : {}),
      ...(note.trim() ? { note: cutNote(note.trim()) } : {}),
    });
    markChecksDone(at);
    setGlucose('');
    setKetones('');
    setTemp('');
    setDrank(false);
    setVomit(false);
    setFeel(undefined);
    setNote('');
    setNoting(false);
    setSaved(true);
  };

  return (
    <Card testID="sick-check" style={{ gap: space.md }}>
      <View>
        <Eyebrow>{tmo.check}</Eyebrow>
        <Muted style={{ fontSize: 13 }}>{tmo.checkHint}</Muted>
      </View>
      <Row style={{ flexWrap: 'wrap', gap: space.sm, alignItems: 'flex-end' }}>
        {sugar ? <Field label={tmo.glucose(unit)} value={glucose} onChangeText={typed(setGlucose)} keyboardType="decimal-pad" inputMode="decimal" /> : null}
        {sugar ? <Field label={tmo.ketones} value={ketones} onChangeText={typed(setKetones)} keyboardType="decimal-pad" inputMode="decimal" /> : null}
        <Field label={tmo.temp} value={temp} onChangeText={typed(setTemp)} keyboardType="decimal-pad" inputMode="decimal" />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Chip label={tmo.drank} on={drank} onPress={() => typed(setDrank)(!drank)} />
        <Chip label={tmo.vomit} on={vomit} onPress={() => typed(setVomit)(!vomit)} />
      </Row>
      <View style={{ gap: space.xs }}>
        <Muted style={{ fontSize: 13 }}>{tmo.feel}</Muted>
        <Faces value={feel} onChange={typed(setFeel)} />
      </View>
      {noting ? (
        <Row>
          <Field label={tmo.note} value={note} onChangeText={typed(setNote)} multiline maxLength={300} autoFocus />
        </Row>
      ) : (
        <Button compact variant="ghost" icon="create-outline" label={tmo.addNote} onPress={() => setNoting(true)} style={{ alignSelf: 'flex-start' }} />
      )}
      {bad.length ? <Body role="alert">{tmo.bad(bad.join(', '))}</Body> : null}
      <Button label={tmo.saveCheck} disabled={!filled} onPress={save} />
      {level ? <EscalationCard level={level} sickDay={false} /> : null}
      {saved ? <Muted role="status">{tmo.saved}</Muted> : null}
      <Muted style={{ fontSize: 13 }}>{tmo.neutral}</Muted>
    </Card>
  );
}

/** Deletes a check, and the log entry made with it, with "undo". */
function removeCheck(check: SickCheck) {
  const log = useDiabetes.getState();
  const entry = log.entries.find((e) => e.id === check.entryId);
  if (entry) {
    log.remove(entry.id);
    // The countdown to check again started by this reading goes with it.
    if (log.recheckAt && Date.parse(log.recheckAt) - Date.parse(entry.at) === RECHECK_MINUTES * 60_000) log.clearRecheck();
  }
  useModes.getState().removeCheck(check.id);
  useToast.getState().show({
    text: tmo.removed,
    action: tmo.undo,
    onUndo: () => {
      let entryId = check.entryId;
      if (entry) {
        const { id: _old, ...again } = entry;
        useDiabetes.getState().add([again]);
        entryId = useDiabetes.getState().entries[0]?.id;
      }
      useModes.getState().restoreCheck({ ...check, ...(entryId ? { entryId } : {}) });
    },
  });
}

/** The checks of the sick day under way, newest first. */
export function CheckList({ checks }: { checks: SickCheck[] }) {
  const c = usePalette();
  const unit = useDiabetes((s) => s.settings.unit);
  const today = dayOf(Date.now());
  const list = [...checks].reverse();
  const when = (at: number) => (dayOf(at) === today ? sickTime(at) : `${new Date(at).toLocaleDateString(dateLocale, { weekday: 'short' })} ${sickTime(at)}`);
  return (
    <View testID="sick-checks" style={{ gap: space.xs }}>
      <Eyebrow>{tmo.checksTitle}</Eyebrow>
      {list.length ? null : <Muted>{tmo.noChecks}</Muted>}
      <Fold items={list} first={3}>
        {(x) => (
          <Row key={x.id} style={{ gap: space.sm, alignItems: 'center' }}>
            <Mono style={{ color: c.muted, fontSize: 13, minWidth: 44 }}>{when(x.at)}</Mono>
            <Body style={{ flex: 1, fontSize: 15 }}>{checkValues(x, unit)}</Body>
            <IconButton icon="trash-outline" tone="ghost" label={tmo.removeCheck(when(x.at))} onPress={() => removeCheck(x)} />
          </Row>
        )}
      </Fold>
    </View>
  );
}
