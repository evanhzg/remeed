import { useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, Eyebrow, Field, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { tsafe, tsync } from '@/lib/i18n';
import { recallConsent, useAnswer } from '@/lib/consentStore';
import { storedUser } from '@/lib/session';
import { flushShared, unsentShared } from '@/lib/sharedLists';
import { changePassword, clearPersonalData, PhotosNotErased, signOut, signOutEverywhere, unsentChanges } from '@/lib/sync';

/** The stores still hold the data in memory: read everything again from storage. */
const restart = () => window.location.reload();

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch {
      setNote(tsync.failed);
    } finally {
      setBusy(false);
    }
  };
  return { busy, note, setNote, run };
}

/** Signing out asks what becomes of the data on this device. `away`: the server is out of reach. */
export function SignOut({ away }: { away?: boolean }) {
  const c = usePalette();
  const { busy, note, run } = useBusy();
  const [asking, setAsking] = useState(false);
  const [unsent, setUnsent] = useState(0);
  // Changes to lists others share with me: lost whichever way I sign out.
  const [shared, setShared] = useState(0);
  // Nothing online: this device is the only place where the data is. Out of reach, only a
  // remembered "yes" says otherwise.
  const answer = useAnswer();
  const onlyHere = answer === 'no' || (!!away && answer !== 'yes');

  const ask = run(async () => {
    // The sync, which recalls it, may not have got that far.
    const user = await storedUser();
    if (user) await recallConsent(user.id);
    setUnsent(await unsentChanges());
    if (user) {
      await Promise.race([flushShared(user.id, 'now'), new Promise((r) => setTimeout(r, 3000))]);
      setShared(unsentShared(user.id));
    } else setShared(0);
    setAsking(true);
  });
  const erase = run(async () => {
    await signOut();
    await clearPersonalData().catch((e) => {
      if (!(e instanceof PhotosNotErased)) throw e;
      window.alert(tsafe.notErased);
    });
    restart();
  });
  const everywhere = run(async () => {
    if (window.confirm(tsafe.everywhereConfirm)) await signOutEverywhere();
  });

  if (!asking)
    return (
      <View style={{ gap: space.sm }}>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Button variant="soft" icon="log-out-outline" label={tsync.signOut} disabled={busy} onPress={ask} />
          {away ? null : <Button variant="ghost" icon="phone-portrait-outline" label={tsafe.everywhere} disabled={busy} onPress={everywhere} />}
        </Row>
        {note ? <Muted style={{ color: c.danger }}>{note}</Muted> : null}
      </View>
    );
  return (
    <View testID="sign-out" style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.lineDefault }}>
      <Body>{tsafe.signOutTitle}</Body>
      <Muted style={onlyHere ? { color: c.warn } : undefined}>{onlyHere ? tsafe.signOutLocal : tsafe.signOutBody}</Muted>
      {unsent && !onlyHere ? <Muted style={{ color: c.warn }}>{tsafe.unsent(unsent)}</Muted> : null}
      {shared ? <Muted testID="unsent-shared" style={{ color: c.warn }}>{tsafe.unsentShared(shared)}</Muted> : null}
      <Button variant={unsent || onlyHere || shared ? 'danger' : 'primary'} icon="log-out-outline" label={tsafe.outErase} disabled={busy} onPress={erase} />
      <Button variant={shared ? 'danger' : 'soft'} label={tsafe.outKeep} disabled={busy} onPress={run(signOut)} />
      <Button variant="ghost" label={tsafe.cancel} disabled={busy} onPress={() => setAsking(false)} />
      {note ? <Muted style={{ color: c.danger }}>{note}</Muted> : null}
    </View>
  );
}

/** Signed in on a device that still holds someone else's data: nothing syncs until they choose. */
export function OtherAccount({ email }: { email?: string }) {
  const c = usePalette();
  const { busy, note, run } = useBusy();
  return (
    <Card testID="other-account" style={{ gap: space.md, borderColor: c.warn }}>
      <Eyebrow>{tsync.title}</Eyebrow>
      {email ? <Muted>{tsync.signedInAs(email)}</Muted> : null}
      <Body>{tsafe.otherTitle}</Body>
      <Muted>{tsafe.otherBody}</Muted>
      <Button
        icon="swap-horizontal"
        label={tsafe.otherUse}
        disabled={busy}
        onPress={run(async () => {
          if (!window.confirm(tsafe.otherConfirm)) return;
          await clearPersonalData().catch((e) => {
            if (!(e instanceof PhotosNotErased)) throw e;
            window.alert(tsafe.notErased);
          });
          restart();
        })}
      />
      <Button variant="soft" icon="log-out-outline" label={tsync.signOut} disabled={busy} onPress={run(signOut)} />
      {note ? <Muted style={{ color: c.danger }}>{note}</Muted> : null}
    </Card>
  );
}

export function PasswordChange() {
  const c = usePalette();
  const { busy, note, setNote, run } = useBusy();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const save = run(async () => {
    const r = await changePassword(current, next);
    if (r !== 'ok') return setNote(r === 'wrong' ? tsafe.wrong : tsafe.refused);
    setCurrent('');
    setNext('');
    setOpen(false);
    setNote(tsafe.changed);
  });
  return (
    <View style={{ gap: space.sm }}>
      <Row>
        <Button variant="ghost" icon="key-outline" label={tsafe.password} aria-expanded={open} onPress={() => setOpen(!open)} />
      </Row>
      {open ? (
        <>
          <Field label={tsafe.current} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" textContentType="password" />
          <Field label={tsafe.next} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
          <Button icon="checkmark" label={tsafe.save} disabled={busy || !current || next.length < 10} onPress={save} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : null}
      {note ? <Muted style={{ color: note === tsafe.changed ? c.success : c.danger }}>{note}</Muted> : null}
    </View>
  );
}
