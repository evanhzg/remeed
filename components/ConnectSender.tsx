import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RoleChips, ScopeChips } from '@/components/CircleCard';
import { CodeCamera } from '@/components/CodeCamera';
import { Countdown, Over, Problem, Scopes, StepTitle } from '@/components/ConnectBits';
import { ConsentFirst } from '@/components/Consent';
import { DesignLink } from '@/components/DesignLink';
import { Sheet } from '@/components/GoalsBits';
import { Body, Button, Card, Eyebrow, Field, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { type Role, type Scope, SCOPES } from '@/lib/circle';
import { type ConnectRequest, TAG_MAX, tokenIn, typedCode, typedTag, validTag } from '@/lib/connect';
import { askPerson, confirmCode, endRequest, findPeople, type Found } from '@/lib/connectApi';
import { tcn } from '@/lib/connectText';
import { tco } from '@/lib/consentText';
import { tde } from '@/lib/designText';
import { tcircle } from '@/lib/i18n';
import { useOnline } from '@/lib/sync';
import { askPlace, canPlace, type Connect } from '@/lib/useConnect';

/** "Je partage mon espace": what, with whom, then the code they read out. `token`: from the QR code that opened the page. */
export function ConnectSender({ connect, request, token }: { connect: Connect; request?: ConnectRequest; token?: string }) {
  const [tries, setTries] = useState<number | null>(null);
  if (request?.state === 'asked') return <Asked connect={connect} request={request} />;
  if (request?.state === 'accepted') return <Code connect={connect} request={request} tries={tries} onTries={setTries} />;
  if (request?.state === 'done') return <Done request={request} />;
  if (request) {
    const note = connect.error === 'full' ? tcn.errors.full : tries === 0 ? tcn.noTries : undefined;
    return <Over hint={tcn.overSender} note={note} onAgain={() => (setTries(null), connect.putAway())} />;
  }
  return <Search connect={connect} token={token} />;
}

type By = Parameters<typeof findPeople>[0];

function Search({ connect, token }: { connect: Connect; token?: string }) {
  const { run, busy, error, setError, putAway } = connect;
  const local = useOnline() === 'local';
  const diabetes = useHasDiabetes();
  const [role, setRole] = useState<Role>('viewer');
  const [scopes, setScopes] = useState<Scope[]>(['reminders']);
  const [tag, setTag] = useState('');
  const [scanning, setScanning] = useState(false);
  const [otherCode, setOtherCode] = useState(false);
  const [searching, setSearching] = useState(false);
  const [people, setPeople] = useState<Found[] | null>(null);
  const [note, setNote] = useState('');

  const clear = useCallback(() => {
    setPeople(null);
    setNote('');
    setError('');
  }, [setError]);
  const find = useCallback(
    async (by: () => Promise<By | string>) => {
      clear();
      setSearching(true);
      try {
        const what = await by();
        if (typeof what === 'string') return setNote(what);
        const r = await findPeople(what);
        if (r.error) setError(r.error);
        else setPeople(r.people);
      } catch {
        setError('server');
      } finally {
        setSearching(false);
      }
    },
    [clear, setError],
  );
  // Opened by the phone's own camera: the person is looked for at once, what to share still to be checked.
  useEffect(() => {
    if (token && !local) void find(async () => ({ token }));
  }, [token, local, find]);

  if (local) {
    return (
      <Card style={{ gap: space.md }}>
        <ConsentFirst text={tco.needShare} />
      </Card>
    );
  }
  const scanned = (data: string) => {
    const t = tokenIn(data);
    setOtherCode(!t);
    if (!t) return;
    setScanning(false);
    void find(async () => ({ token: t }));
  };
  const around = () =>
    void find(async () => {
      const place = await askPlace();
      return typeof place === 'string' ? tcn.place[place] : place;
    });
  const byTag = () => validTag(tag) && void find(async () => ({ tag }));
  const ask = async (p: Found) => {
    putAway();
    const r = await run(() => askPerson(p.token, role, scopes));
    if (r?.error === 'gone' || r?.error === 'already') setPeople(null);
  };
  return (
    <>
      <Card style={{ gap: space.md }}>
        <Eyebrow>{tcn.what}</Eyebrow>
        <Body>{tcircle.role}</Body>
        <RoleChips value={role} onChange={setRole} />
        {role === 'editor' && <Muted style={{ fontSize: 13 }}>{tcircle.editorHint}</Muted>}
        <Body>{tcircle.whatShared}</Body>
        <ScopeChips value={scopes} onChange={setScopes} allowed={diabetes ? undefined : SCOPES.filter((s) => s !== 'diabetes')} />
        <Muted style={{ fontSize: 13 }}>{tcn.whatHint}</Muted>
      </Card>

      {people?.length ? (
        // Above the ways to search: at hand, and never under the tab bar.
        <Card testID="connect-found" style={{ gap: space.md }}>
          <Eyebrow>{tcn.found}</Eyebrow>
          {people.map((p) =>
            p.already ? (
              <Body key={p.token} role="status">
                {tcn.already(p.name)}
              </Body>
            ) : (
              <Button key={p.token} icon="person-add-outline" label={tcn.ask(p.name)} disabled={busy || !scopes.length} onPress={() => void ask(p)} />
            ),
          )}
        </Card>
      ) : null}

      <Card testID="connect-find" style={{ gap: space.md }}>
        <Eyebrow>{tcn.find}</Eyebrow>
        <Muted>{tcn.findHint}</Muted>
        <Button icon="qr-code-outline" label={tcn.scan} disabled={searching} onPress={() => (clear(), setOtherCode(false), setScanning(true))} />
        <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
          <Field label={tcn.tag} value={tag} onChangeText={(v) => setTag(typedTag(v))} maxLength={TAG_MAX + 1} autoCapitalize="none" autoCorrect={false} autoComplete="off" onSubmitEditing={byTag} />
          <Button variant="soft" icon="search" accessibilityLabel={tcn.search} disabled={searching || !validTag(tag)} onPress={byTag} />
        </Row>
        {canPlace() ? (
          <>
            <Button variant="soft" icon="location-outline" label={tcn.around} disabled={searching} onPress={around} />
            <Muted style={{ fontSize: 13 }}>{tcn.aroundHint}</Muted>
          </>
        ) : null}
        {searching ? <Muted role="status">{tcn.searching}</Muted> : null}
        {note ? <Muted role="alert">{note}</Muted> : null}
        {people?.length === 0 ? (
          <Body role="status" testID="connect-nobody">
            {tcn.nobody}
          </Body>
        ) : null}
        {error === 'full' ? <DesignLink text={tde.circleFull} /> : error === 'consent' ? <ConsentFirst text={tco.needShare} /> : error ? <Problem text={tcn.errors[error]} /> : null}
      </Card>

      <Sheet open={scanning} title={tcn.scan} onClose={() => setScanning(false)} testID="connect-scan">
        {scanning ? <CodeCamera types={['qr']} square onData={scanned} aim={tcn.scanAim} noCamera={tcn.noCamera} /> : null}
        {otherCode ? <Body role="status">{tcn.scanOther}</Body> : null}
      </Sheet>
    </>
  );
}

function Asked({ connect, request }: { connect: Connect; request: ConnectRequest }) {
  const { run, busy, error, at } = connect;
  return (
    <Card style={{ gap: space.md }}>
      <StepTitle>{tcn.asked(request.name || tcn.someone)}</StepTitle>
      <Body>{tcn.askedHint}</Body>
      <Countdown left={request.left} at={at} />
      <Button variant="outline" label={tcn.cancel} disabled={busy} onPress={() => void run(() => endRequest(request.id))} />
      {error ? <Problem text={tcn.errors[error]} /> : null}
    </Card>
  );
}

function Code({ connect, request, tries, onTries }: { connect: Connect; request: ConnectRequest; tries: number | null; onTries: (n: number) => void }) {
  const { run, busy, error, at } = connect;
  const [code, setCode] = useState('');
  const field = useRef<{ focus: () => void } | null>(null);
  const go = async () => {
    if (code.length !== 6) return;
    const r = await run(() => confirmCode(request.id, code));
    if (r?.error !== 'wrong') return;
    onTries(r.tries ?? 0);
    setCode('');
    field.current?.focus();
  };
  return (
    <Card style={{ gap: space.md }}>
      <StepTitle>{tcn.accepted(request.name || tcn.someone)}</StepTitle>
      <Body>{tcn.typeCode}</Body>
      <Row>
        <Field
          ref={field as never}
          label={tcn.codeField}
          value={code}
          onChangeText={(v) => setCode(typedCode(v))}
          inputMode="numeric"
          keyboardType="number-pad"
          autoComplete="off"
          autoFocus
          onSubmitEditing={() => !busy && void go()}
          style={{ fontSize: 32, height: 68, letterSpacing: 8, textAlign: 'center' }}
        />
      </Row>
      <Button icon="link-outline" label={tcn.confirm} disabled={busy || code.length !== 6} onPress={() => void go()} />
      {tries ? <Problem text={tcn.wrong(tries)} /> : error ? <Problem text={tcn.errors[error]} /> : null}
      <Countdown left={request.left} at={at} />
      <Button variant="outline" label={tcn.cancel} disabled={busy} onPress={() => void run(() => endRequest(request.id))} />
    </Card>
  );
}

function Done({ request }: { request: ConnectRequest }) {
  return (
    <Card testID="connect-done" style={{ gap: space.md }}>
      <StepTitle>{tcn.done}</StepTitle>
      <Scopes request={request} title={tcn.doneSender(request.name || tcn.someone)} />
      <Button icon="people-outline" label={tcn.seeCircle} onPress={() => router.replace('/settings/circle' as Href)} />
    </Card>
  );
}
