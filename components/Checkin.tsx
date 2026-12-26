// "Tout va bien ?": a question to answer, where mine stands, and the numbers to call.
import { type Href, router, usePathname } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { ConsentFirst } from '@/components/Consent';
import { callNumber } from '@/components/CrisisLines';
import { PushPrompt, TodayPushPrompt } from '@/components/PushPrompt';
import { Body, Button, Card, Field, H2, Muted, Row, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { useCalls, useTel } from '@/lib/callsStore';
import { type Checkin, helpToMe, latestAbout, mayAskAgain, NOTE_MAX, openToMe, standOf } from '@/lib/checkin';
import { answerOk, askOk, type Linked, useCheckins, useCheckinWatch, useNow } from '@/lib/checkinApi';
import { listed, tok } from '@/lib/checkinText';
import { useMe } from '@/lib/circleApi';
import { useOnline } from '@/lib/sync';
import { colon, tpush } from '@/lib/i18n';

const PAGE = '/allwell' as Href;
export const nameOf = (people: Linked[], id: string) => people.find((p) => p.id === id)?.name || tok.someone;
/** Why a call to the server failed, in words. */
export const whyNot = (e: unknown) => (String((e as { message?: unknown })?.message ?? '').includes('too_many') ? tok.tooMany : tok.failed);

/** Always beside "J'ai besoin d'aide": the phone places the call, even without the internet. */
export function EmergencyCalls() {
  return (
    <View testID="emergency-calls" style={{ gap: space.sm }}>
      <Muted style={{ fontSize: 13 }}>{tok.emergency}</Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button compact variant="outline" icon="call" label={tok.call15} onPress={() => callNumber('15')} />
        <Button compact variant="outline" icon="call" label={tok.call112} onPress={() => callNumber('112')} />
      </Row>
    </View>
  );
}

/** Calls them, or takes their number first. */
export function CallPerson({ id, name, strong }: { id: string; name: string; strong?: boolean }) {
  const tel = useTel(id, name);
  const save = useCalls((s) => s.save);
  const [typing, setTyping] = useState<string | null>(null);
  if (typing !== null)
    return (
      <View style={{ gap: space.xs }}>
        <Row style={{ alignItems: 'flex-end' }}>
          <Field label={tok.number(name)} value={typing} onChangeText={setTyping} inputMode="tel" autoComplete="tel" maxLength={30} />
          <Button
            icon="checkmark"
            accessibilityLabel={tok.save}
            onPress={() => {
              save(id, typing);
              setTyping(null);
            }}
          />
        </Row>
        <Muted style={{ fontSize: 13 }}>{tok.numberHint}</Muted>
      </View>
    );
  if (tel) return <Button compact={!strong} variant={strong ? 'primary' : 'soft'} icon="call" label={tok.call} accessibilityLabel={tok.callName(name)} onPress={() => callNumber(tel)} style={{ alignSelf: 'flex-start' }} />;
  return <Button compact variant="ghost" icon="call-outline" label={tok.addNumber} accessibilityLabel={`${tok.addNumber} · ${name}`} onPress={() => setTyping('')} style={{ alignSelf: 'flex-start' }} />;
}

/** A question to me, with its two answers. */
export function Question({ q }: { q: Checkin }) {
  const path = usePathname();
  const c = usePalette();
  const people = useCheckins((s) => s.people);
  const helpers = useCheckins((s) => s.helpers);
  const local = useOnline() === 'local';
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refused, setRefused] = useState(false);
  const name = nameOf(people, q.other_id);
  const answer = (state: 'ok' | 'help') => async () => {
    setBusy(true);
    setError('');
    try {
      const r = await answerOk(q.id, state, note);
      if (r === 'gone') setError(tok.gone);
      // Already there, its card says it: the same page again would need two steps back.
      else if (state === 'help' && path !== PAGE) router.push(PAGE);
    } catch (e) {
      if (String((e as Error).message).includes('consent_required')) setRefused(true);
      else setError(state === 'help' ? tok.unsure : tok.failed);
    } finally {
      setBusy(false);
    }
  };
  const others = helpers.filter((h) => h !== q.other_id).map((h) => nameOf(people, h));
  return (
    <Card testID="checkin-question" style={{ gap: space.md, borderColor: c.accent }}>
      <View>
        <H2>{tok.asksYou(name)}</H2>
        <Muted style={{ fontSize: 13 }}>{tok.at(q.asked_at)}</Muted>
      </View>
      {local || refused ? (
        <>
          <ConsentFirst text={tok.consent} />
          <CallPerson id={q.other_id} name={name} strong />
        </>
      ) : (
        <>
          <Button icon="checkmark" label={tok.yes} disabled={busy} onPress={answer('ok')} />
          <Button variant="danger" icon="hand-left-outline" label={tok.help} disabled={busy} onPress={answer('help')} />
          <Field label={tok.note} value={note} onChangeText={setNote} maxLength={NOTE_MAX} />
          {others.length ? <Muted style={{ fontSize: 13 }}>{`${tok.help}${colon} ${tok.helpersTold(listed(others)).charAt(0).toLowerCase()}${tok.helpersTold(listed(others)).slice(1)}`}</Muted> : null}
        </>
      )}
      <EmergencyCalls />
      {error ? <Muted role="alert" style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}

/** Someone told me they need help. */
export function HelpCard({ h }: { h: Checkin }) {
  const c = usePalette();
  const name = nameOf(useCheckins((s) => s.people), h.person_id);
  return (
    <Card testID="checkin-help" role="alert" style={{ gap: space.md, borderColor: c.danger, backgroundColor: c.dangerSoft }}>
      <View>
        <H2 color={c.danger}>{tok.needsHelp(name)}</H2>
        <Muted style={{ fontSize: 13 }}>{tok.at(h.answered_at ?? h.asked_at)}</Muted>
      </View>
      {h.note ? <Body>« {h.note} »</Body> : null}
      <CallPerson id={h.person_id} name={name} strong />
      <EmergencyCalls />
    </Card>
  );
}

const standLine = (last: Checkin, stand: ReturnType<typeof standOf>) =>
  stand === 'sent' ? tok.sent(last.asked_at) : stand === 'arrived' ? tok.arrived(last.arrived_at!) : stand === 'late' ? tok.late : stand === 'ok' ? tok.ok(last.answered_at!) : tok.helpAt(last.answered_at!);

/** Asking someone, and where it stands. Nothing while the server doesn't know it. */
export function AskOk({ me, id, name, label = name }: { me: string; id: string; name: string; /** Shown instead of the name, where that is already said. */ label?: string }) {
  const c = usePalette();
  const ready = useCheckins((s) => s.ready && s.people.some((p) => p.id === id));
  const list = useCheckins((s) => s.list);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!ready) return null;
  const last = latestAbout(list, me, id);
  const stand = last && standOf(last, now);
  const line = last && stand ? standLine(last, stand) : null;
  return (
    <View testID="ask-ok" style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Body>{label}</Body>
          {line ? (
            <Muted role="status" testID="checkin-stand" style={{ fontSize: 13, ...(stand === 'help' ? { color: c.danger } : stand === 'ok' ? { color: c.success } : {}) }}>
              {line}
            </Muted>
          ) : null}
          {last?.note ? <Muted style={{ fontSize: 13 }}>« {last.note} »</Muted> : null}
        </View>
        {mayAskAgain(last, now) ? (
          <Button
            compact
            variant="soft"
            icon="help-circle-outline"
            label={stand === 'late' ? tok.askAgain : tok.ask}
            accessibilityLabel={tok.askName(name)}
            disabled={busy}
            onPress={() => {
              setBusy(true);
              setError('');
              askOk(id)
                .catch((e) => setError(whyNot(e)))
                .finally(() => setBusy(false));
            }}
          />
        ) : null}
      </Row>
      {stand === 'late' || stand === 'help' || error ? <CallPerson id={id} name={name} strong={stand === 'help'} /> : null}
      {error ? <Muted role="alert" style={{ color: c.danger, fontSize: 13 }}>{error}</Muted> : null}
    </View>
  );
}

/** In someone's space: ask them, and whether their phones can still ring. */
export function CheckinInSpace({ me, owner, name }: { me: string; owner: string; name: string }) {
  useCheckinWatch(me);
  const ready = useCheckins((s) => s.ready);
  const silent = useCheckins((s) => s.silent.includes(owner));
  if (!ready) return null;
  return (
    <Card style={{ gap: space.md }}>
      {silent ? <Muted testID="silent-phone">{tok.silent(name)}</Muted> : null}
      <AskOk me={me} id={owner} name={name} label={tok.title} />
    </Card>
  );
}

/** The way to the page, where the circle is listed. */
export function CheckinLink() {
  const me = useMe();
  useCheckinWatch(me?.id);
  const shown = useCheckins((s) => s.ready && s.people.length > 0);
  if (!shown) return null;
  return <Button variant="soft" icon="heart-outline" label={tok.title} onPress={() => router.push(PAGE)} />;
}

/** Those I asked in the last two hours, and where it stands: Today's bubble (components/TodayBubbles.tsx). */
export function useMyQuestions(): { name: string; stand: ReturnType<typeof standOf>; line: string }[] {
  const me = useMe();
  const s = useCheckins();
  const now = useNow();
  if (!me || !s.ready || s.me !== me.id) return [];
  return s.people.flatMap((p) => {
    const last = latestAbout(s.list, me.id, p.id);
    if (last?.kind !== 'ask' || last.state === 'help' || now - Date.parse(last.asked_at) >= 2 * 3_600_000) return [];
    const stand = standOf(last, now);
    return [{ name: p.name || tok.someone, stand, line: standLine(last, stand) }];
  });
}

/** Aujourd'hui: only what waits for the person. The prompt to turn notifications on keeps its place, said more strongly when nothing can ring at all. */
export function CheckinToday() {
  const me = useMe();
  useCheckinWatch(me?.id);
  const s = useCheckins();
  const now = useNow();
  if (!me || !s.ready || s.me !== me.id) return <TodayPushPrompt />;
  const parts: ReactNode[] = [
    ...helpToMe(s.list, me.id, now).map((h) => <HelpCard key={h.id} h={h} />),
    ...openToMe(s.list, me.id).map((q) => <Question key={q.id} q={q} />),
  ];
  return (
    <>
      {parts}
      {s.silent.includes(me.id) ? <SilentMe /> : <TodayPushPrompt />}
    </>
  );
}

/** No device of mine can be notified, and someone counts on my reminders: told here first. */
function SilentMe() {
  const c = usePalette();
  return (
    <Card testID="silent-me" style={{ gap: space.sm, borderColor: c.warn }}>
      <Body>{tok.silentMe}</Body>
      <Muted>{tok.silentMeBody}</Muted>
      <PushPrompt text={tpush.offToday} bare />
      <Button compact variant="soft" icon="notifications-outline" label={tok.silentFix} onPress={() => router.push('/settings/push' as Href)} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
