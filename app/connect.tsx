import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Announce, NameFirst } from '@/components/ConnectBits';
import { ConnectReceiver } from '@/components/ConnectReceiver';
import { ConnectSender } from '@/components/ConnectSender';
import { SignInFirst } from '@/components/SignInFirst';
import { Body, Button, Card, goBack, Muted, PageHeader, Screen } from '@/components/ui';
import { space } from '@/constants/theme';
import { myName, useMe } from '@/lib/circleApi';
import { isToken, type Side, type Step, stepOf } from '@/lib/connect';
import { tcn } from '@/lib/connectText';
import { colon } from '@/lib/i18n';
import { codeOf, useConnect } from '@/lib/useConnect';

/** Two people side by side or on the phone: one makes themselves available, the other finds them and shares (docs/SHARING.md). */
export default function ConnectPage() {
  const me = useMe();
  return (
    <Screen>
      <PageHeader back title={tcn.title} onClose={() => goBack('/circle' as Href)} />
      {me === null ? (
        <Card style={{ gap: space.md }}>
          <SignInFirst text={tcn.signInFirst} />
        </Card>
      ) : me ? (
        <Connection key={me.id} me={me.id} />
      ) : null}
    </Screen>
  );
}

/** What a screen reader says when the step changes. */
function spoken(step: Step): string {
  if (!step) return '';
  if ('available' in step) return tcn.available;
  const { side, request } = step;
  const name = request.name || tcn.someone;
  if (request.state === 'done') return tcn.done;
  if (request.state === 'ended') return `${tcn.over}. ${side === 'sender' ? tcn.overSender : tcn.overReceiver}`;
  if (side === 'receiver') return request.state === 'asked' ? tcn.asks(name) : [tcn.code(name), [...codeOf(request.id)].join(' ')].filter(Boolean).join(`${colon} `);
  return request.state === 'asked' ? tcn.asked(name) : `${tcn.accepted(name)}. ${tcn.typeCode}`;
}

function Connection({ me }: { me: string }) {
  const { with: scanned } = useLocalSearchParams<{ with?: string }>();
  const token = isToken(scanned) ? scanned : undefined;
  const connect = useConnect(me);
  const { state, lost, away } = connect;
  const [side, setSide] = useState<Side | null>(token ? 'sender' : null);
  // null: none yet. undefined: not known.
  const [name, setName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const ask = () => myName(me).then((n) => alive && setName(n || null), () => undefined);
    void ask();
    return () => {
      alive = false;
    };
    // Asked again once the connection is back.
  }, [me, lost]);

  if (state === null)
    return (
      <Card style={{ gap: space.md }}>
        <Body>{tcn.notYet}</Body>
        <Button variant="soft" icon="link-outline" label={tcn.toCircle} onPress={() => router.replace('/circle' as Href)} />
      </Card>
    );
  if (!state) return <Muted role="status">{lost ? tcn.lost : tcn.loading}</Muted>;

  const step = stepOf(state, away);
  const at = step?.side ?? side;
  const request = step && 'request' in step ? step.request : undefined;
  return (
    <>
      <Announce text={spoken(step)} />
      {lost ? (
        <Muted role="status" testID="connect-lost">
          {tcn.lost}
        </Muted>
      ) : null}
      {name === null && !step ? (
        <NameFirst me={me} onSaved={() => setName('ok')} />
      ) : at === 'receiver' ? (
        <ConnectReceiver connect={connect} me={me} request={request} available={step && 'available' in step ? step.available : undefined} />
      ) : at === 'sender' ? (
        <ConnectSender connect={connect} request={request} token={token} />
      ) : (
        <>
          <Card style={{ gap: space.sm }}>
            <Button icon="share-social-outline" label={tcn.send} onPress={() => setSide('sender')} />
            <Muted>{tcn.sendHint}</Muted>
          </Card>
          <Card style={{ gap: space.sm }}>
            <Button icon="radio-outline" label={tcn.receive} onPress={() => setSide('receiver')} />
            <Muted>{tcn.receiveHint}</Muted>
          </Card>
        </>
      )}
      {!step && side ? <Button variant="ghost" icon="swap-horizontal-outline" label={tcn.change} onPress={() => (connect.setError(''), setSide(null))} style={{ alignSelf: 'flex-start' }} /> : null}
    </>
  );
}
