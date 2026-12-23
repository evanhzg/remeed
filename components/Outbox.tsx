// Messages that haven't left this device yet: in their discussion, and a word on Today when one can't.
import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Body, Button, Card, Icon, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { threadPath } from '@/lib/circle';
import { useMe } from '@/lib/circleApi';
import { dateLocale, tcircle } from '@/lib/i18n';
import type { Outgoing } from '@/lib/outbox';
import { keptPhoto } from '@/lib/outboxPhotos';
import { forgetOutgoing, resend, useOutbox } from '@/lib/outboxStore';
import { tob } from '@/lib/outboxText';
import { type Photo, photoUri } from '@/lib/photo';

export function OutgoingCard({ m }: { m: Outgoing }) {
  const c = usePalette();
  const [photo, setPhoto] = useState<Photo | null>(null);
  useEffect(() => {
    if (!m.photo) return;
    let alive = true;
    keptPhoto(m.id).then((p) => alive && setPhoto(p), () => undefined);
    return () => {
      alive = false;
    };
  }, [m.id, m.photo]);
  const refused = m.state === 'refused';
  return (
    <View testID="outgoing" style={{ alignSelf: 'flex-end', maxWidth: '92%' }}>
      <Card style={{ gap: space.xs, borderRadius: radius.lg, backgroundColor: c.accentSoft, ...(refused ? { borderColor: c.danger } : {}) }}>
        <Muted style={{ fontSize: 12 }}>
          {tcircle.you} · {new Date(m.at).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
        </Muted>
        {photo ? <Image source={{ uri: photoUri(photo) }} style={{ width: 240, maxWidth: '100%', borderRadius: radius.md, aspectRatio: photo.width / photo.height }} resizeMode="cover" /> : null}
        {m.body ? <Body>{m.body}</Body> : null}
        {m.state === 'waiting' ? (
          <Row style={{ gap: space.xs }} role="status">
            <Icon name="time-outline" size={14} color={c.muted} />
            <Muted style={{ fontSize: 12, flexShrink: 1 }}>{m.tries ? tob.waiting : tob.sending}</Muted>
          </Row>
        ) : null}
        {refused ? (
          <View role="alert" style={{ gap: space.xs }}>
            <Muted style={{ fontSize: 13, color: c.danger }}>
              {tob.notSent}. {tob.why[m.why ?? 'other']}
            </Muted>
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              <Button compact variant="soft" icon="refresh" label={tob.retry} onPress={() => resend(m.id)} />
              <Button compact variant="ghost" icon="trash-outline" label={tob.remove} onPress={() => forgetOutgoing([m.id])} />
            </Row>
          </View>
        ) : null}
      </Card>
    </View>
  );
}

/** Refused while its discussion was closed: said on Today, with the way to it. */
export function OutboxNotice() {
  const me = useMe();
  const list = useOutbox((s) => s.list);
  const refused = me ? list.filter((m) => m.me === me.id && m.state === 'refused') : [];
  if (!refused.length) return null;
  const first = refused[0];
  return (
    <Card testID="outbox-notice" style={{ gap: space.sm }}>
      <Body>{tob.notice(refused.length)}</Body>
      <Button compact variant="soft" icon="chatbubbles-outline" label={tob.see} onPress={() => router.push(threadPath(first.owner, first.thread) as Href)} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
