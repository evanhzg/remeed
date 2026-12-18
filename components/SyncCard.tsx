import { useState } from 'react';
import { OtherAccount, PasswordChange, SignOut } from '@/components/AccountSafety';
import { Body, Button, Card, Eyebrow, Field, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { dateLocale, tsafe, tsync } from '@/lib/i18n';
import { deleteAccount, signIn, signUp, syncNow, useSync } from '@/lib/sync';

const when = (iso: string) => new Date(iso).toLocaleString(dateLocale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Réglages: sign in or out, and the sync state. */
export function SyncCard() {
  const c = usePalette();
  const { status, email, lastSync } = useSync();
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
      const code = (e as { code?: string }).code;
      setError(code === 'signup_disabled' ? tsafe.byInvite : code === 'unreachable' ? tsync.unreachable : bad);
    } finally {
      setBusy(false);
    }
  };
  const ready = mail.includes('@') && password.length >= 10 && !busy;

  if (status === 'other') return <OtherAccount email={email} />;
  if (status !== 'off' && email) {
    return (
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tsync.title}</Eyebrow>
        <Body>{tsync.signedInAs(email)}</Body>
        <Muted style={status === 'error' ? { color: c.danger } : undefined}>
          {status === 'syncing' ? tsync.syncing : status === 'error' ? tsync.failed : lastSync ? tsync.lastSync(when(lastSync)) : tsync.never}
        </Muted>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button icon="sync-outline" label={tsync.syncNow} onPress={() => void syncNow()} disabled={status === 'syncing'} />
        </Row>
        <SignOut />
        <Muted style={{ fontSize: 13 }}>{tsync.privacy}</Muted>
        <PasswordChange />
        <Row>
          <Button
            variant="ghost"
            icon="trash-outline"
            label={tsync.deleteAccount}
            disabled={busy}
            onPress={() => {
              if (!window.confirm(tsync.deleteConfirm)) return;
              void act(deleteAccount, tsync.deleteFailed)();
            }}
          />
        </Row>
        {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      </Card>
    );
  }

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{tsync.title}</Eyebrow>
      <Muted>{tsync.intro}</Muted>
      <Field label={tsync.email} value={mail} onChangeText={setMail} inputMode="email" autoCapitalize="none" autoComplete="email" textContentType="username" />
      <Field
        label={tsync.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={ready ? act(() => signIn(mail, password), tsync.badLogin) : undefined}
      />
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button icon="log-in-outline" label={tsync.signIn} onPress={act(() => signIn(mail, password), tsync.badLogin)} disabled={!ready} />
        <Button variant="soft" icon="person-add-outline" label={tsync.create} onPress={act(() => signUp(mail, password))} disabled={!ready} />
      </Row>
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}
