import { type Href, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import NotFound from '@/app/+not-found';
import { CodeCamera } from '@/components/CodeCamera';
import { Prop3D } from '@/components/Prop3D';
import { SignInForm } from '@/components/SyncCard';
import { Checkbox, HelpLines, nameOf, Points, Problem, Title, useAsk, usePoll } from '@/components/Tutors';
import { Body, Button, Card, Field, Mono, Muted, PageHeader, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { CONDITION_IDS, type ConditionId } from '@/lib/care';
import { useCare } from '@/lib/careStore';
import { NAME_MAX, validName } from '@/lib/circle';
import { type Me, myName, saveName, useMe } from '@/lib/circleApi';
import { ONBOARDING_VERSION, useNavPrefs } from '@/lib/navPrefsStore';
import { acceptCode, cancelCode, codeState, openMeedling, type Peek, peekCode, refreshTutors, refused } from '@/lib/tutorApi';
import { codeFrom, showDigits } from '@/lib/tutors';
import { agreed, rulesFor, ttu } from '@/lib/tutorText';

const home = () => router.replace('/' as Href);

/**
 * The other phone, with a code from a Meed Tutor's screen: a child's new phone (it becomes theirs), a child who
 * already has remeed, or another tutor. The code comes after the # of the link, which no server ever receives; it is
 * taken out of the address at once, and is never kept. Nothing happens without a tap here.
 */
export default function Meedling() {
  const [code, setCode] = useState('');
  const [info, setInfo] = useState<Peek | null>(null);
  const { busy, problem, setProblem, run } = useAsk();

  const look = async (c: string) => {
    if (busy) return;
    setInfo(null);
    setCode(c);
    const got = await run(() => peekCode(c));
    if (got) setInfo(got);
  };
  const looked = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const read = () => {
      const c = codeFrom(window.location.hash);
      if (window.location.hash) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
        // The router keeps it as a parameter too, and would write it back.
        router.setParams({ '#': undefined });
      }
      if (c) void look(c);
    };
    if (!looked.current) read();
    looked.current = true;
    // Scanned again while the page is open.
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
    // Once: `look` only reads what it is given.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (problem === 'closed') return <NotFound />;
  return (
    <Screen>
      <PageHeader back title={ttu.codeTitle} onClose={home} />
      {!info ? (
        <Ask busy={busy} onCode={(c) => void look(c)} onOther={() => setProblem('')} />
      ) : info.kind === 'phone' ? (
        <Phone code={code} info={info} />
      ) : (
        <SignedIn code={code} info={info} />
      )}
      {!info ? <Problem code={problem} /> : null}
    </Screen>
  );
}

function Ask({ busy, onCode, onOther }: { busy: boolean; onCode: (code: string) => void; onOther: () => void }) {
  const [typed, setTyped] = useState('');
  const [bad, setBad] = useState(false);
  const last = useRef('');
  const go = () => {
    const c = codeFrom(typed);
    setBad(!c);
    if (c) onCode(c);
  };
  return (
    <Card testID="code-ask" style={{ gap: space.md }}>
      <Body>{ttu.codeAsk}</Body>
      <CodeCamera
        square
        types={['qr']}
        aim={ttu.codeAim}
        onData={(data) => {
          const c = codeFrom(data);
          // The camera reads the same square many times a second.
          if (!c || c === last.current) return;
          last.current = c;
          onCode(c);
        }}
      />
      <Field
        label={ttu.codeField}
        value={typed}
        onChangeText={(v) => {
          setTyped(v);
          setBad(false);
          onOther();
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={40}
        onSubmitEditing={go}
      />
      {bad ? <Muted role="alert">{ttu.codeBad}</Muted> : null}
      <Button icon="arrow-forward" label={ttu.codeGo} disabled={busy || !typed.trim()} onPress={go} />
    </Card>
  );
}

/** The first start on this phone is this one: the tour asks what a tutor has already answered. */
function skipTour() {
  const prefs = useNavPrefs.getState();
  if (prefs.seen < ONBOARDING_VERSION) prefs.finish();
  if (!prefs.setupDone) prefs.endSetup();
}

/** A child's phone, for an account a tutor made. */
function Phone({ code, info }: { code: string; info: Peek }) {
  const me = useMe();
  const { busy, problem, run } = useAsk();
  const [open, setOpen] = useState(false);
  const name = nameOf(info.minor);
  if (open)
    return (
      <>
        <Card testID="phone-opened" style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
          <Prop3D scene="party" size={120} />
          <Title>{ttu.hello(name)}</Title>
        </Card>
        <WhatTheySee band={info.band === 'teen' ? 'teen' : 'child'} />
        <Button icon="arrow-forward" label={ttu.start} onPress={home} />
        <Button variant="soft" icon="shield-checkmark-outline" label={ttu.seeMine} onPress={() => router.replace('/tutors' as Href)} />
        <HelpLines />
      </>
    );
  if (me === undefined) return null;
  return (
    <>
      <Card testID="phone-ask" style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
        <Prop3D scene="circle" size={120} count={2} />
        <Title>{ttu.hello(name)}</Title>
        <Body style={{ textAlign: 'center' }}>{me ? ttu.phoneOther : ttu.phoneAsk(nameOf(info.tutor))}</Body>
      </Card>
      {me ? (
        <Button variant="soft" icon="settings-outline" label={ttu.settings} onPress={() => router.push('/settings/account' as Href)} />
      ) : (
        <>
          <WhatTheySee band={info.band === 'teen' ? 'teen' : 'child'} />
          <Muted>{ttu.phoneHere}</Muted>
          <Button
            icon="phone-portrait-outline"
            label={busy ? ttu.phoneOpening : ttu.phoneGo}
            disabled={busy}
            onPress={async () => {
              const got = await run(() => openMeedling(code));
              if (!got) return;
              skipTour();
              const follow = got.follow.filter((f): f is ConditionId => (CONDITION_IDS as string[]).includes(f));
              if (follow.length) useCare.getState().setConditions(follow);
              setOpen(true);
            }}
          />
          <Problem code={problem} />
        </>
      )}
    </>
  );
}

/** In simple words, before any yes. */
function WhatTheySee({ band }: { band: 'child' | 'teen' }) {
  return (
    <Card testID="what-tutors-see" style={{ gap: space.lg }}>
      <Points title={ttu.mineSees} icon="eye-outline" lines={agreed.sees} />
      <Points title={ttu.mineDoes} icon="create-outline" lines={agreed.does} />
      <Points title={ttu.mineHidden} icon="eye-off-outline" lines={agreed.hidden} />
      <View style={{ gap: space.sm }}>
        {rulesFor(band).map((l) => (
          <Muted key={l}>{l}</Muted>
        ))}
      </View>
    </Card>
  );
}

/** A child who has remeed, or an adult invited as a tutor: their own account, signed in first. */
function SignedIn({ code, info }: { code: string; info: Peek }) {
  const me = useMe();
  if (me === undefined) return null;
  const child = info.kind === 'child';
  const tutor = nameOf(info.tutor);
  const minor = nameOf(info.minor);
  return (
    <>
      <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
        <Prop3D scene="circle" size={120} count={2} />
        <Title>{child ? ttu.linkAsk(tutor) : (info.handover ? ttu.tutorHand : ttu.tutorAsk)(tutor, minor)}</Title>
        <Body>{child ? ttu.linkWhat : ttu.tutorWhat(minor)}</Body>
      </Card>
      {me ? (
        <Accept key={me.id} me={me} code={code} child={child} band={info.band === 'teen' ? 'teen' : 'child'} minor={minor} />
      ) : (
        <Card style={{ gap: space.md }}>
          <Body>{child ? ttu.linkSignIn : ttu.tutorSignIn}</Body>
          <SignInForm />
        </Card>
      )}
      {child ? <HelpLines /> : null}
    </>
  );
}

function Accept({ me, code, child, band, minor }: { me: Me; code: string; child: boolean; band: 'child' | 'teen'; minor: string }) {
  const [name, setName] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [declared, setDeclared] = useState(false);
  const [said, setSaid] = useState<{ id: string; confirm: string } | 'no' | null>(null);
  const [end, setEnd] = useState<{ done: boolean; name: string | null } | null>(null);
  const { busy, problem, setProblem, run } = useAsk();
  useEffect(() => void myName(me.id).then(setName, () => setProblem('server')), [me.id]);
  const id = said && said !== 'no' ? said.id : '';
  const finished = useRef(false);
  // Leaving before the digits are typed takes the yes back.
  useEffect(() => () => void (!id || finished.current || cancelCode(id)), [id]);
  usePoll(!!id && !end, async () => {
    const s = await codeState(id);
    if (refused(s) || (s.status !== 'done' && s.status !== 'over')) return;
    finished.current = true;
    if (s.status === 'done') {
      skipTour();
      await refreshTutors(me.id);
    }
    setEnd({ done: s.status === 'done', name: s.name });
  });

  if (said === 'no')
    return (
      <Card role="status">
        <Body>{ttu.linkNoDone}</Body>
      </Card>
    );
  if (end)
    return end.done ? (
      <Card testID="accept-done" role="status" style={{ gap: space.md }}>
        <Title>{child ? ttu.linkedMe(nameOf(end.name)) : ttu.linkedTutor(minor)}</Title>
        <Button icon="arrow-forward" label={child ? ttu.seeMine : ttu.finish} onPress={() => router.replace('/tutors' as Href)} />
      </Card>
    ) : (
      <Card role="alert">
        <Body>{ttu.acceptedOver}</Body>
      </Card>
    );
  if (said)
    return (
      <Card testID="digits" style={{ alignItems: 'center', gap: space.md }}>
        <Body style={{ textAlign: 'center' }}>{child ? ttu.showDigits : ttu.showDigitsAdult}</Body>
        <Mono style={{ fontSize: 44, lineHeight: 56, letterSpacing: 4 }}>{showDigits(said.confirm)}</Mono>
        <Muted style={{ textAlign: 'center' }}>{ttu.showDigitsWhy}</Muted>
      </Card>
    );

  const accept = async () => {
    if (name === '') {
      if (!validName(typed)) return setProblem('yourName');
      if (!(await saveName(me.id, typed).then(() => true, () => false))) return setProblem('server');
      setName(typed.trim());
    }
    const got = await run(() => acceptCode(code));
    if (got) setSaid(got);
  };
  return (
    <>
      {child ? <WhatTheySee band={band} /> : null}
      <Card style={{ gap: space.md }}>
        {name === '' ? <Field label={child ? ttu.linkName : ttu.yourName} value={typed} onChangeText={setTyped} maxLength={NAME_MAX} autoComplete="given-name" /> : null}
        {child ? null : (
          <>
            <Checkbox on={declared} label={agreed.declareBox(minor)} onChange={setDeclared} disabled={busy} />
            {agreed.declareNote.map((l) => (
              <Muted key={l}>{l}</Muted>
            ))}
          </>
        )}
        {/* For a child, the same weight for both answers. */}
        <Button variant={child ? 'outline' : 'primary'} label={child ? ttu.linkYes : ttu.tutorYes} disabled={busy || name === null || (!child && !declared)} onPress={() => void accept()} />
        <Button variant={child ? 'outline' : 'ghost'} label={ttu.linkNo} disabled={busy} onPress={() => setSaid('no')} />
        <Problem code={problem} />
      </Card>
    </>
  );
}
