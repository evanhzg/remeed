import { type ComponentRef, useEffect, useRef, useState } from 'react';
import type { TextInput } from 'react-native';
import { OtherAccount, PasswordChange, SignOut } from '@/components/AccountSafety';
import { QuickSignIn, SignInOptions } from '@/components/QuickSignIn';
import { CodeEntry } from '@/components/Tutors';
import { Body, Button, Card, Eyebrow, Field, fieldText, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useAccount, useSignedIn } from '@/lib/account';
import { recallConsent, useAnswer } from '@/lib/consentStore';
import { storedUser } from '@/lib/session';
import { dateLocale, tauth, tsafe, tsync } from '@/lib/i18n';
import { deleteAccount, signIn, signUp, syncNow, useSync } from '@/lib/sync';
import { deletionRefusal, useTutors } from '@/lib/tutorApi';
import { isMadeAccount } from '@/lib/tutors';
import { ttu } from '@/lib/tutorText';

/** Refused because of a minor (docs/TUTORS.md). */
class NotDeleted extends Error {}
async function removeMe() {
  try {
    await deleteAccount();
  } catch (e) {
    const why = await deletionRefusal(e);
    throw why ? new NotDeleted(why === 'minor' ? ttu.minorDelete : ttu.lastTutor) : e;
  }
}

/** Sign-ups closed (by invitation), e-mail sign-ups closed (lib/auth.ts, the sign-up hook), the server out of reach, or `bad`. */
function explain(e: unknown, bad: string) {
  if (e instanceof NotDeleted) return e.message;
  const code = (e as { code?: string }).code;
  if (code === 'signup_disabled') return tsafe.byInvite;
  if (/email_signup_closed/.test(String((e as Error)?.message))) return tauth.closed;
  return code === 'unreachable' ? tsync.unreachable : bad;
}

const when = (iso: string) => new Date(iso).toLocaleString(dateLocale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Who Réglages shows as signed in. `away`: the sync hasn't got to them (no network and an expired token,
 * or not read yet), so the address is the stored session's. That is not signed out. `kept`: away, and the
 * remembered answer is not a "yes" to online storage, so nothing is waiting to sync.
 */
export function useShownAccount() {
  const sync = useSync();
  const signedIn = useSignedIn();
  const stored = useAccount((s) => s.email);
  const reached = sync.status !== 'off' && !!sync.email;
  const email = reached ? sync.email : signedIn ? stored : undefined;
  const away = !reached && !!email;
  const answer = useAnswer();
  useEffect(() => {
    // The sync, which recalls it, stops before that when it can't renew the session.
    if (away) void storedUser().then((u) => u && recallConsent(u.id));
  }, [away]);
  return { ...sync, email, away, kept: away && (answer === 'no' || answer === 'ask') };
}

/** Réglages: sign in or out, and the sync state. */
export function SyncCard() {
  const c = usePalette();
  const { status, email, lastSync, away, kept } = useShownAccount();
  const { state: tutors } = useTutors();
  const minor = !!tutors?.open && !!tutors.me && tutors.me.band !== 'adult';
  const made = isMadeAccount(email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const act = (fn: () => Promise<void>, bad = tsync.error) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(explain(e, bad));
    } finally {
      setBusy(false);
    }
  };
  if (status === 'other') return <OtherAccount email={email} />;
  if (away && email) {
    // Only what works without the server.
    return (
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tsync.title}</Eyebrow>
        <Body>{made ? ttu.signedAs : tsync.signedInAs(email)}</Body>
        {kept ? null : <Muted>{status === 'error' ? tsync.away : tsync.syncing}</Muted>}
        <SignOut away />
      </Card>
    );
  }
  if (email) {
    return (
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tsync.title}</Eyebrow>
        <Body>{made ? ttu.signedAs : tsync.signedInAs(email)}</Body>
        {/* Kept on the device: the card below says so (components/Consent.tsx). */}
        {status === 'consent' ? null : (
          <>
            <Muted style={status === 'error' ? { color: c.danger } : undefined}>
              {status === 'syncing' ? tsync.syncing : status === 'error' ? tsync.failed : lastSync ? tsync.lastSync(when(lastSync)) : tsync.never}
            </Muted>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button icon="sync-outline" label={tsync.syncNow} onPress={() => void syncNow()} disabled={status === 'syncing'} />
            </Row>
          </>
        )}
        <SignOut />
        {made ? <Muted style={{ fontSize: 13 }}>{ttu.noPassword}</Muted> : null}
        {status === 'consent' ? null : <Muted style={{ fontSize: 13 }}>{tsync.privacy}</Muted>}
        {made ? null : (
          <>
            <QuickSignIn />
            <PasswordChange />
          </>
        )}
        {minor ? (
          <Muted testID="minor-delete" style={{ fontSize: 13 }}>{ttu.minorDelete}</Muted>
        ) : (
          <Row>
            <Button
              variant="ghost"
              icon="trash-outline"
              label={tsync.deleteAccount}
              disabled={busy}
              onPress={() => {
                if (!window.confirm(tsync.deleteConfirm)) return;
                void act(removeMe, tsync.deleteFailed)();
              }}
            />
          </Row>
        )}
        {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      </Card>
    );
  }

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{tsync.title}</Eyebrow>
      <Muted>{tsync.intro}</Muted>
      <SignInForm />
      <CodeEntry />
    </Card>
  );
}

/**
 * Google & co, a passkey, or e-mail and password, to sign in or create the account: in Réglages and
 * in the welcome tour. `back`: where a provider's page comes back to.
 */
export function SignInForm({ back }: { back?: string } = {}) {
  const c = usePalette();
  const [mail, setMail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const act = (fn: () => Promise<void>, bad = tsync.error) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setPassword('');
    } catch (e) {
      setError(explain(e, bad));
    } finally {
      setBusy(false);
    }
  };
  const mailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  /**
   * Reads the fields themselves: AutoFill may have filled them without the app seeing it.
   * So the buttons are never greyed out for what they seem to hold; a tap says what's missing.
   */
  const withFields = (fn: (mail: string, password: string) => Promise<void>, bad?: string) => () => {
    const m = fieldText(mailRef, mail).trim();
    const p = fieldText(passwordRef, password);
    setMail(m);
    setPassword(p);
    if (!m.includes('@') || p.length < 10) return setError(tsync.needBoth);
    void act(() => fn(m, p), bad)();
  };

  return (
    <>
      <SignInOptions back={back} />
      <Field ref={mailRef} label={tsync.email} value={mail} onChangeText={setMail} inputMode="email" autoCapitalize="none" autoComplete="email" textContentType="username" />
      <Field
        ref={passwordRef}
        label={tsync.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={busy ? undefined : withFields(signIn, tsync.badLogin)}
      />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button icon="log-in-outline" label={tsync.signIn} onPress={withFields(signIn, tsync.badLogin)} disabled={busy} />
        <Button variant="soft" icon="person-add-outline" label={tsync.create} onPress={withFields(signUp)} disabled={busy} />
      </Row>
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
    </>
  );
}
