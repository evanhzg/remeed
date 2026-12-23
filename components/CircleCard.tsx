import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { SeenLine } from '@/components/CircleSeen';
import { Chip } from '@/components/diabetes';
import { Body, Button, Card, Eyebrow, Field, Mono, Muted, Row, SaveBar, useDirty, usePalette } from '@/components/ui';
import { CircleJoined } from '@/components/CircleJoined';
import { SignInFirst } from '@/components/SignInFirst';
import { space } from '@/constants/theme';
import { inviteLink, type Role, type Scope, SCOPES, validName } from '@/lib/circle';
import { CircleError, createInvite, myCircle, myName, type Person, removeShare, saveName, shareViews, updateShare, useMe } from '@/lib/circleApi';
import { DesignLink } from '@/components/DesignLink';
import { useDesign, useDesignStore } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';
import { useHasDiabetes } from '@/lib/careStore';
import { t, tcircle } from '@/lib/i18n';
import type { SeenRow } from '@/lib/seenText';

const ORIGIN = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://remeed.fr';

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

/** Réglages → Partage: my name, invite someone, the people in my circle. */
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
  const [role, setRole] = useState<Role>('viewer');
  const [scopes, setScopes] = useState<Scope[]>(['reminders']);
  const diabetes = useHasDiabetes();
  const [link, setLink] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  // null: not known, so nothing is said.
  const [seen, setSeen] = useState<SeenRow[] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = useDirty(savedName, name);
  const design = useDesign();
  const local = useOnline() === 'local';
  const selling = useDesignStore((s) => s.selling);
  // The server decides (circle_room); this only says so before trying.
  const full = selling && !design && people.length > 0;

  const refresh = useCallback(() => {
    void shareViews(me).then(setSeen, () => setSeen(null));
    return myCircle(me).then(setPeople);
  }, [me]);
  useEffect(() => {
    myName(me).then((n) => {
      setName(n);
      setSavedName(n);
    }, () => setNote(tcircle.loadFailed));
    refresh().catch(() => setNote(tcircle.loadFailed));
    // Back from sending the link: they may have accepted meanwhile.
    if (typeof document === 'undefined') return;
    const seen = () => document.visibilityState === 'visible' && void refresh().catch(() => undefined);
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [me, refresh]);

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof CircleError && e.message === 'full' ? tde.circleFull : tcircle.error);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const text = tcircle.shareText(savedName);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) return await navigator.share({ title: 'remeed', text, url: link });
    } catch {
      return; // Closed the share sheet.
    }
    await navigator.clipboard?.writeText(link);
    setNote(tcircle.copied);
  };

  return (
    <Card style={{ gap: space.md }} testID="circle-card">
      <Eyebrow>{tcircle.title}</Eyebrow>
      <Muted>{tcircle.intro}</Muted>

      <Field label={tcircle.yourName} value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
      <Muted style={{ fontSize: 13 }}>{tcircle.nameHint}</Muted>
      <SaveBar
        inline
        onSave={run(async () => {
          await saveName(me, name);
          setSavedName(name.trim());
          setName(name.trim());
        })}
        disabled={busy || !validName(name) || !dirty}
      />

      {local ? (
        <ConsentFirst text={tco.needShare} />
      ) : full ? (
        <DesignLink text={tde.circleFull} />
      ) : (
        <>
          <Eyebrow>{tcircle.invite}</Eyebrow>
          <Body>{tcircle.role}</Body>
          <RoleChips value={role} onChange={setRole} />
          {role === 'editor' && <Muted style={{ fontSize: 13 }}>{tcircle.editorHint}</Muted>}
          <Body>{tcircle.whatShared}</Body>
          <ScopeChips value={scopes} onChange={setScopes} allowed={diabetes ? undefined : SCOPES.filter((s) => s !== 'diabetes')} />
          {!savedName && <Muted style={{ color: c.warn }}>{tcircle.needName}</Muted>}
          <Button
            icon="link-outline"
            label={tcircle.createLink}
            disabled={busy || !savedName || !scopes.length}
            onPress={run(async () => {
              const { code } = await createInvite(role, scopes);
              setLink(inviteLink(ORIGIN, code));
            })}
          />
          {link ? (
            <View style={{ gap: space.sm }}>
              <Mono selectable style={{ fontSize: 13 }} testID="invite-link">
                {link}
              </Mono>
              <Muted style={{ fontSize: 13 }}>{tcircle.linkHint}</Muted>
              <Button variant="soft" icon="share-outline" label={tcircle.share} onPress={() => void share()} />
            </View>
          ) : null}
        </>
      )}

      <Eyebrow>{tcircle.people}</Eyebrow>
      {people.length === 0 && <Muted>{tcircle.noOne}</Muted>}
      {people.map((p) => (
        <View key={p.member_id} style={{ gap: space.sm, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.line }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>{p.name || tcircle.someone}</Body>
            <Button
              compact
              variant="ghost"
              icon="person-remove-outline"
              label={tcircle.revoke}
              disabled={busy}
              onPress={() => {
                if (!window.confirm(tcircle.revokeConfirm(p.name || tcircle.someone))) return;
                void run(async () => {
                  await removeShare(me, p.member_id);
                  await refresh();
                })();
              }}
            />
          </Row>
          <CircleJoined person={p} />
          {seen && <SeenLine rows={seen} member={p.member_id} name={p.name || tcircle.someone} scopes={p.scopes} />}
          <RoleChips value={p.role} onChange={(r) => void run(async () => { await updateShare(me, p.member_id, { role: r }); await refresh(); })()} />
          <ScopeChips short value={p.scopes} onChange={(s) => void run(async () => { await updateShare(me, p.member_id, { scopes: s }); await refresh(); })()} />
        </View>
      ))}

      <Button variant="soft" icon="people-outline" label={tcircle.openCircles} onPress={() => router.push('/circle' as Href)} />
      {note ? <Muted style={{ color: note === tcircle.copied ? c.success : c.danger }}>{note}</Muted> : null}
    </Card>
  );
}
