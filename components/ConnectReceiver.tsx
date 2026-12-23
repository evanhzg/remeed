import { useState } from 'react';
import { View } from 'react-native';
import { BigCode, BlockedCard, Countdown, ORIGIN, Over, Problem, Scopes, StepTitle, TagCard } from '@/components/ConnectBits';
import { JoinDone } from '@/components/JoinDone';
import { QrCode } from '@/components/QrCode';
import { Body, Button, Card, Mono, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { type Available, connectLink, type ConnectRequest } from '@/lib/connect';
import { acceptRequest, blockSender, endRequest, startAvailable, stopAvailable } from '@/lib/connectApi';
import { tcn } from '@/lib/connectText';
import { qrMatrix } from '@/lib/qr';
import { askPlace, canPlace, type Connect, recall, remember } from '@/lib/useConnect';

/** "On partage avec moi": available, then someone asks, then the code to read out. */
export function ConnectReceiver({ connect, me, request, available }: { connect: Connect; me: string; request?: ConnectRequest; available?: Available }) {
  const { run, busy, error, putAway } = connect;
  const start = () => {
    putAway();
    void run(() => startAvailable());
  };
  if (available) return <Waiting connect={connect} available={available} />;
  if (request?.state === 'asked' || request?.state === 'accepted') return <Answer connect={connect} request={request} />;
  if (request?.state === 'done' && request.person)
    return (
      <>
        <StepTitle>{tcn.done}</StepTitle>
        <JoinDone joined={{ owner_id: request.person, owner_name: request.name, role: request.role, scopes: request.scopes }} me={me} />
      </>
    );
  if (request) return <Over hint={tcn.overReceiver} onAgain={start} />;
  return (
    <>
      <Card style={{ gap: space.md }}>
        <Body>{tcn.readyHint}</Body>
        <Button icon="radio-outline" label={tcn.ready} disabled={busy} onPress={start} />
        {error === 'open' || error === 'name' || error === 'server' ? <Problem text={tcn.errors[error]} /> : null}
      </Card>
      <TagCard connect={connect} />
      <BlockedCard />
    </>
  );
}

function Waiting({ connect, available }: { connect: Connect; available: Available }) {
  const { run, busy, error, at, state } = connect;
  const [note, setNote] = useState('');
  const [placing, setPlacing] = useState(false);
  const matrix = qrMatrix(connectLink(ORIGIN, available.token));
  const nearby = async () => {
    setNote('');
    setPlacing(true);
    const place = await askPlace();
    setPlacing(false);
    if (typeof place === 'string') return setNote(tcn.place[place]);
    await run(() => startAvailable(place));
  };
  return (
    <Card testID="connect-available" style={{ gap: space.md }}>
      <StepTitle>{tcn.available}</StepTitle>
      <Countdown left={available.left} at={at} />
      <Body>{tcn.scanMe}</Body>
      {matrix ? <QrCode matrix={matrix} size={240} label={tcn.qr} /> : null}
      {state?.tag ? (
        <View style={{ gap: space.xs }}>
          <Muted>{tcn.orTag}</Muted>
          <Mono selectable style={{ fontSize: 24, lineHeight: 32 }}>
            @{state.tag}
          </Mono>
        </View>
      ) : null}
      {available.near ? (
        <Body role="status">{tcn.nearOn}</Body>
      ) : canPlace() ? (
        <>
          <Button variant="soft" icon="location-outline" label={tcn.near} disabled={busy || placing} onPress={() => void nearby()} />
          <Muted style={{ fontSize: 13 }}>{tcn.nearHint}</Muted>
        </>
      ) : null}
      {note ? <Muted role="alert">{note}</Muted> : null}
      <Button variant="outline" icon="stop-circle-outline" label={tcn.stop} disabled={busy} onPress={() => void run(stopAvailable)} />
      {error ? <Problem text={tcn.errors[error]} /> : null}
    </Card>
  );
}

function Answer({ connect, request }: { connect: Connect; request: ConnectRequest }) {
  const { run, busy, error, at } = connect;
  const name = request.name || tcn.someone;
  // The code comes once; it is kept for a reload of this page, and nowhere else.
  const [code, setCode] = useState(() => {
    const [id, kept] = (recall('code') ?? '').split(':');
    return id === request.id ? kept : '';
  });
  const accept = async () => {
    const r = await run(() => acceptRequest(request.id));
    if (!r?.code) return;
    remember('code', `${request.id}:${r.code}`);
    setCode(r.code);
  };
  if (request.state === 'accepted')
    return (
      <Card style={{ gap: space.md }}>
        <StepTitle>{tcn.code(name)}</StepTitle>
        {code ? (
          <BigCode code={code} />
        ) : (
          <>
            <Muted>{tcn.newCodeHint}</Muted>
            <Button icon="key-outline" label={tcn.newCode} disabled={busy} onPress={() => void accept()} />
          </>
        )}
        <Countdown left={request.left} at={at} />
        <Muted>{tcn.codeHint}</Muted>
        <Button variant="outline" label={tcn.cancel} disabled={busy} onPress={() => void run(() => endRequest(request.id))} />
        {error ? <Problem text={tcn.errors[error]} /> : null}
      </Card>
    );
  return (
    <Card testID="connect-asked" style={{ gap: space.md }}>
      <StepTitle>{tcn.asks(name)}</StepTitle>
      <Body>{tcn.sure}</Body>
      <Scopes request={request} title={tcn.willSee} />
      <Muted>{request.role === 'editor' ? tcn.canAdd : tcn.viewOnly}</Muted>
      <Countdown left={request.left} at={at} />
      <Button icon="checkmark" label={tcn.accept} disabled={busy} onPress={() => void accept()} />
      <Button variant="outline" icon="close" label={tcn.refuse} disabled={busy} onPress={() => void run(() => endRequest(request.id))} />
      <Button
        variant="ghost"
        icon="ban-outline"
        label={tcn.block}
        disabled={busy}
        onPress={() => {
          if (window.confirm(tcn.blockConfirm(name))) void run(() => blockSender(request.id));
        }}
      />
      {error ? <Problem text={tcn.errors[error]} /> : null}
    </Card>
  );
}
