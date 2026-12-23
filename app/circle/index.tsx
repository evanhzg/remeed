import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { CheckinLink } from '@/components/Checkin';
import { CircleStatus, Mark } from '@/components/CircleBits';
import { ConnectEntry } from '@/components/ConnectEntry';
import { ConsentFirst } from '@/components/Consent';
import { useColors } from '@/components/CircleColors';
import { Prop3D } from '@/components/Prop3D';
import { TutorsEntry } from '@/components/Tutors';
import { Body, Button, Card, Eyebrow, H2, Icon, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { inviteLink, threadPath } from '@/lib/circle';
import { createInvite, useMe } from '@/lib/circleApi';
import { useCircle } from '@/lib/circleData';
import { keepSent, markVisited, sentFor, setDraft, useCircleDevice } from '@/lib/circleDeviceStore';
import { type CirclePerson, type Link, remaining, unreadCount } from '@/lib/circlePeople';
import { presetOf } from '@/lib/circlePresets';
import { cancelInvite, type Invitation, nameInvite } from '@/lib/circleRelationsApi';
import { tco } from '@/lib/consentText';
import { tcircle, ts } from '@/lib/i18n';
import { tpe } from '@/lib/peopleText';
import { tseen } from '@/lib/seenText';
import { shareOrCopy } from '@/lib/shareLink';
import { useOnline } from '@/lib/sync';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
const ORIGIN = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://remeed.fr';

/** The circle's one home: the people, then the way to add one and the invitations waiting. */
export default function Circle() {
  const me = useMe();
  return (
    <Screen>
      <PageHeader back title={tpe.title} onClose={back} />
      {me === null && (
        <Card style={{ gap: space.md }}>
          <Muted>{tcircle.signInFirst}</Muted>
          <Button variant="soft" icon="settings-outline" label={ts.title} onPress={() => router.push('/settings/circle' as Href)} />
        </Card>
      )}
      {me && <Home key={me.id} me={me.id} />}
    </Screen>
  );
}

function Home({ me }: { me: string }) {
  const { data, people, status, reload } = useCircle(me);
  const draft = useCircleDevice((s) => (s.account === me ? s.draft : null));
  const color = useColors(me, people);
  // An invitation started and not sent: the button goes back to it.
  const started = draft && !draft.link;
  const add = () => {
    if (draft?.link) setDraft(null);
    router.push('/circle/invite' as Href);
  };

  return (
    <>
      <CircleStatus status={status} at={data?.at} onRetry={() => void reload()} />
      <TutorsEntry />
      {data && (
        <>
          {people.length === 0 ? (
            <Card testID="circle-empty" style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
              <Prop3D scene="circle" size={120} count={3} />
              <H2 style={{ textAlign: 'center' }}>{tpe.emptyTitle}</H2>
              <Muted style={{ textAlign: 'center' }}>{tpe.emptyHint}</Muted>
            </Card>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
              {people.map((p) => (
                <PersonCard key={p.id} me={me} person={p} color={color(p.id)} />
              ))}
            </View>
          )}
          <CheckinLink />
          <Button icon="person-add-outline" label={started ? tpe.resume(draft.nickname.trim()) : tpe.add} onPress={add} />
          <ConnectEntry />
          <Pending me={me} invites={data.invites} myName={data.myName} stale={status === 'stale'} reload={reload} />
          <Card style={{ gap: space.sm }}>
            <Muted>{data.myName ? tpe.youAre(data.myName) : tpe.noName}</Muted>
            <Button compact variant="ghost" icon="create-outline" label={tpe.changeName} onPress={() => router.push('/settings/circle' as Href)} style={{ alignSelf: 'flex-start' }} />
          </Card>
        </>
      )}
    </>
  );
}

/** "rappels et rendez-vous, stock (peut ajouter)", or "rien". */
const what = (l?: Link) => (l?.scopes.length ? `${tpe.list(l.scopes.map((s) => tpe.scopes[s]))} (${l.role === 'editor' ? tpe.canAdd : tpe.readOnly})` : tpe.nothing);

function PersonCard({ me, person: p, color }: { me: string; person: CirclePerson; color: string }) {
  const c = usePalette();
  const name = p.name || tpe.someone;
  const relation = p.words.relation === 'other' ? p.words.label : p.words.relation ? tpe.relations[p.words.relation] : null;
  const under = [relation, p.words.nickname && p.profileName && p.words.nickname !== p.profileName ? tpe.theirName(p.profileName) : null].filter(Boolean).join(' · ');
  const unread = unreadCount(p);
  return (
    <Card testID="circle-person" style={{ gap: space.md, flexGrow: 1, flexBasis: 300 }}>
      <Row style={{ gap: space.md }}>
        <Mark name={name} color={color} />
        <View style={{ flex: 1 }}>
          <H2 accessibilityRole="header">{name}</H2>
          {under ? <Muted>{under}</Muted> : null}
        </View>
      </Row>
      {p.isNew ? (
        <Row testID="person-new" style={{ gap: space.sm, alignSelf: 'flex-start', paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.md, backgroundColor: c.accentSoft }}>
          <Icon name="sparkles-outline" size={16} color={c.accentText} />
          <Body style={{ fontSize: 14, fontFamily: font.textSemi, color: c.accentText }}>{tpe.isNew}</Body>
        </Row>
      ) : null}
      {unread ? (
        <Button
          variant="warm"
          icon="chatbubble-ellipses-outline"
          label={tpe.unread(unread)}
          accessibilityLabel={`${tpe.unread(unread)} · ${name}`}
          onPress={() => router.push(threadPath(p.unread[0].owner, p.unread[0].thread) as Href)}
        />
      ) : null}
      <View style={{ gap: space.xs }}>
        <Line title={tpe.seesMine} text={what(p.mine)} />
        {/* Right under what they see: it is about their openings, not mine. */}
        {p.seenAt !== undefined ? (
          <Muted testID="person-seen" style={{ fontSize: 13 }}>
            {p.seenAt ? tseen.seen(p.seenAt) : tseen.never}
          </Muted>
        ) : null}
        <Line title={tpe.seeTheirs(name)} text={what(p.theirs)} />
      </View>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {p.theirs ? (
          <Button
            icon="arrow-forward"
            label={tpe.open}
            accessibilityLabel={tpe.openOf(name)}
            onPress={() => {
              markVisited(me, p.id);
              router.push(`/circle/${p.id}` as Href);
            }}
            style={{ flexGrow: 1 }}
          />
        ) : null}
        <Button variant="soft" icon="options-outline" label={tpe.details} accessibilityLabel={tpe.detailsOf(name)} onPress={() => router.push(`/circle/person?id=${p.id}` as Href)} style={{ flexGrow: 1 }} />
      </Row>
    </Card>
  );
}

function Line({ title, text }: { title: string; text: string }) {
  return (
    <Body style={{ fontSize: 15 }}>
      <Body style={{ fontSize: 15, fontFamily: font.textSemi }}>{title} : </Body>
      {text}
    </Body>
  );
}

function Pending({ me, invites, myName, stale, reload }: { me: string; invites: Invitation[]; myName: string; stale: boolean; reload: () => Promise<void> }) {
  const c = usePalette();
  const sent = useCircleDevice((s) => (s.account === me ? s.sent : []));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const local = useOnline() === 'local';
  const waiting = invites.filter((i) => Date.parse(i.expires_at) > Date.now());
  if (!waiting.length) return null;

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch {
      setNote(tcircle.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Eyebrow>{tpe.pending}</Eyebrow>
      {waiting.map((i) => {
        const mine = sentFor(sent, i.expires_at);
        const words = i.nickname || i.relation ? i : mine;
        const name = words?.nickname || tpe.pendingUnnamed;
        const left = remaining(i.expires_at, Date.now());
        const choice = presetOf(i);
        return (
          <Card key={i.code_hash} testID="circle-invite" style={{ gap: space.sm }}>
            <H2>{name}</H2>
            <Muted>
              {tpe.chosen[choice]} · {left.unit === 'soon' ? tpe.left.soon : tpe.left[left.unit](left.n)}
            </Muted>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {mine ? (
                <Button
                  compact
                  variant="soft"
                  icon="share-outline"
                  label={tpe.resend}
                  accessibilityLabel={tpe.resendOf(name)}
                  onPress={run(async () => {
                    const done = await shareOrCopy({ title: 'remeed', text: tcircle.shareText(myName), url: mine.link });
                    if (done === 'copied') setNote(tpe.copied);
                    if (done === 'failed') setNote(tcircle.error);
                  })}
                />
              ) : (
                <Button
                  compact
                  variant="soft"
                  icon="link-outline"
                  label={tpe.newLink}
                  accessibilityLabel={tpe.newLinkOf(name)}
                  disabled={busy || stale || local}
                  onPress={run(async () => {
                    const { code, expires_at } = await createInvite(i.role, i.scopes);
                    keepSent({ link: inviteLink(ORIGIN, code), expiresAt: expires_at, relation: i.relation, label: i.label, nickname: i.nickname });
                    await nameInvite(me, expires_at, i);
                    await cancelInvite(me, { code_hash: i.code_hash });
                    await reload();
                  })}
                />
              )}
              <Button
                compact
                variant="ghost"
                icon="close-circle-outline"
                label={tpe.cancelInvite}
                accessibilityLabel={tpe.cancelInviteOf(name)}
                disabled={busy || stale}
                onPress={() => {
                  if (!window.confirm(tpe.cancelConfirm(name))) return;
                  void run(async () => {
                    await cancelInvite(me, { code_hash: i.code_hash });
                    await reload();
                  })();
                }}
              />
            </Row>
            {!mine ? <Muted style={{ fontSize: 13 }}>{tpe.newLinkHint}</Muted> : null}
          </Card>
        );
      })}
      {local ? <ConsentFirst text={tco.needShare} /> : null}
      {note ? (
        <Muted role="status" style={{ color: note === tpe.copied ? c.success : c.danger }}>
          {note}
        </Muted>
      ) : null}
    </>
  );
}
