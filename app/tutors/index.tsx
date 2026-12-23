import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import NotFound from '@/app/+not-found';
import { HaveCode, HelpLines, nameOf, NewsCard, Points, Problem, Title, TutorsStatus, useAsk } from '@/components/Tutors';
import { Prop3D } from '@/components/Prop3D';
import { SignInFirst } from '@/components/SignInFirst';
import { Body, Button, Card, Eyebrow, goBack, H2, Icon, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { tcircle } from '@/lib/i18n';
import { syncNow } from '@/lib/sync';
import { answerAdult, ownYes, useTutors } from '@/lib/tutorApi';
import type { Child, Me } from '@/lib/tutors';
import { agreed, rulesFor, ttu } from '@/lib/tutorText';

const back = () => goBack('/circle' as Href);

/**
 * Meed Tutors and Meedlings (docs/TUTORS.md). For a Meedling: who their tutors are, what they see and do, since
 * when, what happened, and where to get help. For a tutor: one card per child. Closed, this page doesn't exist.
 */
export default function TutorsPage() {
  const { me, state, failed, reload } = useTutors();
  if (state && !state.open) return <NotFound />;
  const mine = state?.me ?? null;
  return (
    <Screen>
      <PageHeader back title={mine ? ttu.mineTitle : state?.children.length ? ttu.title : ttu.name} onClose={back} />
      {me === null ? <SignInFirst text={tcircle.signInFirst} /> : <TutorsStatus state={state} failed={failed} reload={reload} />}
      {me && state ? (
        <>
          {mine ? <Mine me={mine} frozen={failed} reload={reload} /> : null}
          {!mine && !state.children.length ? <Intro /> : null}
          {state.children.map((x) => (
            <ChildCard key={x.id} child={x} me={me.id} />
          ))}
          {mine ? null : (
            <>
              <Button icon="add" label={ttu.add} disabled={failed} onPress={() => router.push('/tutors/new' as Href)} />
              <HaveCode />
            </>
          )}
          <NewsCard news={state.news} me={me.id} />
          {mine ? <HelpLines /> : null}
        </>
      ) : null}
    </Screen>
  );
}

function Intro() {
  return (
    <Card testID="tutors-intro" style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xl }}>
      <Prop3D scene="circle" size={120} count={2} />
      <Title>{ttu.introTitle}</Title>
      <Body>{ttu.intro}</Body>
      <Body>{ttu.introHonest}</Body>
    </Card>
  );
}

function ChildCard({ child: x, me }: { child: Child; me: string }) {
  const c = usePalette();
  const name = nameOf(x.name);
  const all = x.tutors.map((p) => (p.id === me ? ttu.you : nameOf(p.name))).join(', ');
  return (
    <Card testID="child-card" style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <H2 accessibilityRole="header">{name}</H2>
        <Muted>{ttu.years(x.age)}</Muted>
        <Muted>{ttu.tutorsLine(all)}</Muted>
      </View>
      {x.deletion ? (
        <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <Icon name="warning-outline" size={20} color={c.danger} />
          <Body style={{ flex: 1, color: c.danger }}>{ttu.delAsked(nameOf(x.deletion.by), x.deletion.at)}</Body>
        </Row>
      ) : null}
      {!x.opened ? <Body>{ttu.notOpened}</Body> : null}
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button icon="arrow-forward" label={ttu.openSpace} accessibilityLabel={ttu.openSpaceOf(name)} onPress={() => router.push(`/circle/${x.id}` as Href)} style={{ flexGrow: 1 }} />
        <Button variant="soft" icon="options-outline" label={ttu.manage} accessibilityLabel={ttu.manageOf(name)} onPress={() => router.push(`/tutors/child?id=${x.id}` as Href)} style={{ flexGrow: 1 }} />
      </Row>
    </Card>
  );
}

/* ---------- A Meedling's own page ---------- */

function Mine({ me, frozen, reload }: { me: Me; frozen: boolean; reload: () => Promise<void> }) {
  const c = usePalette();
  if (me.band === 'adult') return <Adult me={me} frozen={frozen} reload={reload} />;
  return (
    <>
      {me.deletion ? (
        <Card role="alert" testID="mine-deletion" style={{ gap: space.sm, borderColor: c.danger }}>
          <Body>{ttu.mineDelete(nameOf(me.deletion.by), me.deletion.at)}</Body>
        </Card>
      ) : null}
      {me.consent?.ownDue ? <OwnDue me={me} frozen={frozen} reload={reload} /> : null}
      <Card testID="my-tutors" style={{ gap: space.md }}>
        <Eyebrow>{ttu.mineWho}</Eyebrow>
        {me.tutors.map((p) => (
          <Row key={p.id} style={{ gap: space.md }}>
            <Icon name="person-circle-outline" size={36} color={c.accentText} />
            <View style={{ flex: 1 }}>
              <Body style={{ fontFamily: font.textSemi, fontSize: 18 }}>{nameOf(p.name)}</Body>
              <Muted>{ttu.since(p.since)}</Muted>
            </View>
          </Row>
        ))}
      </Card>
      <Card testID="what-tutors-see" style={{ gap: space.lg }}>
        <Points title={ttu.mineSees} icon="eye-outline" lines={agreed.sees} />
        <Points title={ttu.mineDoes} icon="create-outline" lines={agreed.does} />
        <Points title={ttu.mineHidden} icon="eye-off-outline" lines={agreed.hidden} />
        {me.made === 'new' ? <Muted>{ttu.minePhone}</Muted> : null}
      </Card>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{ttu.mineRules}</Eyebrow>
        {rulesFor(me.band).map((l) => (
          <Body key={l}>{l}</Body>
        ))}
      </Card>
      {me.consent?.ownDue ? null : <MyStorage me={me} />}
    </>
  );
}

function MyStorage({ me }: { me: Me }) {
  const s = me.consent;
  const line = !s
    ? ttu.mineStorageAsk
    : s.by !== null
      ? (s.given ? ttu.mineStorageBy : ttu.mineStorageNo)(nameOf(s.by), s.at)
      : (s.given ? ttu.mineStorageYes : ttu.mineStorageStopped)(s.at);
  return (
    <Card testID="my-storage" style={{ gap: space.md }}>
      <Eyebrow>{ttu.mineStorage}</Eyebrow>
      <Body>{line}</Body>
      {me.band === 'teen' ? <Button compact variant="soft" icon="document-text-outline" label={ttu.mineStorageOpen} onPress={() => router.push('/consent' as Href)} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

/** 15 today or later, and it is still a tutor's yes: the same weight for both answers. */
function OwnDue({ me, frozen, reload }: { me: Me; frozen: boolean; reload: () => Promise<void> }) {
  const { busy, problem, run } = useAsk();
  return (
    <Card testID="own-due" style={{ gap: space.md }}>
      <Title>{ttu.dueTitle}</Title>
      <Body>{ttu.dueText(nameOf(me.consent?.by))}</Body>
      <Button compact variant="ghost" icon="document-text-outline" label={ttu.storageRead} onPress={() => router.push('/consent' as Href)} style={{ alignSelf: 'flex-start' }} />
      <Button
        variant="outline"
        label={ttu.dueYes}
        disabled={busy || frozen}
        onPress={async () => {
          if (await run(ownYes)) await reload();
        }}
      />
      {/* Stopping copies everything on the phone first: the usual screen does it. */}
      <Button variant="outline" label={ttu.dueNo} disabled={busy || frozen} onPress={() => router.push('/consent' as Href)} />
      <Problem code={problem} />
    </Card>
  );
}

function Adult({ me, frozen, reload }: { me: Me; frozen: boolean; reload: () => Promise<void> }) {
  const { busy, problem, run } = useAsk();
  const [said, setSaid] = useState('');
  const answer = async (id: string, keep: boolean) => {
    if (!(await run(() => answerAdult(id, keep)))) return;
    setSaid(id);
    void syncNow();
    await reload();
  };
  return (
    <Card testID="adult-question" style={{ gap: space.md }}>
      <Title>{ttu.adultTitle}</Title>
      <Body>{ttu.adultText}</Body>
      {me.tutors
        .filter((p) => p.id !== said)
        .map((p) => (
          <View key={p.id} style={{ gap: space.sm }}>
            <Button variant="outline" label={ttu.adultKeep(nameOf(p.name))} disabled={busy || frozen} onPress={() => void answer(p.id, true)} />
            <Button variant="outline" label={ttu.adultStop(nameOf(p.name))} disabled={busy || frozen} onPress={() => void answer(p.id, false)} />
          </View>
        ))}
      <Muted>{ttu.adultKeepHint}</Muted>
      <Problem code={problem} />
    </Card>
  );
}
