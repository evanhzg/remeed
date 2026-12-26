import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop } from '@/components/Backdrop';
import { rangeColor } from '@/components/diabetes';
import { useReducedMotion } from '@/components/Gummy';
import { BarPreview, NavPicker, TopicsPicker } from '@/components/NavPicker';
import { Faces } from '@/components/CareInputs';
import { ConditionPicker } from '@/components/ConditionPicker';
import { Stage3D } from '@/components/Stage3D';
import { SignInForm } from '@/components/SyncCard';
import { CodeEntry } from '@/components/Tutors';
import { ThemePicker } from '@/components/ThemePicker';
import { Body, Button, Display, Field, H2, Icon, IconButton, Muted, RangeBadge, Row, Title, usePalette } from '@/components/ui';
import { Chip } from '@/components/diabetes';
import { PersonSheet } from '@/components/People';
import { tfor } from '@/lib/forText';
import { usePeople } from '@/lib/peopleStore';
import { radius, space } from '@/constants/theme';
import { useSignedIn } from '@/lib/account';
import { dismissBoot } from '@/lib/boot';
import { type ConditionId, knownConditions } from '@/lib/care';
import { useCare, useHasDiabetes } from '@/lib/careStore';
import { circlesIBelong, useMe } from '@/lib/circleApi';
import { useHelping, useNothingOfMine } from '@/lib/circleHome';
import { takeEntry } from '@/lib/entry';
import { useAnswer } from '@/lib/consentStore';
import { tcw } from '@/lib/circleWelcomeText';
import { tca } from '@/lib/careText';
import { classify, formatGlucose } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { useGoals } from '@/lib/goalsStore';
import { num, tmenu, tsu, tsync, ttr } from '@/lib/i18n';
import { guestMay } from '@/lib/nav';
import { suggestTabs } from '@/lib/navPrefs';
import { ONBOARDING_VERSION, useNavPrefs } from '@/lib/navPrefsStore';
import type { SceneId } from '@/lib/scene3d';
import { useStore } from '@/lib/store';
import { useSync } from '@/lib/sync';
import { accountName } from '@/lib/tutorText';

const ALL = ['hello', 'health', 'glucose', 'feel', 'stock', 'reminders', 'circle', 'look', 'account', 'topics', 'bar', 'done'] as const;
type Step = (typeof ALL)[number];
const SCENE: Record<Step, SceneId> = { hello: 'tablet', look: 'tablet', health: 'tablet', glucose: 'drop', feel: 'tablet', stock: 'blister', reminders: 'bell', circle: 'circle', account: 'tablet', topics: 'tablet', bar: 'tablet', done: 'party' };

const BLISTER = 8;
const LOW = 2;
const PEOPLE = 4;

/**
 * The first start: what remeed does, with things to play with (nothing is saved),
 * light or dark (kept at once), then what matters and what goes on the bar. "Passer" leaves at any
 * time and changes nothing. Shown once, and from Réglages whenever wanted.
 */
export default function Welcome() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const saved = useNavPrefs.getState();
  const settings = useDiabetes((s) => s.settings);
  const [at, setAt] = useState(0);
  const signedIn = useSignedIn();
  const email = useSync((s) => s.email);
  // Just signed in: the account's choices are on their way, wait for them before what follows.
  const syncing = useSync((s) => s.status === 'syncing');
  // Without an account, the app is Plan and Stock: the tour ends there. "Passer" keeps the bar as it is.
  const leave = () => {
    const prefs = useNavPrefs.getState();
    prefs.finish();
    if (signedIn) prefs.endSetup();
    // A link opened on a first visit: there, unless it needs an account nobody has.
    const entry = takeEntry();
    router.replace((entry && (signedIn || guestMay(entry.split('?')[0])) ? entry : signedIn ? '/' : '/plan') as Href);
  };
  // What they live with decides which of the two health screens follow.
  const knew = useHasDiabetes();
  const [conditions, setConditions] = useState<ConditionId[]>(() => { const care = useCare.getState().care; return care ? knownConditions(care.conditions) : knew ? ['diabetes'] : []; });
  const [chose, setChose] = useState(false);
  const [mood, setMood] = useState<number | undefined>(undefined);
  // Who remeed is for (decision 1 A): this phone's main person. Their name is kept on "Suivant".
  const mainName = usePeople((s) => s.people?.main.name ?? '');
  const [whom, setWhom] = useState<'me' | 'other' | 'both'>(() => (usePeople.getState().people?.main.name ? 'other' : 'me'));
  const [whomName, setWhomName] = useState(() => usePeople.getState().people?.main.name ?? '');
  // Untouched here, the choice follows a name that arrives meanwhile (synced from the account).
  const [whomTouched, setWhomTouched] = useState(false);
  useEffect(() => {
    if (whomTouched || !mainName) return;
    setWhom('other');
    setWhomName(mainName);
  }, [mainName, whomTouched]);
  const typedName = whom === 'other' ? whomName.trim() : '';
  // "Passer" with a name typed and not kept yet asks first.
  const [asking, setAsking] = useState(false);
  const skip = () => (typedName && typedName !== mainName ? setAsking(true) : leave());
  const [adding, setAdding] = useState(false);
  const diabetes = conditions.includes('diabetes');
  // The bar is chosen once per account: never without one (it is Plan and Stock), and not again on a new device.
  // `?part=end`: someone signed in for the first time after a tour without an account, only that part.
  const params = useLocalSearchParams<{ part?: string; at?: string }>();
  const end = params.part === 'end';
  const setupDone = useNavPrefs((p) => p.setupDone);
  const chooses = signedIn && !setupDone;
  const STEPS = ALL.filter((s) =>
    end
      ? s === 'topics' || s === 'bar' || s === 'done'
      : s === 'glucose'
        ? diabetes
        : s === 'feel'
          ? !diabetes || conditions.length > 1
          : s === 'topics' || s === 'bar'
            ? chooses
            : true,
  );
  // Back from Google & co (app/auth.tsx): on at the account step, not from the start.
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !params.at) return;
    jumped.current = true;
    const i = STEPS.indexOf(params.at as Step);
    if (i > 0) setAt(i);
  }, [params.at, STEPS]);
  // Finishing marks the set-up done, which takes the bar steps out: stay on the last one meanwhile.
  const step = STEPS[Math.min(at, STEPS.length - 1)];
  const [topics, setTopics] = useState(saved.topics);
  const [tabs, setTabs] = useState(saved.tabs);
  const [touched, setTouched] = useState(false);
  // The account's choices may arrive during the tour (signed in on the account step): start from them.
  const savedTabs = useNavPrefs((p) => p.tabs);
  const savedTopics = useNavPrefs((p) => p.topics);
  useEffect(() => {
    if (touched) return;
    setTabs(savedTabs);
    setTopics(savedTopics);
  }, [savedTabs, savedTopics]);
  const [pokes, setPokes] = useState(0);
  const [glucose, setGlucose] = useState(110);
  const [left, setLeft] = useState(BLISTER);
  const [people, setPeople] = useState(1);
  const existing = useStore((s) => s.items.length) + useDiabetes((s) => s.entries.length) + useGoals((s) => s.goals.length) > 0;

  // Signed in during a first start, in a circle, nothing of their own: they came to help. The tour ends here.
  const helping = useHelping().length > 0;
  const empty = useNothingOfMine();
  const me = useMe();
  const synced = useSync((s) => s.status === 'idle' || s.status === 'consent');
  const firstStart = useNavPrefs((p) => p.seen < ONBOARDING_VERSION);
  useEffect(() => {
    if (helping && synced && firstStart && !chose) leave();
  }, [helping, synced, firstStart, chose]);

  // Just signed in here: whether the data goes online is asked before what follows. Not of someone who came to help, for whom the tour ends.
  const answer = useAnswer();
  const [put, setPut] = useState(false);
  useEffect(() => {
    if (put || step !== 'account' || !signedIn || !synced || answer !== 'ask' || !me?.id) return;
    let alive = true;
    const helper = empty ? circlesIBelong(me.id).then((o) => o.length > 0, () => true) : Promise.resolve(false);
    void helper.then((h) => {
      if (!alive || h) return;
      setPut(true);
      router.push('/consent' as Href);
    });
    return () => {
      alive = false;
    };
  }, [put, step, signedIn, synced, answer, empty, me?.id]);

  // The page's loader stays until the 3D tablet can take its place; never for long.
  useEffect(() => {
    const id = setTimeout(dismissBoot, 4000);
    return () => clearTimeout(id);
  }, []);


  const next = () => {
    if (step === 'done') {
      const prefs = useNavPrefs.getState();
      if (chose) useCare.getState().setConditions(conditions);
      if (STEPS.includes('bar')) {
        prefs.setTopics(topics);
        prefs.setTabs(tabs);
      }
      return leave();
    }
    if (step === 'health') {
      const { renameMain } = usePeople.getState();
      if (typedName) renameMain(typedName);
      // "Moi" chosen here, off a name: the main person is "Moi" once more. Never without a choice made here.
      else if (mainName && whomTouched) renameMain('');
    }
    // New picks propose a bar; an untouched list leaves the current bar alone.
    if (step === 'topics' && touched) setTabs(suggestTabs(topics));
    setAt(at + 1);
  };

  const story = step !== 'topics' && step !== 'bar' && step !== 'health' && step !== 'account';
  const range = classify(glucose, settings);
  const play: Partial<Record<Step, ReactNode>> = {
    hello: (
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <View testID="tour-proofs" style={{ gap: space.xs }}>
          {ttr.proofs.map((p) => (
            <Row key={p} style={{ gap: space.sm }}>
              <Icon name="checkmark-circle" size={18} color={c.accentText} />
              <Body style={{ flex: 1 }}>{p}</Body>
            </Row>
          ))}
        </View>
        {!signedIn ? <Button compact variant="ghost" icon="log-in-outline" label={ttr.haveAccount} onPress={() => setAt(STEPS.indexOf('account'))} /> : null}
        {!signedIn && firstStart ? <Button compact variant="ghost" icon="people-outline" label={tcw.invited} onPress={() => router.push('/join')} /> : null}
        <Muted>{ttr.touch}</Muted>
      </View>
    ),
    look: <ThemePicker />,
    health: (
      <View style={{ gap: space.md }}>
        <View role="group" aria-label={tfor.whomTitle} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {(['me', 'other', 'both'] as const).map((k) => (
            <Chip key={k} label={k === 'me' ? tfor.whomMe : k === 'other' ? tfor.whomOther : tfor.whomBoth} on={whom === k} onPress={() => { setWhom(k); setWhomTouched(true); }} />
          ))}
        </View>
        {whom === 'other' ? <Field label={tfor.whomName} value={whomName} onChangeText={(v) => { setWhomName(v); setWhomTouched(true); }} maxLength={40} autoComplete="off" /> : null}
        {whom === 'both' ? (
          <View style={{ gap: space.xs, alignItems: 'flex-start' }}>
            <Button compact variant="soft" icon="person-add-outline" label={tfor.addA11y} onPress={() => setAdding(true)} />
            <Muted style={{ fontSize: 13 }}>{tfor.whomBothHint}</Muted>
          </View>
        ) : null}
        {adding ? <PersonSheet onClose={() => setAdding(false)} onSaved={() => setAdding(false)} /> : null}
        {/* What they live with: about the person just named. */}
        <View style={{ gap: space.xs, marginTop: space.sm }}>
          <H2>{typedName ? tfor.livesWith(typedName) : tca.pick}</H2>
          <Muted>{typedName ? tfor.livesWithHint : tca.pickHint}</Muted>
        </View>
        <ConditionPicker value={conditions} onChange={(v) => { setConditions(v); setChose(true); }} />
        <Muted style={{ fontSize: 13 }}>{tca.private}</Muted>
      </View>
    ),
    feel: <Faces value={mood} onChange={setMood} />,
    account: signedIn ? <Body testID="tour-signed-in">{ttr.signedIn(accountName(email ?? ''))}</Body> : <View style={{ gap: space.md }}><SignInForm back="/welcome?at=account" /><CodeEntry /></View>,
    glucose: (
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Row>
          <IconButton icon="remove" label={ttr.lower} onPress={() => setGlucose(Math.max(40, glucose - 20))} />
          <Row style={{ alignItems: 'baseline', gap: space.xs, minWidth: 116, justifyContent: 'center' }}>
            <Display testID="tour-glucose" style={{ fontSize: 34 }} color={rangeColor(c, range)}>{num(formatGlucose(glucose, settings.unit))}</Display>
            <Muted>{settings.unit}</Muted>
          </Row>
          <IconButton icon="add" label={ttr.higher} onPress={() => setGlucose(Math.min(320, glucose + 20))} />
        </Row>
        <RangeBadge range={range} />
      </View>
    ),
    stock: (
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        {left > 0 ? (
          <Button variant="warm" icon="checkmark" label={ttr.take} onPress={() => setLeft(left - 1)} />
        ) : (
          <Button variant="soft" icon="refresh" label={ttr.refill} onPress={() => setLeft(BLISTER)} />
        )}
        <Body testID="tour-left" style={{ color: left <= LOW ? c.warn : c.ink }}>{left > LOW ? ttr.left(left) : ttr.low(left)}</Body>
      </View>
    ),
    reminders: <Button variant="warm" icon="notifications-outline" label={ttr.ring} style={{ alignSelf: 'flex-start' }} onPress={() => setPokes(pokes + 1)} />,
    circle: (
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        {people < PEOPLE ? (
          <Button variant="soft" icon="person-add-outline" label={ttr.invite} onPress={() => setPeople(people + 1)} />
        ) : (
          <Button variant="soft" icon="refresh" label={ttr.again} onPress={() => setPeople(1)} />
        )}
        <Body testID="tour-people">{ttr.people(people)}</Body>
      </View>
    ),
    topics: <TopicsPicker diabetes={diabetes} topics={topics} onChange={(t) => { setTopics(t); setTouched(true); }} />,
    bar: <NavPicker tabs={tabs} onChange={setTabs} />,
    done: <BarPreview tabs={signedIn ? tabs : ['stock', 'plan']} />,
  };
  const text: Record<Step, [title: string, body: string]> = {
    ...ttr.story,
    look: [tmenu.lookTitle, tmenu.lookBody],
    health: [tfor.whomTitle, tfor.whomBody],
    feel: [tca.feelTitle, tca.feelBody],
    account: [ttr.accountTitle, ttr.accountBody],
    topics: [tsu.prioritiesTitle, tsu.prioritiesHint],
    bar: [tsu.navTitle, tsu.navHint],
    done: [tsu.doneTitle, tsu.doneHint],
  };

  // What is shown here but not there without an account.
  const accountOnly: Partial<Record<Step, string>> = { feel: ttr.needsAccount, reminders: ttr.ringNeedsAccount, circle: ttr.needsAccount };
  // On a short phone the sign-in form needs the room of the picture, so "Create my account" shows.
  const short = useWindowDimensions().height < 760 && step === 'account' && !signedIn;

  const words = (
    <FadeUp key={step}>
      <View style={{ gap: space.sm }}>
        <Title style={{ fontSize: 30, lineHeight: 34 }}>{text[step][0]}</Title>
        <Body>{short ? ttr.accountShort : text[step][1]}</Body>
        {!signedIn && accountOnly[step] ? (
          <Row testID="tour-account-only" style={{ gap: space.xs }}>
            <Icon name="person-circle-outline" size={16} color={c.muted} />
            <Muted style={{ fontSize: 13 }}>{accountOnly[step]}</Muted>
          </Row>
        ) : null}
        {step === 'topics' && existing ? <Muted>{tsu.existing}</Muted> : null}
      </View>
      {asking ? (
        <View testID="keep-name" role="alertdialog" aria-label={tfor.keepAsk(typedName)} style={{ gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface }}>
          <H2>{tfor.keepAsk(typedName)}</H2>
          <Body>{tfor.keepBody(typedName)}</Body>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Button
              label={tfor.keepYes}
              onPress={() => {
                usePeople.getState().renameMain(typedName);
                leave();
              }}
            />
            <Button variant="soft" label={tfor.keepNo} onPress={leave} />
          </Row>
        </View>
      ) : (
        play[step]
      )}
    </FadeUp>
  );
  const web = Platform.OS === 'web';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Backdrop />
      <View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          paddingHorizontal: space.lg,
          paddingTop: insets.top + space.sm,
          paddingBottom: web ? (`max(env(safe-area-inset-bottom), ${space.lg}px)` as unknown as number) : Math.max(insets.bottom, space.lg),
        }}>
        <Row style={{ justifyContent: 'space-between', minHeight: 48, zIndex: 1 }}>
          <View accessible accessibilityLabel={tsu.stepOf(at + 1, STEPS.length)} style={{ flexDirection: 'row', gap: 6, flex: 1, maxWidth: 220 }}>
            {STEPS.map((s, i) => (
              <View key={s} style={{ flex: i === at ? 2 : 1, height: 5, borderRadius: 3, backgroundColor: i <= at ? c.accent : c.lineDefault }} />
            ))}
          </View>
          {step === 'done' ? null : <Button compact variant="ghost" label={ttr.skip} onPress={skip} />}
        </Row>

        {/* One canvas for the whole tour, from edge to edge and up behind the header. It shrinks when there is something to choose. */}
        <View style={[{ marginHorizontal: -space.lg }, story ? { flex: 1, minHeight: 140, marginTop: -48 } : { height: 120 }, short && { display: 'none' }]}>
          <Stage3D
            scene={SCENE[step]}
            count={step === 'stock' ? left : step === 'circle' ? people : undefined}
            tint={step === 'glucose' ? rangeColor(c, range) : undefined}
            pokes={pokes}
            onReady={dismissBoot}
          />
        </View>

        {story ? <View>{words}</View> : <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.lg }}>{words}</ScrollView>}

        {/* While "Garder Noah ?" is asked, only its two answers go on. */}
        <Row style={[{ paddingTop: space.lg, gap: space.sm }, asking && { display: 'none' }]}>
          {at > 0 ? <IconButton icon="chevron-back" label={tsu.back} onPress={() => setAt(at - 1)} /> : null}
          <Button
            style={{ flex: 1 }}
            icon={step === 'done' ? 'checkmark' : undefined}
            variant={step === 'account' && !signedIn ? 'soft' : undefined}
            disabled={step === 'account' && signedIn && syncing}
            label={step === 'hello' ? ttr.go : step === 'done' ? tsu.finish : step === 'account' && !signedIn ? ttr.noAccount : step === 'account' && syncing ? tsync.syncing : step === 'topics' && !touched && existing ? tsu.keep : tsu.next}
            onPress={next}
          />
        </Row>
      </View>
    </View>
  );
}

/** The words of a step rise into place. */
function FadeUp({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) v.setValue(1);
    else Animated.timing(v, { toValue: 1, duration: 320, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [reduced]);
  return <Animated.View style={{ gap: space.lg, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>{children}</Animated.View>;
}
