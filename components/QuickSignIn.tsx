import type { UserIdentity } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button, Eyebrow, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import {
  addPasskey,
  cancelled,
  identities,
  linkWith,
  loadAuthOptions,
  type Passkey,
  passkeys,
  passkeysHere,
  type ProviderId,
  removePasskey,
  signInWith,
  signInWithPasskey,
  unlink,
  useAuthOptions,
} from '@/lib/auth';
import { providerOf } from '@/lib/authCore';
import { dateLocale, tauth } from '@/lib/i18n';
import { ask } from '@/lib/device';

const ICONS = { google: 'logo-google', facebook: 'logo-facebook' } as const;
const LABELS: Record<ProviderId, string> = { google: tauth.google, facebook: tauth.facebook };
const day = (iso: string) => new Date(iso).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', year: 'numeric' });

/** Above the e-mail form: the providers and passkeys the server offers. Nothing when it offers none. */
export function SignInOptions({ back }: { back?: string }) {
  const c = usePalette();
  const { providers, passkeys: keysOn } = useAuthOptions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => void loadAuthOptions(), []);
  const keys = keysOn && passkeysHere();
  if (!providers.length && !keys) return null;
  const go = (fn: () => Promise<void>, bad = tauth.failed) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      if (!cancelled(e)) setError(bad);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      {providers.map((p) => (
        <Button key={p} testID={`sign-in-${p}`} variant="outline" icon={ICONS[p]} label={LABELS[p]} disabled={busy} onPress={go(() => signInWith(p, back))} />
      ))}
      {keys ? <Button testID="sign-in-passkey" variant="outline" icon="finger-print-outline" label={tauth.passkey} disabled={busy} onPress={go(() => signInWithPasskey(), tauth.passkeyFailed)} /> : null}
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      <Muted style={{ textAlign: 'center', marginTop: space.xs }}>{tauth.orEmail}</Muted>
    </View>
  );
}

/** Réglages → Compte, signed in: passkeys (Face ID, a security key) and the Google or Facebook accounts that sign in to this one. */
export function QuickSignIn() {
  const c = usePalette();
  const { providers, passkeys: offered } = useAuthOptions();
  // The iPhone and Android app can't use them (docs/NATIVE.md).
  const web = Platform.OS === 'web';
  const keysOn = offered && web;
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [ids, setIds] = useState<UserIdentity[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const here = passkeysHere();

  const refresh = () => {
    if (keysOn) passkeys().then(setKeys, () => setKeys([]));
    identities().then(setIds, () => undefined);
  };
  useEffect(() => void loadAuthOptions(), []);
  useEffect(refresh, [keysOn]);
  if (!keysOn && !providers.length) return null;

  const act = (fn: () => Promise<void>, done?: string) => async () => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      if (done) setNote({ text: done });
      refresh();
    } catch (e) {
      if (!cancelled(e)) setNote({ text: tauth.error, bad: true });
    } finally {
      setBusy(false);
    }
  };
  const linked = new Set(ids.map((i) => providerOf(i)));

  return (
    <View testID="quick-sign-in" style={{ gap: space.sm }}>
      {web ? <Eyebrow>{tauth.quickTitle}</Eyebrow> : null}
      {keysOn ? (
        <>
          <Muted style={{ fontSize: 13 }}>{tauth.quickIntro}</Muted>
          {keys?.length === 0 ? <Muted>{tauth.noPasskeys}</Muted> : null}
          {keys?.map((k) => (
            <Row key={k.id} testID="passkey" style={{ gap: space.sm, alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Body>{k.name || tauth.passkeyLabel}</Body>
                <Muted style={{ fontSize: 13 }}>{[tauth.added(day(k.created)), k.used ? tauth.used(day(k.used)) : ''].filter(Boolean).join(' · ')}</Muted>
              </View>
              <Button compact variant="ghost" icon="trash-outline" label={tauth.remove} disabled={busy} onPress={async () => (await ask(tauth.removeConfirm)) && void act(() => removePasskey(k.id))()} />
            </Row>
          ))}
          {here ? (
            <Row>
              <Button testID="add-passkey" variant="soft" icon="finger-print-outline" label={tauth.addPasskey} disabled={busy} onPress={act(addPasskey, tauth.passkeyAdded)} />
            </Row>
          ) : (
            <Muted>{tauth.notHere}</Muted>
          )}
        </>
      ) : null}
      {providers.length ? (
        <>
          <View style={{ marginTop: space.sm }}>
            <Eyebrow>{tauth.linkedTitle}</Eyebrow>
          </View>
          {ids.map((i) => {
            const p = providerOf(i);
            return (
              <Row key={i.identity_id} testID="identity" style={{ gap: space.sm, alignItems: 'center' }}>
                <Body style={{ flex: 1 }}>{tauth.names[p]}</Body>
                {ids.length > 1 ? (
                  <Button compact variant="ghost" icon="unlink-outline" label={tauth.unlink} disabled={busy} onPress={async () => (await ask(tauth.unlinkConfirm(tauth.names[p]))) && void act(() => unlink(i))()} />
                ) : null}
              </Row>
            );
          })}
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {providers
              .filter((p) => !linked.has(p))
              .map((p) => (
                <Button key={p} testID={`link-${p}`} variant="outline" icon={ICONS[p]} label={tauth.link(tauth.names[p])} disabled={busy} onPress={act(() => linkWith(p))} />
              ))}
          </Row>
        </>
      ) : null}
      {note ? <Muted style={note.bad ? { color: c.danger } : undefined}>{note.text}</Muted> : null}
    </View>
  );
}

