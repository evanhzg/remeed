// What the pages of Meed Tutors and Meedlings share (docs/TUTORS.md): the help lines, a code to show, the way in.
import { type Href, router } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { callNumber } from '@/components/CrisisLines';
import { QrCode } from '@/components/QrCode';
import { Body, Button, Card, Eyebrow, Field, H2, Icon, type IconName, Mono, Muted, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { isFr } from '@/lib/i18n';
import { qrMatrix } from '@/lib/qr';
import { type Answer, cancelCode, codeState, confirmCode, type Made, refused, useTutors, useTutorsOpen } from '@/lib/tutorApi';
import { newsLine } from '@/lib/tutorPush';
import { codeLink, concerned, digitsOf, minutesLeft, type News, showCode, type Tutors } from '@/lib/tutors';
import { agreed, ownAnswer, ownNews, ttu, whyNot } from '@/lib/tutorText';

const ORIGIN = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://remeed.fr';

export const nameOf = (n: string | null | undefined) => n || ttu.someone;

/** Who answers right now, for a child. Works offline: the phone places the call. */
export function HelpLines() {
  return (
    <Card testID="help-lines" style={{ gap: space.md }}>
      <Eyebrow>{ttu.help}</Eyebrow>
      <Body>{ttu.helpUnsafe}</Body>
      {ttu.helpLines.map((l, i) => (
        <View key={l.tel} style={{ gap: 4 }}>
          <Button variant={i === 0 ? 'primary' : 'soft'} icon="call" label={ttu.call(l.name)} onPress={() => callNumber(l.tel)} />
          <Muted style={{ fontSize: 13 }}>{l.hint}</Muted>
        </View>
      ))}
    </Card>
  );
}

/** A short list under a title, each line with its icon. */
export function Points({ title, icon, lines }: { title: string; icon: IconName; lines: string[] }) {
  const c = usePalette();
  return (
    <View style={{ gap: space.xs }}>
      <Body accessibilityRole="header" style={{ fontFamily: font.textSemi }}>
        {title}
      </Body>
      {lines.map((l) => (
        <Row key={l} style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 2 }}>
            <Icon name={icon} size={18} color={c.accentText} />
          </View>
          <Body style={{ flex: 1 }}>{l}</Body>
        </Row>
      ))}
    </View>
  );
}

export function Checkbox({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (on: boolean) => void; disabled?: boolean }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={label} disabled={disabled} onPress={() => onChange(!on)} style={{ flexDirection: 'row', gap: space.md, minHeight: size.tap, alignItems: 'flex-start' }}>
      <Icon name={on ? 'checkbox' : 'square-outline'} size={26} color={on ? c.accentText : c.ink2} />
      <Body style={{ flex: 1 }}>{label}</Body>
    </Pressable>
  );
}

/** A refusal, in words, read out when it appears. */
export function Problem({ code }: { code: string }) {
  const c = usePalette();
  return code ? (
    <Muted role="alert" testID="tutor-problem" style={{ color: c.danger }}>
      {whyNot(code)}
    </Muted>
  ) : null;
}

/** One thing at a time, and what the server refused. `run` answers what was obtained, or null. */
export function useAsk() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const run = async <T extends object>(call: () => Promise<Answer<T>>): Promise<T | null> => {
    setBusy(true);
    setProblem('');
    const got = await call().catch(() => ({ error: 'server' }));
    setBusy(false);
    if (!refused(got)) return got as T;
    setProblem(got.error);
    return null;
  };
  return { busy, problem, setProblem, run };
}

const POLL_MS = 3000;

/** Asks again and again while the page is in front; stops with the page. */
export function usePoll(on: boolean, ask: () => Promise<void>) {
  const latest = useRef(ask);
  latest.current = ask;
  useEffect(() => {
    if (!on) return;
    let going = false;
    const id = setInterval(() => {
      if (going || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) return;
      going = true;
      void latest.current().finally(() => (going = false));
    }, POLL_MS);
    return () => clearInterval(id);
  }, [on]);
}

/**
 * A code for the other phone, as a square to scan and as 10 characters. Then, when a person has to say yes
 * there, the 6 digits they read out. Leaving the page kills the code.
 */
export function CodeShown({ made, renew, how, onDone }: { made: Made; renew: () => Promise<Answer<Made>>; how: string[]; onDone: (r: { name: string | null; minor: string | null }) => void }) {
  const c = usePalette();
  const [code, setCode] = useState(made);
  const [now, setNow] = useState(() => Date.now());
  const [state, setState] = useState<'waiting' | 'taken' | 'over'>('waiting');
  const [name, setName] = useState('');
  const [typed, setTyped] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const { busy, problem, setProblem, run } = useAsk();
  const done = useRef(false);
  const id = code.id;
  useEffect(() => () => void (done.current || cancelCode(id)), [id]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);
  const finish = (r: { name: string | null; minor: string | null }) => {
    if (done.current) return;
    done.current = true;
    onDone(r);
  };
  usePoll(state !== 'over', async () => {
    const s = await codeState(id);
    if (refused(s) || done.current) return;
    if (s.status === 'done') return finish(s);
    setName(s.name ?? '');
    setState(s.status);
  });

  const confirm = async () => {
    setLeft(null);
    setProblem('');
    const got = await confirmCode(id, digitsOf(typed));
    if (!refused(got)) return finish({ name, minor: got.minor });
    if (got.error === 'wrong') {
      const n = (got as { left?: number }).left ?? 0;
      setTyped('');
      setLeft(n);
      if (!n) setState('over');
    } else if (got.error === 'expired') setState('over');
    else setProblem(got.error);
  };

  if (state === 'over')
    return (
      <Card testID="code-over" style={{ gap: space.md }}>
        <Body>{left === 0 ? ttu.wrong(0) : ttu.codeOver}</Body>
        <Problem code={problem} />
        <Button
          icon="refresh"
          label={ttu.newCode}
          disabled={busy}
          onPress={async () => {
            const next = await run(renew);
            if (!next) return;
            setCode(next);
            setNow(Date.now());
            setLeft(null);
            setTyped('');
            setState('waiting');
          }}
        />
      </Card>
    );

  if (state === 'taken')
    return (
      <Card testID="code-taken" style={{ gap: space.md }}>
        <Body role="status">{ttu.taken(nameOf(name))}</Body>
        <Field label={ttu.digits} value={typed} onChangeText={(v) => setTyped(digitsOf(v))} inputMode="numeric" keyboardType="number-pad" autoComplete="off" autoFocus onSubmitEditing={() => typed.length === 6 && void confirm()} style={{ fontFamily: font.monoMedium, fontSize: 24, letterSpacing: 4 }} />
        {left !== null ? <Muted role="alert" style={{ color: c.danger }}>{ttu.wrong(left)}</Muted> : null}
        <Problem code={problem} />
        <Button icon="checkmark" label={ttu.confirm} disabled={typed.length !== 6 || busy} onPress={() => void confirm()} />
      </Card>
    );

  const matrix = qrMatrix(codeLink(ORIGIN, code.code));
  const minutes = minutesLeft(code.expires_at, now);
  return (
    <Card testID="code-shown" style={{ gap: space.md }}>
      {how.map((l) => (
        <Body key={l}>{l}</Body>
      ))}
      {matrix ? <QrCode matrix={matrix} size={240} label={ttu.qr} /> : null}
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Muted>{ttu.orType}</Muted>
        <Mono testID="code-text" selectable style={{ fontSize: 26, letterSpacing: 2 }}>
          {showCode(code.code)}
        </Mono>
      </View>
      <Muted style={{ textAlign: 'center' }}>{minutes ? `${ttu.codeOnce(minutes)} ${ttu.codeSecret}` : ttu.codeOver}</Muted>
      <Muted role="status" style={{ textAlign: 'center' }}>
        {ttu.waiting}
      </Muted>
    </Card>
  );
}

/* ---------- What happened ---------- */

export function newsText(n: News, me: string): string {
  if (n.minorId === me) return n.actorId === me && (n.kind === 'consent_yes' || n.kind === 'consent_no') ? ownAnswer(n.kind === 'consent_yes') : newsLine({ ...n, mine: true }, isFr ? 'fr' : 'en');
  const own = n.actorId === me ? ownNews[n.kind] : undefined;
  return own ? own(n.minor || ttu.yourChild) : newsLine({ ...n, mine: false }, isFr ? 'fr' : 'en');
}

export function NewsCard({ news, me }: { news: News[]; me: string }) {
  if (!news.length) return null;
  return (
    <Card testID="tutor-news" style={{ gap: space.md }}>
      <Eyebrow>{ttu.news}</Eyebrow>
      {news.slice(0, 12).map((n) => (
        <View key={n.id} style={{ gap: 2 }}>
          <Body>{newsText(n, me)}</Body>
          <Muted style={{ fontSize: 13 }}>{ttu.on(n.at)}</Muted>
        </View>
      ))}
    </Card>
  );
}

/* ---------- The way in ---------- */

/** Réglages → Cercle and the circle's page. Nothing at all while closed, or not known. */
export function TutorsEntry() {
  const { state } = useTutors();
  if (!state?.open) return null;
  const { me, children } = state;
  const names = (l: { name: string }[]) => l.map((x) => nameOf(x.name)).join(', ');
  const [title, hint] = me
    ? me.band === 'adult'
      ? [ttu.entryAdult, ttu.entryAdultHint]
      : [ttu.entryMine, me.consent?.ownDue ? ttu.entryOwnDue : ttu.entryMineHint(names(me.tutors))]
    : children.length
      ? [ttu.entryChildren(names(children)), ttu.entryChildrenHint]
      : [ttu.entryNobody, ttu.entryNobodyHint];
  return (
    <>
      <Tile testID="tutors-entry" icon={me ? 'shield-checkmark-outline' : 'happy-outline'} title={title} hint={hint} onPress={() => router.push('/tutors' as Href)} />
      {me ? null : <HaveCode />}
    </>
  );
}

/** For the other phone: a code shown on someone's screen. */
export const HaveCode = () => <Button compact variant="ghost" icon="qr-code-outline" label={ttu.haveCode} onPress={() => router.push('/meedling' as Href)} style={{ alignSelf: 'flex-start' }} />;

/** Signed out, under the sign-in form: a child's new phone. Nothing while closed. */
export const CodeEntry = () => (useTutorsOpen() ? <HaveCode /> : null);

/** A big choice: one icon, a title, a sentence. */
export function Tile({ icon, title, hint, onPress, testID }: { icon: IconName; title: string; hint?: string; onPress: () => void; testID?: string }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint ? `${title}. ${hint}` : title} onPress={onPress}>
      {({ pressed }) => (
        <Card testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: pressed ? c.accentSoft : c.surface }}>
          <View style={{ width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft }}>
            <Icon name={icon} size={24} color={c.accentText} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Body style={{ fontFamily: font.textMedium }}>{title}</Body>
            {hint ? <Muted style={{ fontSize: 14 }}>{hint}</Muted> : null}
          </View>
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Card>
      )}
    </Pressable>
  );
}

/** Loading, out of reach, or what was last known. */
export function TutorsStatus({ state, failed, reload }: { state: Tutors | undefined; failed: boolean; reload: () => Promise<void> }): ReactNode {
  const c = usePalette();
  const again = useCallback(() => void reload(), [reload]);
  if (!failed) return state ? null : <Muted accessibilityRole="progressbar">{ttu.loading}</Muted>;
  return (
    <Card role="alert" testID="tutors-offline" style={{ gap: space.sm }}>
      <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Icon name="cloud-offline-outline" size={22} color={c.warn} />
        <Body style={{ flex: 1 }}>{concerned(state) ? ttu.offline : ttu.unreachable}</Body>
      </Row>
      <Button compact variant="soft" icon="refresh" label={ttu.retry} onPress={again} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

/** The heading of a step or of a page. */
export const Title = ({ children }: { children: ReactNode }) => (
  <H2 accessibilityRole="header" style={{ textAlign: 'center' }}>
    {children}
  </H2>
);

/** What a tutor agrees to for a child under 15: the same content as the usual consent, said about the child. */
export function StorageTerms({ child }: { child: string }) {
  return (
    <Card testID="storage-terms" style={{ gap: space.lg }}>
      {agreed.storage(child).map((s) => (
        <View key={s.title} style={{ gap: space.xs }}>
          <Body accessibilityRole="header" style={{ fontFamily: font.textMedium }}>
            {s.title}
          </Body>
          {s.lines.map((l) => (
            <Muted key={l}>{l}</Muted>
          ))}
        </View>
      ))}
    </Card>
  );
}

/** On a person's page in the circle: they are my tutor, or a child of mine, and where that is managed. */
export function TutorTie({ tie, id }: { tie: 'tutor' | 'child'; id: string }) {
  return (
    <Tile testID="tutor-tie" icon="shield-checkmark-outline" title={tie === 'tutor' ? ttu.isTutor : ttu.isChild} hint={tie === 'tutor' ? ttu.seeTutors : ttu.manage} onPress={() => router.push((tie === 'tutor' ? '/tutors' : `/tutors/child?id=${id}`) as Href)} />
  );
}
