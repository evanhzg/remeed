import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { clock, EntryRow } from '@/components/diabetes';
import { MoodFace } from '@/components/MoodFace';
import { Body, Button, Card, Empty, Icon, Muted, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { type Check, type Custom, dayOf, EMPTY_CARE } from '@/lib/care';
import { formatValue, idsIn } from '@/lib/careFormat';
import { useSignedIn } from '@/lib/account';
import { useCare, useCareReady, useChecks, useHasDiabetes } from '@/lib/careStore';
import { measureName, tca } from '@/lib/careText';
import { type DaySummary, type Entry, formatGlucose, groupByDay } from '@/lib/diabetes';
import { useDiabetes, useDiabetesReady } from '@/lib/diabetesStore';
import { tfl } from '@/lib/flowText';
import { dateLocale, num, t, tpump } from '@/lib/i18n';
import { useBasalWords } from '@/lib/usePump';

const PAGE = 10;
type Day = { day: string; entries: Entry[]; summary?: DaySummary; checks: Check[] };

/** "Mardi 12 janvier": only the first letter is a capital in French. */
function dayTitle(day: string) {
  const s = new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Suivi, what was noted: a line a day, the last one open; a tap opens the others. */
export function FollowJournal() {
  const diabetes = useHasDiabetes();
  // Without an account the check-in doesn't open: the log does.
  const logs = !useSignedIn() || diabetes;
  const ready = useDiabetesReady();
  const careReady = useCareReady();
  const entries = useDiabetes((s) => s.entries);
  const checks = useChecks();
  const [shown, setShown] = useState(PAGE);
  // Only what was changed by hand: the latest day is open by default, even once a new one starts.
  const [turned, setTurned] = useState<Record<string, boolean>>({});
  const days = useMemo(() => {
    const all = new Map<string, Day>();
    if (diabetes) for (const d of groupByDay(entries)) all.set(d.day, { ...d, checks: [] });
    for (const x of checks) {
      const key = dayOf(x.at);
      const d = all.get(key) ?? { day: key, entries: [], checks: [] };
      d.checks.push(x);
      all.set(key, d);
    }
    return [...all.values()].sort((a, b) => b.day.localeCompare(a.day));
  }, [diabetes, entries, checks]);

  if (!ready || !careReady) return null;
  if (!days.length)
    return (
      <Empty
        icon="create-outline"
        title={tfl.emptyJournal}
        action={<Button icon="add" label={logs ? t.logAction : tca.check} onPress={() => router.push((logs ? '/log' : '/check') as Href)} />}
      />
    );
  return (
    <View testID="follow-journal" style={{ gap: space.sm }}>
      {days.slice(0, shown).map((d, i) => {
        const open = turned[d.day] ?? i === 0;
        return <DayCard key={d.day} d={d} open={open} onToggle={() => setTurned((all) => ({ ...all, [d.day]: !open }))} />;
      })}
      {days.length > shown ? <Button variant="soft" label={tfl.allDays} onPress={() => setShown(shown + PAGE * 2)} /> : null}
    </View>
  );
}

function DayCard({ d, open, onToggle }: { d: Day; open: boolean; onToggle: () => void }) {
  const c = usePalette();
  const settings = useDiabetes((s) => s.settings);
  const custom = useCare((s) => (s.care ?? EMPTY_CARE).custom);
  const words = useBasalWords();
  const g = (v: number) => num(formatGlucose(v, settings.unit));
  const s = d.summary;
  const notes = d.entries.filter((e) => !e.auto);
  const mood = d.checks.find((x) => x.values.mood)?.values.mood;
  const count = notes.length + d.checks.length;
  return (
    <Card testID="journal-day" style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={dayTitle(d.day)}
        onPress={onToggle}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 12, paddingHorizontal: space.md, paddingVertical: space.sm, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
        <View style={{ flex: 1 }}>
          <Body style={{ fontFamily: font.textMedium }}>{dayTitle(d.day)}</Body>
          <Muted style={{ fontSize: 13 }}>{[s?.avg !== undefined && `${t.average} ${g(s.avg)}`, count > 0 && tfl.notes(count)].filter(Boolean).join(' · ')}</Muted>
        </View>
        {mood ? <MoodFace level={mood} size={26} /> : null}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}>
          {s && notes.length ? (
            <Muted style={{ fontSize: 13, marginBottom: space.xs }}>
              {[s.min !== undefined && `${g(s.min)}–${g(s.max!)} ${settings.unit}`, `${t.rapid} ${num(s.rapid)} U`, `${words.basal} ${num(s.basal)} U`, `${num(s.carbs)} g`].filter(Boolean).join(' · ')}
            </Muted>
          ) : null}
          {s && (s.autoRapid || s.autoBasal) ? (
            <Muted style={{ fontSize: 13, marginBottom: space.xs }}>{tpump.smartguard(s.autoRapid && num(s.autoRapid), s.autoBasal && num(s.autoBasal))}</Muted>
          ) : null}
          {d.checks.map((x) => (
            <CheckRow key={x.id} x={x} custom={custom} />
          ))}
          {notes.map((e) => (
            <EntryRow key={e.id} entry={e} settings={settings} />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function CheckRow({ x, custom }: { x: Check; custom: Custom[] }) {
  const c = usePalette();
  const care = useCare((s) => s.care) ?? EMPTY_CARE;
  return (
    <Pressable
      testID="check-row"
      accessibilityRole="button"
      onPress={() => router.push(`/check?id=${x.id}` as Href)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: size.tap + 8, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
      {x.values.mood ? <MoodFace level={x.values.mood} size={32} /> : <View style={{ width: 32, alignItems: 'center' }}><Icon name="create-outline" size={20} color={c.muted} /></View>}
      <View style={{ flex: 1, gap: 2 }}>
        <Muted style={{ fontSize: 13 }}>{clock(x.at)}</Muted>
        <Body style={{ fontSize: 15 }}>{idsIn(x, care).map((id) => (id === 'mood' ? formatValue(id, x.values, custom) : `${measureName(id, custom)} ${formatValue(id, x.values, custom)}`)).join(' · ')}</Body>
        {x.note ? <Muted numberOfLines={3}>{x.note}</Muted> : null}
      </View>
    </Pressable>
  );
}
