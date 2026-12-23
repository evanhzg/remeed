import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { dropped } from '@/components/Drop';
import { AskOk, CallPerson, EmergencyCalls, HelpCard, nameOf, Question, whyNot } from '@/components/Checkin';
import { ConsentFirst } from '@/components/Consent';
import { Chip } from '@/components/diabetes';
import { SignInFirst } from '@/components/SignInFirst';
import { Body, Button, Card, Eyebrow, Field, goBack, H2, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { type Checkin, helpToMe, NOTE_MAX, openToMe } from '@/lib/checkin';
import { reloadCheckins, setHelper, setMuted, tellOk, useCheckins, useCheckinWatch, useNow } from '@/lib/checkinApi';
import { listed, tok } from '@/lib/checkinText';
import { useMe } from '@/lib/circleApi';
import { useOnline } from '@/lib/sync';

export default dropped(AllWell);

/** "Tout va bien ?": answer, ask, say it, and who hears a call for help. `sending`, `failed`: opened by a notification's button (public/sw.js). */
function AllWell() {
  const me = useMe();
  const { sending } = useLocalSearchParams<{ sending?: string }>();
  const back = () => goBack('/circle' as Href);
  return (
    <Screen>
      <PageHeader back title={tok.title} onClose={back} />
      {me === null ? <SignInFirst text={tok.signIn} /> : null}
      {me ? <Signed me={me.id} /> : sending ? <EmergencyCalls /> : null}
    </Screen>
  );
}

function Signed({ me }: { me: string }) {
  const { failed, sending } = useLocalSearchParams<{ failed?: string; sending?: string }>();
  useCheckinWatch(me);
  const s = useCheckins();
  const now = useNow();
  // Mine: what I said, the last word first.
  const said = s.list.filter((c) => c.person_id === me && c.state).sort((a, b) => Date.parse(b.answered_at!) - Date.parse(a.answered_at!));
  const calling = said[0]?.state === 'help' && now - Date.parse(said[0].answered_at!) < 24 * 3_600_000 ? said : null;
  const open = openToMe(s.list, me);
  const waited = useWaited(!!sending && !calling);
  return (
    <>
      {sending && !calling ? <Sending unsure={waited} /> : null}
      {failed && (open.length || !s.ready) ? <Muted role="alert">{tok.notSent}</Muted> : null}
      {calling ? <Calling said={calling} /> : null}
      {helpToMe(s.list, me, now).map((h) => (
        <HelpCard key={h.id} h={h} />
      ))}
      {(sending && !calling && !waited ? [] : open).map((q) => (
        <Question key={q.id} q={q} />
      ))}
      {s.ready && !s.people.length ? (
        <Card style={{ gap: space.md }}>
          <Muted>{tok.nobody}</Muted>
          <Button variant="soft" icon="people-outline" label={tok.circle} onPress={() => router.push('/circle' as Href)} />
        </Card>
      ) : null}
      {s.ready && s.people.length ? (
        <>
          <Card testID="checkin-ask" style={{ gap: space.md }}>
            <Eyebrow>{tok.askTitle}</Eyebrow>
            {s.people.map((p) => (
              <AskOk key={p.id} me={me} id={p.id} name={p.name || tok.someone} />
            ))}
            <Muted style={{ fontSize: 13 }}>{tok.askHint}</Muted>
          </Card>
          <Tell />
          <Helpers me={me} />
          <Mutes me={me} />
        </>
      ) : null}
      {/* Nothing of the above shown: the numbers still are. */}
      {open.length || calling || sending ? null : <EmergencyCalls />}
    </>
  );
}

/** Time for the call for help to be confirmed; after that, we don't know. */
const SURE_MS = 4000;

/** true once the wait is over without an answer. Asks the server meanwhile: the button's message may come before this page listens. */
function useWaited(on: boolean) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!on) return;
    const again = setInterval(() => void reloadCheckins(), 1500);
    const end = setTimeout(() => setOver(true), SURE_MS);
    // Late but there: it is shown as sent.
    const stop = setTimeout(() => clearInterval(again), 60_000);
    return () => {
      clearInterval(again);
      clearTimeout(end);
      clearTimeout(stop);
    };
  }, [on]);
  return over;
}

/** Opened by "J'ai besoin d'aide" in a notification: the numbers at once, then whether it left. */
function Sending({ unsure }: { unsure: boolean }) {
  const c = usePalette();
  return (
    <Card testID="checkin-sending" style={{ gap: space.md, borderColor: c.danger }}>
      <H2>{tok.callFirst}</H2>
      <EmergencyCalls />
      <Body role={unsure ? 'alert' : 'status'}>{unsure ? tok.unsure : tok.sending}</Body>
    </Card>
  );
}

/** I asked for help: the numbers first, who it was sent to (never that it was seen), and saying that it is better. */
function Calling({ said }: { said: Checkin[] }) {
  const c = usePalette();
  const people = useCheckins((s) => s.people);
  const unreached = useCheckins((s) => s.unreached);
  // Whether a phone can ring is known a little after the sending.
  useEffect(() => {
    const t = setInterval(() => void reloadCheckins(), 15_000);
    return () => clearInterval(t);
  }, []);
  const at = Date.parse(said[0].answered_at!);
  // The same call for help, to each person it went to.
  const to = said.filter((x) => x.state === 'help' && at - Date.parse(x.answered_at!) < 60_000).map((x) => x.other_id);
  const away = to.filter((id) => unreached.includes(id));
  const [error, setError] = useState('');
  return (
    <Card testID="checkin-calling" style={{ gap: space.md, borderColor: c.danger }}>
      <H2>{tok.callFirst}</H2>
      <EmergencyCalls />
      {to.map((id) => (
        <Row key={id} style={{ justifyContent: 'space-between' }}>
          <Body style={{ flexShrink: 1 }}>{nameOf(people, id)}</Body>
          <CallPerson id={id} name={nameOf(people, id)} />
        </Row>
      ))}
      <Body role="status">{tok.helpSent(listed(to.map((id) => nameOf(people, id))))}</Body>
      {away.length ? (
        <Body testID="checkin-unreached" role="alert" style={{ color: c.danger }}>
          {tok.unreached(listed(away.map((id) => nameOf(people, id))))}
        </Body>
      ) : null}
      <Button variant="soft" icon="checkmark" label={tok.better} onPress={() => void tellOk(to, '').catch((e) => setError(whyNot(e)))} />
      {error ? <Muted role="alert" style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}

function Tell() {
  const c = usePalette();
  const people = useCheckins((s) => s.people);
  const local = useOnline() === 'local';
  const [to, setTo] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Card testID="checkin-tell" style={{ gap: space.md }}>
      <Eyebrow>{tok.tellTitle}</Eyebrow>
      <Muted>{tok.tellHint}</Muted>
      {local ? (
        <ConsentFirst text={tok.consent} />
      ) : (
        <>
          <People ids={people.map((p) => p.id)} on={to} onToggle={(id) => setTo(to.includes(id) ? to.filter((x) => x !== id) : [...to, id])} />
          {to.length ? <Field label={tok.note} value={note} onChangeText={setNote} maxLength={NOTE_MAX} /> : null}
          <Button
            icon="heart-outline"
            label={tok.tell}
            disabled={busy || !to.length}
            onPress={() => {
              setBusy(true);
              setDone(null);
              tellOk(to, note)
                .then(() => {
                  setDone({ ok: true, text: tok.told });
                  setTo([]);
                  setNote('');
                }, (e) => setDone({ ok: false, text: whyNot(e) }))
                .finally(() => setBusy(false));
            }}
          />
        </>
      )}
      {done ? <Muted role={done.ok ? 'status' : 'alert'} style={{ color: done.ok ? c.success : c.danger }}>{done.text}</Muted> : null}
    </Card>
  );
}

function People({ ids, on, onToggle }: { ids: string[]; on: string[]; onToggle: (id: string) => void }) {
  const people = useCheckins((s) => s.people);
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
      {ids.map((id) => (
        <Chip key={id} label={nameOf(people, id)} on={on.includes(id)} onPress={() => onToggle(id)} />
      ))}
    </Row>
  );
}

function Helpers({ me }: { me: string }) {
  const c = usePalette();
  const { people, helpers } = useCheckins();
  const local = useOnline() === 'local';
  const [error, setError] = useState('');
  const mine = people.filter((p) => p.mine).map((p) => p.id);
  if (!mine.length || local) return null;
  return (
    <Card testID="checkin-helpers" style={{ gap: space.md }}>
      <Eyebrow>{tok.helpTitle}</Eyebrow>
      <Muted>{tok.helpHint}</Muted>
      <People ids={mine} on={helpers} onToggle={(id) => void setHelper(me, id, !helpers.includes(id)).then(() => setError(''), (e) => setError(whyNot(e)))} />
      {error ? <Muted role="alert" style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}

function Mutes({ me }: { me: string }) {
  const c = usePalette();
  const { people, muted } = useCheckins();
  const [error, setError] = useState('');
  return (
    <Card testID="checkin-mutes" style={{ gap: space.sm }}>
      <H2>Notifications</H2>
      {people.map((p) => (
        <View key={p.id} style={{ alignItems: 'flex-start' }}>
          <Chip label={tok.mute(p.name || tok.someone)} on={!muted.includes(p.id)} onPress={() => void setMuted(me, p.id, !muted.includes(p.id)).then(() => setError(''), (e) => setError(whyNot(e)))} />
        </View>
      ))}
      <Muted style={{ fontSize: 13 }}>{tok.muteHint}</Muted>
      {error ? <Muted role="alert" style={{ color: c.danger }}>{error}</Muted> : null}
    </Card>
  );
}
