import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ConditionPicker } from '@/components/ConditionPicker';
import { useChosenFirst } from '@/components/Flow';
import { Chip } from '@/components/diabetes';
import { NoRing } from '@/components/PushPrompt';
import { Body, Button, Card, Eyebrow, Field, Icon, IconButton, Muted, pressedState, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { forMind, knownConditions, MEASURE_IDS } from '@/lib/care';
import { useCare, useCareReady, useHasDiabetes } from '@/lib/careStore';
import { measureName, tca } from '@/lib/careText';
import { tfl } from '@/lib/flowText';
import { CHECK_IN, PRESETS } from '@/lib/reminders';
import { useReminders, useResolvedReminders } from '@/lib/remindersStore';

/** Réglages → Ma santé: what the person lives with, and what the check-in asks. Every tap is kept at once. */
export function CareSettings() {
  return useCareReady() ? <Choices /> : null;
}

function Choices() {
  const c = usePalette();
  const care = useCare((s) => s.care);
  const { setConditions, setMeasures, setOther, addCustom, removeCustom } = useCare.getState();
  const diabetes = useHasDiabetes();
  const reminded = useReminders((s) => s.reminders.some((r) => r.preset === CHECK_IN && r.enabled));
  const checkIn = useResolvedReminders().filter((r) => r.preset === CHECK_IN);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'level' | 'number'>('level');
  const [unit, setUnit] = useState('');
  // Before any choice, what the app already knows is ticked.
  const conditions = care ? knownConditions(care.conditions) : diabetes ? ['diabetes' as const] : [];
  const measures = care?.measures ?? [];
  const custom = care?.custom ?? [];
  const { shown, more, open } = useChosenFirst([...MEASURE_IDS, ...custom.map((m) => m.id)] as string[], measures, !measures.length);
  const toggle = (id: string) => setMeasures(measures.includes(id) ? measures.filter((m) => m !== id) : [...measures, id]);
  const own = () => {
    if (!name.trim()) return;
    addCustom({ name: name.trim(), kind, ...(kind === 'number' && unit.trim() ? { unit: unit.trim() } : {}) });
    setName('');
    setUnit('');
    setAdding(false);
  };
  const remind = () => {
    const { reminders, update, addPreset } = useReminders.getState();
    const old = reminders.find((r) => r.preset === CHECK_IN);
    if (old) update(old.id, { enabled: true });
    else addPreset(PRESETS.find((p) => p.preset === CHECK_IN)!);
  };

  return (
    <View testID="care-settings" style={{ gap: space.lg }}>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tca.pick}</Eyebrow>
        <Muted>{tca.pickHint}</Muted>
        <ConditionPicker value={conditions} onChange={setConditions} chosenFirst={!!care} />
        {conditions.includes('other') ? (
          <Row><Field label={tca.otherName} value={care?.other ?? ''} onChangeText={setOther} maxLength={60} /></Row>
        ) : null}
      </Card>

      <Card style={{ gap: space.sm }}>
        <Eyebrow>{tca.track}</Eyebrow>
        <Muted>{tca.trackHint}</Muted>
        <View testID="measures">
          {shown.map((id) => {
            const on = measures.includes(id);
            const label = measureName(id, custom);
            return (
              <Row key={id} style={{ gap: 0 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  {...pressedState(on)}
                  onPress={() => toggle(id)}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap }}>
                  <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? c.accentText : c.lineStrong} />
                  <Body style={{ flex: 1, color: on ? c.ink : c.ink2 }}>{label}</Body>
                </Pressable>
                {custom.some((m) => m.id === id) ? <IconButton icon="trash-outline" tone="ghost" label={tca.removeOwn(label)} onPress={() => removeCustom(id)} /> : null}
              </Row>
            );
          })}
        </View>
        {more ? <Button compact variant="ghost" icon="chevron-down" label={tfl.others(more)} onPress={open} style={{ alignSelf: 'flex-start' }} /> : null}
        {adding ? (
          <View style={{ gap: space.md, paddingTop: space.sm }}>
            <Row><Field label={tca.ownName} value={name} onChangeText={setName} maxLength={40} autoFocus onSubmitEditing={own} /></Row>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Chip label={tca.ownLevel} on={kind === 'level'} onPress={() => setKind('level')} />
              <Chip label={tca.ownNumber} on={kind === 'number'} onPress={() => setKind('number')} />
            </Row>
            {kind === 'number' ? <Row><Field label={tca.ownUnit} value={unit} onChangeText={setUnit} maxLength={12} onSubmitEditing={own} /></Row> : null}
            <Button icon="checkmark" label={tca.addOwn} disabled={!name.trim()} onPress={own} style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : (
          <Button variant="soft" icon="add" label={tca.own} onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start' }} />
        )}
      </Card>

      {measures.length ? (
        <Card style={{ gap: space.sm }}>
          <Eyebrow>{tca.check}</Eyebrow>
          {reminded ? (
            <Row>
              <Icon name="notifications" size={20} color={c.warm} />
              <Body>{tca.reminded}</Body>
            </Row>
          ) : (
            <Button variant="soft" icon="notifications-outline" label={tca.remind} onPress={remind} style={{ alignSelf: 'flex-start' }} />
          )}
          {reminded ? <NoRing list={checkIn} /> : null}
          {forMind(care) ? <Button variant="soft" icon="heart-outline" label={tca.support} onPress={() => router.push('/support' as Href)} style={{ alignSelf: 'flex-start' }} /> : null}
        </Card>
      ) : null}
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name="lock-closed-outline" size={18} color={c.muted} />
        <Muted style={{ flex: 1 }}>{tca.private}</Muted>
      </Row>
    </View>
  );
}
