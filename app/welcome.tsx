import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BarPreview, NavPicker, TopicsPicker } from '@/components/NavPicker';
import { Body, Button, Muted, Row, Screen, Title } from '@/components/ui';
import { space } from '@/constants/theme';
import { useDiabetes } from '@/lib/diabetesStore';
import { useGoals } from '@/lib/goalsStore';
import { tsu } from '@/lib/i18n';
import { suggestTabs } from '@/lib/navPrefs';
import { useNavPrefs } from '@/lib/navPrefsStore';
import { useStore } from '@/lib/store';

const STEPS = 3;

/**
 * The set-up: what matters, what goes on the bar, a look at the result. Shown
 * once to everyone (people who already use the app start from their current
 * bar), and from Réglages whenever they want it again.
 */
export default function Welcome() {
  const saved = useNavPrefs.getState();
  const [step, setStep] = useState(1);
  const [topics, setTopics] = useState(saved.topics);
  const [tabs, setTabs] = useState(saved.tabs);
  const [touched, setTouched] = useState(false);
  const items = useStore((s) => s.items.length);
  const entries = useDiabetes((s) => s.entries.length);
  const goals = useGoals((s) => s.goals.length);
  const existing = items > 0 || entries > 0 || goals > 0;

  const next = () => {
    // New picks propose a bar; an untouched list leaves the current bar alone.
    if (step === 1 && touched) setTabs(suggestTabs(topics));
    setStep(step + 1);
  };
  const finish = () => {
    const prefs = useNavPrefs.getState();
    prefs.setTopics(topics);
    prefs.setTabs(tabs);
    prefs.finish();
    router.replace('/');
  };

  return (
    <Screen>
      <View style={{ gap: space.sm }}>
        <Muted accessibilityLabel={tsu.stepOf(step, STEPS)}>{tsu.stepOf(step, STEPS)}</Muted>
        <Title>{step === 1 ? tsu.prioritiesTitle : step === 2 ? tsu.navTitle : tsu.doneTitle}</Title>
        <Body>{step === 1 ? tsu.prioritiesHint : step === 2 ? tsu.navHint : tsu.doneHint}</Body>
        {step === 1 && <Muted>{existing ? tsu.existing : tsu.welcomeHint}</Muted>}
      </View>

      {step === 1 && <TopicsPicker topics={topics} onChange={(t) => { setTopics(t); setTouched(true); }} />}
      {step === 2 && <NavPicker tabs={tabs} onChange={setTabs} />}
      {step === 3 && <BarPreview tabs={tabs} />}

      <Row style={{ justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' }}>
        {step > 1 ? <Button variant="soft" icon="chevron-back" label={tsu.back} onPress={() => setStep(step - 1)} /> : <View />}
        {step < STEPS ? <Button icon="chevron-forward" label={step === 1 && !touched && existing ? tsu.keep : tsu.next} onPress={next} /> : <Button icon="checkmark" label={tsu.finish} onPress={finish} />}
      </Row>
    </Screen>
  );
}
