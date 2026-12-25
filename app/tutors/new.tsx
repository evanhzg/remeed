import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import NotFound from '@/app/+not-found';
import { ConditionPicker } from '@/components/ConditionPicker';
import { Prop3D } from '@/components/Prop3D';
import { DateField } from '@/components/DateField';
import { Checkbox, CodeShown, nameOf, Problem, StorageTerms, Tile, Title, TutorsStatus, useAsk } from '@/components/Tutors';
import { Body, Button, Card, Field, goBack, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import type { ConditionId } from '@/lib/care';
import { NAME_MAX, validName } from '@/lib/circle';
import { myName, saveName } from '@/lib/circleApi';
import { ageOf, createMeedling, type Made, phoneCode, startLink, useTutors } from '@/lib/tutorApi';
import { type Band, type NewStep, stepsFor } from '@/lib/tutors';
import { agreed, ttu } from '@/lib/tutorText';

const leave = () => goBack('/tutors' as Href);

/** "Ajouter un enfant": one question per screen. Nothing is made before the last one; nothing is kept if one leaves. */
export default function NewMeedling() {
  const { me, state, failed, reload } = useTutors();
  if ((state && !state.open) || me === null || (state?.open && state.me)) return <NotFound />;
  if (me && state) return <Steps me={me.id} />;
  return (
    <Screen>
      <PageHeader back title={ttu.addTitle} onClose={leave} />
      <TutorsStatus state={state} failed={failed} reload={reload} />
    </Screen>
  );
}

function Steps({ me }: { me: string }) {
  const c = usePalette();
  const [step, setStep] = useState<NewStep>('which');
  const [linked, setLinked] = useState<boolean | null>(null);
  // null: not known yet. '': none, the child has to know who this is.
  const [mine, setMine] = useState<string | null>(null);
  const [myTyped, setMyTyped] = useState('');
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [age, setAge] = useState<{ band: Band; age: number } | null>(null);
  const [follow, setFollow] = useState<ConditionId[]>([]);
  const [declared, setDeclared] = useState(false);
  const [stored, setStored] = useState(false);
  const [made, setMade] = useState<(Made & { minor?: string }) | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { busy, problem, setProblem, run } = useAsk();
  useEffect(() => void myName(me).then(setMine, () => setProblem('server')), [me]);

  const steps = stepsFor({ linked, band: age?.band ?? null });
  const at = steps.indexOf(step);
  const go = (next: NewStep) => {
    setProblem('');
    setStep(next);
  };
  const child = linked ? ttu.thisChild : name.trim();
  // Made: going back would make a second account.
  const previous = () => (at <= 0 || made ? leave() : go(steps[at - 1]));

  const make = async () => {
    const got = await run(() => (linked ? startLink(birth, age!.band) : createMeedling({ name, birth, follow, band: age!.band })));
    if (!got) return;
    setMade(got);
    setStep('code');
  };
  /** After the declaration, and the consent when there is one. */
  const next = () => (steps[at + 1] === 'code' ? void make() : go(steps[at + 1]));

  if (done !== null) {
    const phone = !linked;
    return (
      <Screen>
        <PageHeader title={ttu.addTitle} onClose={leave} />
        <Card testID="tutor-done" style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
          <Prop3D scene="party" size={120} />
          <Title>{phone ? ttu.phoneDone(name.trim()) : ttu.linkDone(nameOf(done))}</Title>
          {phone ? <Body style={{ textAlign: 'center' }}>{ttu.phoneDoneNext}</Body> : null}
        </Card>
        <Button icon="checkmark" label={ttu.finish} onPress={leave} />
      </Screen>
    );
  }

  return (
    <Screen>
      <PageHeader back title={ttu.addTitle} onClose={previous} />
      {step === 'which' ? null : (
        <View style={{ gap: space.sm }}>
          <Muted role="status" testID="step">
            {ttu.step(at, steps.length - 1)}
          </Muted>
          <Row aria-hidden style={{ gap: space.xs }}>
            {steps.slice(1).map((s, i) => (
              <View key={s} style={{ flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: i < at ? c.accent : c.bgMuted }} />
            ))}
          </Row>
        </View>
      )}

      {step === 'which' ? (
        <>
          <View style={{ alignItems: 'center' }}>
            <Prop3D scene="circle" size={120} count={2} />
          </View>
          <Title>{ttu.whichTitle}</Title>
          {[false, true].map((yes) => (
            <Tile
              key={String(yes)}
              testID={yes ? 'which-linked' : 'which-new'}
              icon={yes ? 'phone-portrait-outline' : 'sparkles-outline'}
              title={yes ? ttu.whichLinked : ttu.whichNew}
              hint={yes ? ttu.whichLinkedHint : ttu.whichNewHint}
              onPress={() => {
                setLinked(yes);
                go(yes ? 'birth' : 'name');
              }}
            />
          ))}
        </>
      ) : null}

      {step === 'name' ? (
        <>
          <Title>{ttu.nameTitle}</Title>
          <Card>
            <Field label={ttu.firstName} value={name} onChangeText={setName} maxLength={NAME_MAX} autoComplete="off" autoFocus onSubmitEditing={() => validName(name) && go('birth')} />
          </Card>
          <Button icon="arrow-forward" label={ttu.next} disabled={!validName(name)} onPress={() => go('birth')} />
        </>
      ) : null}

      {step === 'birth' ? (
        <>
          <Title>{linked ? ttu.birthTitleLinked : ttu.birthTitle(name.trim())}</Title>
          <Card style={{ gap: space.md }}>
            {/* The name the child will see is asked first when there is none: they must know who this is. */}
            {mine === '' ? <Field label={ttu.yourName} value={myTyped} onChangeText={setMyTyped} maxLength={NAME_MAX} autoComplete="given-name" /> : null}
            {mine === '' ? <Muted>{ttu.yourNameHint}</Muted> : null}
            <DateField
              label={ttu.birth}
              value={birth}
              onChange={(d) => {
                setBirth(d);
                setAge(null);
              }}
            />
            <Muted>{ttu.birthWhy}</Muted>
          </Card>
          <Button
            icon="arrow-forward"
            label={ttu.next}
            disabled={busy || !/^\d{4}-\d{2}-\d{2}$/.test(birth) || mine === null}
            onPress={async () => {
              if (mine === '') {
                if (!validName(myTyped)) return setProblem('yourName');
                const ok = await saveName(me, myTyped).then(() => true, () => false);
                if (!ok) return setProblem('server');
                setMine(myTyped.trim());
              }
              const got = await run(() => ageOf(birth));
              if (!got) return;
              setAge(got);
              go(stepsFor({ linked, band: got.band })[at + 1]);
            }}
          />
        </>
      ) : null}

      {step === 'follow' ? (
        <>
          <Title>{ttu.followTitle(child)}</Title>
          <ConditionPicker value={follow} onChange={setFollow} />
          <Muted>{ttu.followHint}</Muted>
          <Button icon="arrow-forward" label={ttu.next} onPress={() => go('declare')} />
        </>
      ) : null}

      {step === 'declare' ? (
        <>
          <Title>{ttu.declareTitle}</Title>
          <Card style={{ gap: space.md }}>
            <Checkbox on={declared} label={agreed.declareBox(child)} onChange={setDeclared} />
            {agreed.declareNote.map((l) => (
              <Muted key={l}>{l}</Muted>
            ))}
          </Card>
          {age?.band === 'teen' ? <Body>{ttu.teenStorage(child)}</Body> : null}
          <Button icon="arrow-forward" label={steps[at + 1] !== 'code' ? ttu.next : linked ? ttu.makeCode : ttu.make} disabled={!declared || busy} onPress={next} />
          {declared ? null : <Muted>{ttu.declareNeed}</Muted>}
        </>
      ) : null}

      {step === 'storage' ? (
        <>
          <Title>{ttu.storageTitle(child)}</Title>
          <Body>{ttu.storageWhy(child)}</Body>
          <StorageTerms child={child} />
          <Card style={{ gap: space.md }}>
            <Checkbox on={stored} label={agreed.storageBox(child)} onChange={setStored} disabled={busy} />
          </Card>
          <Button icon="arrow-forward" label={linked ? ttu.makeCode : ttu.make} disabled={!stored || busy} onPress={() => void make()} />
          {stored ? null : <Muted>{ttu.declareNeed}</Muted>}
          <Muted>{ttu.storageNo}</Muted>
        </>
      ) : null}

      {step === 'code' && made ? (
        <>
          <Title>{linked ? ttu.linkTitle : ttu.phoneTitle(child)}</Title>
          <CodeShown
            made={made}
            how={linked ? ttu.linkHow : ttu.phoneHow}
            renew={() => (linked ? startLink(birth, age!.band) : phoneCode(made.minor!, false))}
            onDone={(r) => setDone(r.name ?? '')}
          />
        </>
      ) : null}
      <Problem code={problem} />
    </Screen>
  );
}
