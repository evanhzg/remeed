import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button, Card, Eyebrow, Field, H2, Mono, Muted, Row, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { NAME_MAX, type Scope, validName } from '@/lib/circle';
import { saveName } from '@/lib/circleApi';
import { clock, type ConnectRequest, TAG_MAX, typedTag, validTag } from '@/lib/connect';
import { type Blocked, blockedPeople, setTag, unblock } from '@/lib/connectApi';
import { tcn } from '@/lib/connectText';
import { tcircle } from '@/lib/i18n';
import { type Connect, useLeft } from '@/lib/useConnect';

/** Said by screen readers at each change of step, and never shown: the page says it in its own way. */
export function Announce({ text }: { text: string }) {
  return (
    <Body testID="connect-announce" role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0.01, pointerEvents: 'none' }}>
      {text}
    </Body>
  );
}

export function StepTitle({ children }: { children: string }) {
  return (
    <H2 accessibilityRole="header" testID="connect-step">
      {children}
    </H2>
  );
}

/** Time left; at zero the page asks the server where things stand. */
export function Countdown({ left, at }: { left: number; at: number }) {
  const s = useLeft(left, at);
  // Not a live region: read when one goes to it, not every second.
  return (
    <Mono testID="connect-left" style={{ fontSize: 15 }}>
      {tcn.left(clock(s))}
    </Mono>
  );
}

export function Problem({ text }: { text: string }) {
  const c = usePalette();
  return (
    <Body role="alert" testID="connect-error" style={{ color: c.danger }}>
      {text}
    </Body>
  );
}

export function Scopes({ request, title }: { request: Pick<ConnectRequest, 'scopes' | 'role'>; title: string }) {
  return (
    <View style={{ gap: space.xs }}>
      <Muted>{title}</Muted>
      {request.scopes.map((s: Scope) => (
        <Body key={s}>• {tcircle.scopes[s]}</Body>
      ))}
    </View>
  );
}

/** It stopped, for whatever reason: nobody is told which. */
export function Over({ hint, note, onAgain }: { hint: string; note?: string; onAgain: () => void }) {
  return (
    <Card style={{ gap: space.md }}>
      <StepTitle>{tcn.over}</StepTitle>
      {note ? <Problem text={note} /> : null}
      <Body>{hint}</Body>
      <Button icon="refresh-outline" label={tcn.again} onPress={onAgain} />
    </Card>
  );
}

/** Both sides show their name: without one, it comes first. */
export function NameFirst({ me, onSaved }: { me: string; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = () => {
    setBusy(true);
    setFailed(false);
    saveName(me, name)
      .then(onSaved, () => setFailed(true))
      .finally(() => setBusy(false));
  };
  return (
    <Card style={{ gap: space.md }}>
      <StepTitle>{tcn.nameTitle}</StepTitle>
      <Muted>{tcn.nameHint}</Muted>
      <Row>
        <Field label={tcircle.yourName} value={name} onChangeText={setName} maxLength={NAME_MAX} autoComplete="name" onSubmitEditing={() => validName(name) && !busy && save()} />
      </Row>
      <Button icon="arrow-forward" label={tcn.nameSave} disabled={busy || !validName(name)} onPress={save} />
      {failed ? <Problem text={tcn.errors.server} /> : null}
    </Card>
  );
}

/** My @tag: choosing, changing, giving it up. */
export function TagCard({ connect }: { connect: Connect }) {
  const tag = connect.state?.tag ?? null;
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState('');
  const save = async (next: string | null) => {
    const r = await connect.run(() => setTag(next));
    if (r && !r.error) setEditing(false);
  };
  return (
    <Card testID="connect-tag" style={{ gap: space.md }}>
      <Eyebrow>{tcn.myTag}</Eyebrow>
      {tag && !editing ? <Mono style={{ fontSize: 20 }}>@{tag}</Mono> : null}
      <Muted>{tcn.tagHint}</Muted>
      {editing ? (
        <>
          <Row>
            <Field label={tcn.tagField} value={typed} onChangeText={(v) => setTyped(typedTag(v))} maxLength={TAG_MAX + 1} autoCapitalize="none" autoCorrect={false} autoComplete="off" onSubmitEditing={() => validTag(typed) && void save(typed)} />
          </Row>
          <Muted style={{ fontSize: 13 }}>{tcn.tagRules}</Muted>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Button label={tcn.tagSave} disabled={connect.busy || !validTag(typed)} onPress={() => void save(typed)} />
            <Button variant="ghost" label={tcn.cancel} onPress={() => (setEditing(false), connect.setError(''))} />
            {tag ? <Button variant="ghost" label={tcn.tagRemove} disabled={connect.busy} onPress={() => void save(null)} /> : null}
          </Row>
          {connect.error ? <Problem text={tcn.errors[connect.error]} /> : null}
        </>
      ) : (
        <Button variant="soft" icon="at-outline" label={tag ? tcn.tagEdit : tcn.tagChoose} onPress={() => (setTyped(tag ?? ''), connect.setError(''), setEditing(true))} style={{ alignSelf: 'flex-start' }} />
      )}
    </Card>
  );
}

/** Nothing at all while there is nobody in it. */
export function BlockedCard() {
  const [people, setPeople] = useState<Blocked[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    blockedPeople().then((p) => alive && setPeople(p), () => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!people.length) return null;
  return (
    <Card testID="connect-blocked" style={{ gap: space.md }}>
      <Eyebrow>{tcn.blocked}</Eyebrow>
      {people.map((p) => (
        <Row key={p.id} style={{ justifyContent: 'space-between' }}>
          <Body style={{ flex: 1 }}>{p.name}</Body>
          <Button variant="soft" label={tcn.unblock} accessibilityLabel={tcn.unblockName(p.name)} onPress={() => (setFailed(false), void unblock(p.id).then(setPeople, () => setFailed(true)))} />
        </Row>
      ))}
      {failed ? <Problem text={tcn.errors.server} /> : null}
    </Card>
  );
}

/** Six digits, large, side by side. Read one by one by a screen reader. */
export function BigCode({ code }: { code: string }) {
  const c = usePalette();
  return (
    <View role="img" aria-label={tcn.codeLabel([...code].join(' '))} testID="connect-code" style={{ alignItems: 'center', paddingVertical: space.md }}>
      <Mono aria-hidden style={{ fontFamily: font.monoMedium, fontSize: 48, lineHeight: 58, letterSpacing: 4, color: c.ink }}>
        {code.slice(0, 3)} {code.slice(3)}
      </Mono>
    </View>
  );
}

export const ORIGIN = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://remeed.fr';
