import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import NotFound from '@/app/+not-found';
import { Checkbox, CodeShown, nameOf, NewsCard, Problem, StorageTerms, Title, TutorsStatus, useAsk } from '@/components/Tutors';
import { Body, Button, Card, Eyebrow, Field, goBack, Icon, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { answerFor, askDeletion, cancelDeletion, deleteMeedling, inviteTutor, leaveChild, type Made, phoneCode, useTutors } from '@/lib/tutorApi';
import type { Child } from '@/lib/tutors';
import { agreed, ttu } from '@/lib/tutorText';
import { ask } from '@/lib/device';

const back = () => goBack('/tutors' as Href);

/** What a code on this page is for. */
type Showing = { for: 'phone' | 'invite' | 'hand'; made: Made };
const TITLES = { phone: ttu.phoneTitle, invite: ttu.inviteTitle, hand: ttu.handTitle };
const HOW = { phone: ttu.phoneHow, invite: ttu.inviteHow, hand: ttu.handHow };
const DONE = { phone: ttu.phoneDone, invite: ttu.inviteDone, hand: ttu.handDone };

/** One child, for one of their tutors: /tutors/child?id=. Only this child is ever on the page. */
export default function ChildPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { me, state, failed, reload } = useTutors();
  const [showing, setShowing] = useState<Showing | null>(null);
  const [said, setSaid] = useState('');
  const child = state?.open ? state.children.find((x) => x.id === id) : undefined;
  // Handed over or deleted from here: the page says so before the child leaves the list.
  if ((state && !child && !said) || me === null) return <NotFound />;
  const name = nameOf(child?.name);

  if (child && showing)
    return (
      <Screen>
        <PageHeader back title={name} onClose={() => setShowing(null)} />
        <Title>{TITLES[showing.for](name)}</Title>
        <CodeShown
          made={showing.made}
          how={HOW[showing.for]}
          renew={() => (showing.for === 'phone' ? phoneCode(child.id, false) : inviteTutor(child.id, showing.for === 'hand'))}
          onDone={(r) => {
            setSaid(DONE[showing.for](showing.for === 'phone' ? name : nameOf(r.name)));
            setShowing(null);
            void reload();
          }}
        />
      </Screen>
    );

  return (
    <Screen>
      <PageHeader back title={child ? name : ttu.title} onClose={back} />
      <TutorsStatus state={state} failed={failed} reload={reload} />
      {said ? (
        <Card testID="tutor-said" role="status">
          <Body>{said}</Body>
        </Card>
      ) : null}
      {child && me && state?.open ? (
        <Page key={child.id} child={child} me={me.id} name={name} frozen={failed} reload={reload} show={(s) => (setSaid(''), setShowing(s))} say={setSaid} news={<NewsCard news={state.news.filter((n) => n.minorId === child.id)} me={me.id} />} />
      ) : null}
    </Screen>
  );
}

type Props = { child: Child; me: string; name: string; frozen: boolean; reload: () => Promise<void> };

function Page({ show, say, news, ...p }: Props & { show: (s: Showing) => void; say: (text: string) => void; news: React.ReactNode }) {
  const { child: x, name } = p;
  return (
    <>
      <View style={{ gap: space.xs }}>
        <Muted>{ttu.aboutAge(ttu.years(x.age), ttu.on(x.birth))}</Muted>
        <Muted>{ttu.endsOn(x.endsOn)}</Muted>
      </View>
      {x.deletion ? <Deletion {...p} say={say} /> : null}
      <Phone {...p} show={show} />
      <Others {...p} show={show} say={say} />
      <Storage {...p} />
      {news}
      {x.deletion ? null : <AskDeletion {...p} />}
    </>
  );
}

function Phone({ child: x, name, frozen, show }: Props & { show: (s: Showing) => void }) {
  const { busy, problem, run } = useAsk();
  const make = async (end: boolean) => {
    const made = await run(() => phoneCode(x.id, end));
    if (made) show({ for: 'phone', made });
  };
  return (
    <Card testID="child-phone" style={{ gap: space.md }}>
      <Eyebrow>{ttu.phone}</Eyebrow>
      {x.made === 'linked' ? (
        <Body>{ttu.phoneOwn(name)}</Body>
      ) : (
        <>
          <Muted>{x.opened ? ttu.phoneTold(name) : ttu.phoneNone}</Muted>
          <Button variant={x.opened ? 'soft' : 'primary'} icon="qr-code-outline" label={x.opened ? ttu.phoneMore : ttu.phoneFirst} disabled={busy || frozen} onPress={() => void make(false)} />
          {x.opened ? <Button variant="ghost" icon="lock-closed-outline" label={ttu.phoneLost} disabled={busy || frozen} onPress={async () => (await ask(ttu.phoneLostConfirm(name))) && void make(true)} /> : null}
          <Problem code={problem} />
        </>
      )}
    </Card>
  );
}

function Others({ child: x, me, name, frozen, reload, show, say }: Props & { show: (s: Showing) => void; say: (text: string) => void }) {
  const c = usePalette();
  const { busy, problem, run } = useAsk();
  const alone = x.tutors.length < 2;
  const invite = async (hand: boolean) => {
    const made = await run(() => inviteTutor(x.id, hand));
    if (made) show({ for: hand ? 'hand' : 'invite', made });
  };
  return (
    <Card testID="child-tutors" style={{ gap: space.md }}>
      <Eyebrow>{ttu.others}</Eyebrow>
      {x.tutors.map((p) => (
        <Row key={p.id} style={{ gap: space.md }}>
          <Icon name="person-circle-outline" size={30} color={c.accentText} />
          <View style={{ flex: 1 }}>
            <Body style={{ fontFamily: font.textMedium }}>{p.id === me ? `${nameOf(p.name)} (${ttu.you})` : nameOf(p.name)}</Body>
            <Muted style={{ fontSize: 13 }}>{ttu.since(p.since)}</Muted>
          </View>
        </Row>
      ))}
      <Button variant="soft" icon="person-add-outline" label={ttu.invite} disabled={busy || frozen} onPress={() => void invite(false)} />
      <Button variant="ghost" icon="swap-horizontal-outline" label={ttu.hand} disabled={busy || frozen} onPress={() => void invite(true)} />
      {alone ? (
        <Muted>{ttu.leaveLast(name)}</Muted>
      ) : (
        <Button
          variant="ghost"
          icon="exit-outline"
          label={ttu.leave}
          disabled={busy || frozen}
          onPress={async () => {
            if (!(await ask(ttu.leaveConfirm(name))) || !(await run(() => leaveChild(x.id)))) return;
            say(ttu.leftDone(name));
            await reload();
          }}
        />
      )}
      <Problem code={problem} />
    </Card>
  );
}

function Storage({ child: x, name, frozen, reload }: Props) {
  const { busy, problem, run } = useAsk();
  const [reading, setReading] = useState(false);
  const [stored, setStored] = useState(false);
  const s = x.consent;
  const who = s?.by === null ? name : nameOf(s?.by);
  const answer = async (given: boolean) => {
    if (!(await run(() => answerFor(x.id, given)))) return;
    setReading(false);
    setStored(false);
    await reload();
  };
  const child = x.band === 'child';
  return (
    <Card testID="child-storage" style={{ gap: space.md }}>
      <Eyebrow>{ttu.storage}</Eyebrow>
      {s ? <Body>{(s.given ? ttu.storageYes : ttu.storageRefused)(who, s.at)}</Body> : child ? null : <Body>{ttu.storageTeenNone(name)}</Body>}
      {!child ? <Muted>{s?.ownDue ? ttu.storageDue(name) : ttu.storageTeen(name)}</Muted> : null}
      {child && s?.given ? (
        <>
          <Button compact variant="soft" icon="document-text-outline" label={ttu.storageRead} onPress={() => setReading(!reading)} style={{ alignSelf: 'flex-start' }} />
          {reading ? <StorageTerms child={name} /> : null}
          <Button variant="ghost" icon="cloud-offline-outline" label={ttu.storageStop} disabled={busy || frozen} onPress={async () => (await ask(ttu.storageStopConfirm(name))) && void answer(false)} />
        </>
      ) : null}
      {child && !s?.given ? (
        <>
          <StorageTerms child={name} />
          <Checkbox on={stored} label={agreed.storageBox(name)} onChange={setStored} disabled={busy} />
          <Button variant="outline" label={ttu.storageAgain} disabled={!stored || busy || frozen} onPress={() => void answer(true)} />
        </>
      ) : null}
      <Problem code={problem} />
    </Card>
  );
}

/** First yes: asked, and everyone is told. */
function AskDeletion({ child: x, name, frozen, reload }: Props) {
  const c = usePalette();
  const { busy, problem, run } = useAsk();
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="ghost" icon="trash-outline" label={ttu.del} disabled={frozen} onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} />;
  return (
    <Card testID="ask-deletion" style={{ gap: space.md, borderColor: c.danger, borderRadius: radius.lg }}>
      <Eyebrow>{ttu.del}</Eyebrow>
      <Body>{ttu.delWhat(name)}</Body>
      <Muted>{x.tutors.length < 2 ? ttu.delAlone : ttu.delOthers}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button variant="soft" label={ttu.cancel} onPress={() => setOpen(false)} />
        <Button
          variant="danger"
          icon="trash-outline"
          label={ttu.delAsk}
          disabled={busy || frozen}
          onPress={async () => {
            if (await run(() => askDeletion(x.id))) await reload();
          }}
        />
      </Row>
      <Problem code={problem} />
    </Card>
  );
}

/** Asked: any tutor stops it; the second yes, with the first name typed, once the date has come. */
function Deletion({ child: x, name, frozen, reload, say }: Props & { say: (text: string) => void }) {
  const c = usePalette();
  const { busy, problem, run } = useAsk();
  const [typed, setTyped] = useState('');
  const d = x.deletion!;
  const ready = Date.parse(d.from) <= Date.now();
  return (
    <Card testID="deletion" role="alert" style={{ gap: space.md, borderColor: c.danger }}>
      <Body>{ttu.delAsked(nameOf(d.by), d.at)}</Body>
      <Button
        variant="soft"
        icon="shield-checkmark-outline"
        label={ttu.delStop}
        disabled={busy || frozen}
        onPress={async () => {
          if (await run(() => cancelDeletion(x.id))) await reload();
        }}
      />
      {ready ? (
        <>
          <Body>{ttu.delType(name)}</Body>
          <Field label={ttu.delName} value={typed} onChangeText={setTyped} autoComplete="off" />
          <Button
            variant="danger"
            icon="trash-outline"
            label={ttu.delNow}
            disabled={busy || frozen || typed.trim().toLocaleLowerCase() !== name.trim().toLocaleLowerCase()}
            onPress={async () => {
              if (!(await run(() => deleteMeedling(x.id, typed)))) return;
              say(ttu.delDone(name));
              await reload();
            }}
          />
        </>
      ) : (
        <Muted>{ttu.delFrom(d.from)}</Muted>
      )}
      <Problem code={problem} />
    </Card>
  );
}
