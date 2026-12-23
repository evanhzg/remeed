// Inviting someone in three short steps: who, what they see, send. What is filled in is
// kept on this device (lib/circleDeviceStore.ts): one can stop, leave and resume.
import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { AccessPicker, CircleStatus, Preview, RelationPicker } from '@/components/CircleBits';
import { ConsentFirst } from '@/components/Consent';
import { DesignLink } from '@/components/DesignLink';
import { QrCode } from '@/components/QrCode';
import { Body, Button, Card, Field, goBack, H2, Mono, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { inviteLink, NAME_MAX, validName } from '@/lib/circle';
import { CircleError, createInvite, saveName, useMe } from '@/lib/circleApi';
import { useCircle } from '@/lib/circleData';
import { type Draft, forAccount, keepSent, newDraft, patchDraft, setDraft, useCircleDevice } from '@/lib/circleDeviceStore';
import { cleanWords, NICKNAME_MAX, suggestedPreset } from '@/lib/circlePresets';
import { nameInvite } from '@/lib/circleRelationsApi';
import { useHasDiabetes } from '@/lib/careStore';
import { tco } from '@/lib/consentText';
import { useDesign, useDesignStore } from '@/lib/designStore';
import { tde } from '@/lib/designText';
import { tcircle, ts } from '@/lib/i18n';
import { tpe } from '@/lib/peopleText';
import { qrMatrix } from '@/lib/qr';
import { shareOrCopy } from '@/lib/shareLink';
import { useOnline } from '@/lib/sync';
import { ttu } from '@/lib/tutorText';

const ORIGIN = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://remeed.fr';
const leave = () => goBack('/circle' as Href);
const signature = (d: Draft) => `${d.role}|${d.scopes.join()}`;

export default function Invite() {
  const me = useMe();
  if (me) return <Steps key={me.id} me={me.id} />;
  return (
    <Screen>
      <PageHeader back title={tpe.inviteTitle} onClose={leave} />
      {me === null && (
        <Card style={{ gap: space.md }}>
          <Muted>{tcircle.signInFirst}</Muted>
          <Button variant="soft" icon="settings-outline" label={ts.title} onPress={() => router.push('/settings/circle' as Href)} />
        </Card>
      )}
    </Screen>
  );
}

function Steps({ me }: { me: string }) {
  const c = usePalette();
  const [ready, setReady] = useState(false);
  useEffect(() => void forAccount(me).then(() => setReady(true)), [me]);
  const { data, status, reload } = useCircle(me);
  const stored = useCircleDevice((s) => (s.account === me ? s.draft : null));
  const draft = stored ?? newDraft();
  const step = draft.step;
  const [myName, setMyName] = useState('');
  const hasDiabetes = useHasDiabetes();
  const design = useDesign();
  const selling = useDesignStore((s) => s.selling);
  const local = useOnline() === 'local';
  // The server decides (circle_room); this only says so before trying.
  const full = selling && !design && (data?.mine.length ?? 0) > 0;

  const known = data?.myName ?? '';
  const name = draft.nickname.trim() || tpe.someone;
  const mine = known || myName.trim();
  const go = (next: Draft['step']) => patchDraft({ step: next });
  const gate = local ? <ConsentFirst text={tco.needShare} /> : full ? <DesignLink text={tde.circleFull} /> : null;

  if (!ready) return <Screen><PageHeader back title={tpe.inviteTitle} onClose={leave} /></Screen>;

  return (
    <Screen>
      <PageHeader back title={tpe.inviteTitle} onClose={() => (step > 1 ? go((step - 1) as Draft['step']) : leave())} />
      {status === 'loading' ? null : <CircleStatus status={status} at={data?.at} onRetry={() => void reload()} />}
      <View style={{ gap: space.sm }}>
        <Muted role="status" testID="step">
          {tpe.step(step)} · {tpe.steps[step - 1]}
        </Muted>
        <Row aria-hidden style={{ gap: space.xs }}>
          {[1, 2, 3].map((n) => (
            <View key={n} style={{ flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: n <= step ? c.accent : c.bgMuted }} />
          ))}
        </Row>
      </View>

      {step === 1 && (
        <>
          <H2 accessibilityRole="header">{tpe.whoTitle}</H2>
          {gate}
          <Card style={{ gap: space.md }}>
            {data && !known ? <Field label={tpe.yourName} value={myName} onChangeText={setMyName} maxLength={NAME_MAX} autoComplete="name" /> : null}
            <Field label={tpe.whoName} value={draft.nickname} onChangeText={(nickname) => patchDraft({ nickname })} maxLength={NICKNAME_MAX} />
            <Muted style={{ fontSize: 13 }}>{tpe.whoNameHint}</Muted>
            {data && data.words === null ? null : (
              <>
                <Body>{tpe.relation}</Body>
                <RelationPicker relation={draft.relation} label={draft.label} onChange={(relation, label) => patchDraft({ relation, label })} />
              </>
            )}
          </Card>
          <Reading name={name}>
            <Body>{tpe.invites(mine || '…')}</Body>
          </Reading>
          {/* CONNECT ENTRY (worker A): "Côte à côte ?" goes here: <ConnectEntry /> from components/ConnectEntry.tsx. */}
          <Button
            label={tpe.next}
            icon="arrow-forward"
            disabled={!draft.nickname.trim()}
            onPress={() => {
              if (data && !known && !validName(myName)) return;
              if (data && !known) void saveName(me, myName).then(reload, () => undefined);
              go(2);
            }}
          />
          {data && !known && !validName(myName) ? <Muted>{tpe.needName}</Muted> : !draft.nickname.trim() ? <Muted>{tpe.needWho}</Muted> : null}
          {stored ? (
            <Button
              variant="ghost"
              icon="refresh"
              label={tpe.restart}
              onPress={() => {
                if (window.confirm(tpe.restartConfirm)) setDraft(null);
              }}
            />
          ) : null}
        </>
      )}

      {step === 2 && (
        <>
          <H2 accessibilityRole="header">{tpe.whatTitle(name)}</H2>
          <AccessPicker
            label={tpe.whatTitle(name)}
            value={{ choice: draft.choice, role: draft.role, scopes: draft.scopes }}
            onChange={(v) => patchDraft(v)}
            hasDiabetes={hasDiabetes}
            suggested={suggestedPreset(draft.relation, hasDiabetes)}
          />
          {draft.choice ? <Preview name={name} role={draft.role} scopes={draft.scopes} hasDiabetes={hasDiabetes} /> : null}
          {draft.choice === 'emergency' ? <Muted>{tpe.emergencyHow(name)}</Muted> : null}
          <Row style={{ gap: space.sm }}>
            <Button variant="soft" label={tpe.previous} onPress={() => go(1)} style={{ flex: 1 }} />
            <Button label={tpe.next} icon="arrow-forward" disabled={!draft.choice || !draft.scopes.length} onPress={() => go(3)} style={{ flex: 1 }} />
          </Row>
          {!draft.choice || !draft.scopes.length ? <Muted>{tpe.needChoice}</Muted> : null}
        </>
      )}

      {step === 3 && <Send me={me} draft={draft} name={name} myName={known} gate={gate} needName={!!data && !known} reload={reload} />}
    </Screen>
  );
}

/** What the other person will read, set apart from what is asked of me. */
function Reading({ name, children }: { name: string; children: React.ReactNode }) {
  const c = usePalette();
  return (
    <View testID="they-read" style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: c.lineStrong }}>
      <Muted style={{ fontFamily: font.textSemi }}>{tpe.theyWillRead(name)}</Muted>
      {children}
    </View>
  );
}

function Send({ me, draft, name, myName, gate, needName, reload }: { me: string; draft: Draft; name: string; myName: string; gate: React.ReactNode; needName: boolean; reload: () => Promise<void> }) {
  const c = usePalette();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const expired = !!draft.expiresAt && Date.parse(draft.expiresAt) <= Date.now();
  // The link carries the choices it was made with.
  const link = draft.link && !expired && draft.made === signature(draft) ? draft.link : null;
  const older = !!draft.link && !expired && draft.made !== signature(draft);
  const from = myName || typed.trim();
  const words = () => cleanWords(draft);
  const matrix = link ? qrMatrix(link) : null;

  const create = async () => {
    setBusy(true);
    setNote(null);
    try {
      if (needName) {
        await saveName(me, typed);
        await reload();
      }
      const { code, expires_at } = await createInvite(draft.role, draft.scopes);
      const made = inviteLink(ORIGIN, code);
      patchDraft({ link: made, expiresAt: expires_at, made: signature(draft) });
      keepSent({ link: made, expiresAt: expires_at, ...words() });
      await nameInvite(me, expires_at, words()).catch(() => undefined);
    } catch (e) {
      const why = e instanceof CircleError ? e.message : '';
      setNote({ text: why === 'full' ? tde.circleFull : why === 'too_many' ? tpe.tooMany : why === 'minor' ? ttu.minorInvite : why === 'consent' || why === 'consent_required' ? tco.needShare : tcircle.error, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const done = await shareOrCopy({ title: 'remeed', text: tcircle.shareText(from), url: link! });
    if (done === 'copied') setNote({ text: tpe.copied });
    if (done === 'failed') setNote({ text: tpe.copyFailed, bad: true });
  };

  const copy = () =>
    void (navigator.clipboard ? navigator.clipboard.writeText(link!) : Promise.reject()).then(
      () => setNote({ text: tpe.copied }),
      () => setNote({ text: tpe.copyFailed, bad: true }),
    );

  const done = () => {
    keepSent({ link: link!, expiresAt: draft.expiresAt!, ...words() });
    void nameInvite(me, draft.expiresAt!, words()).catch(() => undefined);
    setDraft(null);
    router.dismissTo('/circle' as Href);
  };

  return (
    <>
      <H2 accessibilityRole="header">{tpe.sendTitle(name)}</H2>
      <Reading name={name}>
        <Body>{tpe.invites(from || '…')}</Body>
        <Muted>{tcircle.willSee}</Muted>
        {draft.scopes.map((s) => (
          <Body key={s}>• {tcircle.scopes[s]}</Body>
        ))}
        <Muted>{draft.role === 'editor' ? tcircle.canAdd : tcircle.viewOnly}</Muted>
      </Reading>

      {link ? (
        <Card testID="link-ready" style={{ gap: space.md }}>
          <Body>{tpe.linkReady}</Body>
          <Mono selectable style={{ fontSize: 13 }} testID="invite-link">
            {link}
          </Mono>
          <Button icon="share-outline" label={tpe.share} onPress={() => void share()} />
          <Button variant="soft" icon="copy-outline" label={tpe.copy} onPress={copy} />
          {matrix ? (
            <View style={{ gap: space.sm, alignItems: 'center' }}>
              <QrCode matrix={matrix} size={220} label={tpe.qr} />
              <Muted style={{ fontSize: 13, textAlign: 'center' }}>{tpe.qrHint}</Muted>
            </View>
          ) : null}
        </Card>
      ) : (
        <>
          {older ? <Muted testID="older-link">{tpe.oldLink}</Muted> : null}
          {gate ?? (
            <>
              {needName ? <Field label={tpe.yourName} value={typed} onChangeText={setTyped} maxLength={NAME_MAX} autoComplete="name" /> : null}
              <Button icon="link-outline" label={tpe.create} disabled={busy || (needName && !validName(typed)) || !draft.scopes.length} onPress={() => void create()} />
              {needName && !validName(typed) ? <Muted>{tpe.needName}</Muted> : null}
            </>
          )}
        </>
      )}
      {note ? (
        <Muted role="status" style={{ color: note.bad ? c.danger : c.success }}>
          {note.text}
        </Muted>
      ) : null}

      <Row style={{ gap: space.sm }}>
        <Button variant="soft" label={tpe.previous} onPress={() => patchDraft({ step: 2 })} style={{ flex: 1 }} />
        {link ? <Button icon="checkmark" label={tpe.done} onPress={done} style={{ flex: 1 }} /> : null}
      </Row>
    </>
  );
}
