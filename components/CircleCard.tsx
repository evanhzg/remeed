import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Chip } from '@/components/diabetes';
import { ConsentFirst } from '@/components/Consent';
import { SignInFirst } from '@/components/SignInFirst';
import { Button, Card, Eyebrow, Field, Muted, Row, SaveBar, useDirty, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { type Role, type Scope, SCOPES, validName } from '@/lib/circle';
import { myName, saveName, useMe } from '@/lib/circleApi';
import { tco } from '@/lib/consentText';
import { tcircle } from '@/lib/i18n';
import { tpe } from '@/lib/peopleText';
import { useOnline } from '@/lib/sync';

/** Toggles for a set of scopes; only `allowed` ones are shown. */
export function ScopeChips({ value, onChange, allowed = [...SCOPES], short }: { value: Scope[]; onChange: (v: Scope[]) => void; allowed?: Scope[]; short?: boolean }) {
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
      {SCOPES.filter((s) => allowed.includes(s)).map((s) => (
        <Chip
          key={s}
          label={(short ? tcircle.scopeShort : tcircle.scopes)[s]}
          on={value.includes(s)}
          onPress={() => onChange(value.includes(s) ? value.filter((x) => x !== s) : SCOPES.filter((x) => x === s || value.includes(x)))}
        />
      ))}
    </Row>
  );
}

export function RoleChips({ value, onChange }: { value: Role; onChange: (r: Role) => void }) {
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
      <Chip label={tcircle.viewer} on={value === 'viewer'} onPress={() => onChange('viewer')} />
      <Chip label={tcircle.editor} on={value === 'editor'} onPress={() => onChange('editor')} />
    </Row>
  );
}

/** Réglages → Partage: my name, and the short way to the circle (app/circle), where the people are. */
export function CircleCard() {
  const me = useMe();
  if (!me) {
    return (
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tcircle.title}</Eyebrow>
        <Muted>{tcircle.intro}</Muted>
        {me === null && <SignInFirst text={tcircle.signInFirst} />}
      </Card>
    );
  }
  return <Signed me={me.id} />;
}

function Signed({ me }: { me: string }) {
  const c = usePalette();
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = useDirty(savedName, name);
  const local = useOnline() === 'local';

  useEffect(() => {
    myName(me).then(
      (n) => {
        setName(n);
        setSavedName(n);
      },
      () => setNote(tcircle.loadFailed),
    );
  }, [me]);

  const save = async () => {
    setBusy(true);
    setNote('');
    try {
      await saveName(me, name);
      setSavedName(name.trim());
      setName(name.trim());
    } catch {
      setNote(tcircle.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space.md }} testID="circle-card">
      <Eyebrow>{tcircle.title}</Eyebrow>
      <Muted>{tcircle.intro}</Muted>
      <Button icon="people-outline" label={tpe.openCircle} onPress={() => router.push('/circle' as Href)} />
      {local ? <ConsentFirst text={tco.needShare} /> : <Button variant="soft" icon="person-add-outline" label={tpe.add} onPress={() => router.push('/circle/invite' as Href)} />}

      <Field label={tcircle.yourName} value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
      <Muted style={{ fontSize: 13 }}>{tcircle.nameHint}</Muted>
      <SaveBar inline onSave={() => void save()} disabled={busy || !validName(name) || !dirty} />
      {note ? <Muted style={{ color: c.danger }}>{note}</Muted> : null}
    </Card>
  );
}
