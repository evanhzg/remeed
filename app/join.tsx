import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { type TextInput, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { ScopeChips } from '@/components/CircleCard';
import { Body, Button, Card, Field, fieldText, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { canSignUp, isInviteCode, type Scope, allowedNotify } from '@/lib/circle';
import { tde } from '@/lib/designText';
import { acceptInvite, CircleError, type InviteInfo, type Joined, peekInvite, signUpWithInvite, updateShare, useMe } from '@/lib/circleApi';
import { tcircle, tsync } from '@/lib/i18n';
import { signIn } from '@/lib/sync';

const home = () => router.replace('/');

/** Opening an invitation link: sign in or create the account, then join the owner's circle. */
export default function Join() {
  const c = usePalette();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const valid = isInviteCode(code);
  const me = useMe();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [problem, setProblem] = useState('');
  const [joined, setJoined] = useState<Joined | null>(null);

  useEffect(() => {
    if (!valid) return;
    peekInvite(code).then(setInfo, (e: unknown) => setProblem(explain(e, '')));
  }, [code, valid]);

  return (
    <Screen>
      <PageHeader back title={tcircle.joinTitle} onClose={home} />

      {!valid ? (
        <Body testID="join-problem">{tcircle.noCode}</Body>
      ) : joined ? (
        <Done joined={joined} me={me?.id} />
      ) : (
        <>
          <Card style={{ gap: space.sm }}>
            <Body>{info?.owner_name ? tcircle.invitedBy(info.owner_name) : tcircle.invited}</Body>
            {info && (
              <>
                <Muted>{tcircle.willSee}</Muted>
                <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
                  {info.scopes.map((s) => (
                    <Body key={s} style={{ fontSize: 15 }}>
                      • {tcircle.scopes[s]}
                    </Body>
                  ))}
                </Row>
                <Muted>{info.role === 'editor' ? tcircle.canAdd : tcircle.viewOnly}</Muted>
              </>
            )}
            <Muted style={{ fontSize: 13 }}>{tcircle.privacy}</Muted>
          </Card>
          {problem ? (
            <Body testID="join-problem" style={{ color: c.danger }}>
              {problem}
            </Body>
          ) : null}
          {me ? <JoinSignedIn code={code} email={me.email} onJoined={setJoined} /> : me === null ? <JoinSignedOut code={code} onJoined={setJoined} /> : null}
        </>
      )}
    </Screen>
  );
}

function explain(e: unknown, fallback: string) {
  if (e instanceof CircleError) {
    if (e.message === 'invalid') return tcircle.invalid;
    if (e.message === 'full') return tde.circleFullJoin;
    if (e.message === 'rate') return tcircle.rate;
    if (e.message === 'signup') return tcircle.signupFailed;
  }
  if ((e as { code?: string } | null)?.code === 'unreachable') return tsync.unreachable;
  return fallback;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (fn: () => Promise<void>, fallback = tcircle.error) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(explain(e, fallback));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function JoinSignedIn({ code, email, onJoined }: { code: string; email?: string; onJoined: (j: Joined) => void }) {
  const c = usePalette();
  const { busy, error, run } = useAction();
  return (
    <Card style={{ gap: space.md }}>
      {email ? <Muted>{tcircle.joinAs(email)}</Muted> : null}
      <Button icon="people-outline" label={tcircle.join} disabled={busy} onPress={run(async () => onJoined(await acceptInvite(code)))} />
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}

function JoinSignedOut({ code, onJoined }: { code: string; onJoined: (j: Joined) => void }) {
  const c = usePalette();
  const [mode, setMode] = useState<'new' | 'have'>('new');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, setError, run } = useAction();
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Read from the fields themselves: AutoFill may have filled them without the app seeing it.
  // So the button is never greyed out for what they seem to hold; a tap says what's missing.
  const go = () => {
    const f = { name: fieldText(nameRef, name), email: fieldText(emailRef, email).trim(), password: fieldText(passwordRef, password) };
    setName(f.name);
    setEmail(f.email);
    setPassword(f.password);
    if (mode === 'new') {
      if (!canSignUp(f)) return setError(tcircle.needAll);
      void run(async () => onJoined(await signUpWithInvite(code, f)))();
    } else {
      if (!f.email.includes('@') || !f.password) return setError(tsync.needBoth);
      void run(async () => {
        await signIn(f.email, f.password);
        onJoined(await acceptInvite(code));
      }, tsync.badLogin)();
    }
  };

  return (
    <Card style={{ gap: space.md }}>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Chip label={tcircle.newAccount} on={mode === 'new'} onPress={() => setMode('new')} />
        <Chip label={tcircle.haveAccount} on={mode === 'have'} onPress={() => setMode('have')} />
      </Row>
      {mode === 'new' && <Field ref={nameRef} label={tcircle.name} value={name} onChangeText={setName} maxLength={60} autoComplete="name" />}
      <Field ref={emailRef} label={tsync.email} value={email} onChangeText={setEmail} inputMode="email" autoCapitalize="none" autoComplete="email" textContentType="username" />
      <Field
        ref={passwordRef}
        label={tsync.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={mode === 'new' ? 'new-password' : 'current-password'}
        textContentType={mode === 'new' ? 'newPassword' : 'password'}
        onSubmitEditing={busy ? undefined : go}
      />
      {mode === 'new' && <Muted style={{ fontSize: 13 }}>{tcircle.passwordHint}</Muted>}
      <Button
        icon={mode === 'new' ? 'person-add-outline' : 'log-in-outline'}
        label={mode === 'new' ? tcircle.createAndJoin : tcircle.signInAndJoin}
        disabled={busy}
        onPress={go}
      />
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}

/** Joined: choose notifications among what is shared, then open the owner's space. */
function Done({ joined, me }: { joined: Joined; me?: string }) {
  const c = usePalette();
  const [notify, setNotify] = useState<Scope[]>([]);
  const [error, setError] = useState('');
  const owner = joined.owner_name || tcircle.someone;
  return (
    <Card style={{ gap: space.md }}>
      <Body testID="join-done">{tcircle.joined(owner)}</Body>
      {allowedNotify(joined).length > 0 && (
        <>
          <Muted>{tcircle.chooseNotify}</Muted>
          <ScopeChips
            allowed={allowedNotify(joined)}
            value={notify}
            onChange={(next) => {
              setNotify(next);
              if (me) updateShare(joined.owner_id, me, { notify: next }).catch(() => setError(tcircle.error));
            }}
          />
          <Muted style={{ fontSize: 13 }}>{tcircle.notifyHint}</Muted>
        </>
      )}
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      <View>
        <Button icon="arrow-forward" label={tcircle.open} onPress={() => router.replace(`/circle/${joined.owner_id}` as Href)} />
      </View>
    </Card>
  );
}
