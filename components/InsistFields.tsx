import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Button, Eyebrow, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { myCircle, type Person, useMe } from '@/lib/circleApi';
import { ALERT_CHOICES, scopeOf } from '@/lib/insist';
import { tin } from '@/lib/insistText';
import { tna } from '@/lib/nativeText';
import type { ReminderKind } from '@/lib/reminders';

type Props = {
  kind: ReminderKind;
  /** False for what stays between the person and the app. */
  canTell: boolean;
  insist: boolean;
  onInsist: (v: boolean) => void;
  alert: string[];
  onAlert: (ids: string[]) => void;
  /** Minutes without an answer before they are told. */
  after: number;
  onAfter: (minutes: number) => void;
};

/** In a reminder with a set time: ring again until it is done, and who to tell if it stays undone. */
export function InsistFields({ kind, canTell, insist, onInsist, alert, onAlert, after, onAfter }: Props) {
  const me = useMe();
  const [people, setPeople] = useState<Person[] | null>(null);
  const id = me?.id;
  useEffect(() => {
    if (!id || !insist || !canTell) return;
    let alive = true;
    myCircle(id).then((p) => alive && setPeople(p), () => undefined);
    return () => {
      alive = false;
    };
  }, [id, insist, canTell]);
  const can = (people ?? []).filter((p) => p.scopes.includes(scopeOf({ kind })));

  return (
    <View testID="insist" style={{ gap: space.sm }}>
      <Eyebrow>{tin.title}</Eyebrow>
      <View style={{ alignItems: 'flex-start' }}>
        <Chip label={tin.insist} on={insist} onPress={() => onInsist(!insist)} />
      </View>
      <Muted style={{ fontSize: 13 }}>{me === null ? (Platform.OS === 'web' ? tin.signIn : tna.tellSignIn) : tin.insistHint}</Muted>
      {insist && canTell && people ? (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Eyebrow>{tin.tell}</Eyebrow>
          {can.length ? (
            <>
              <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
                {can.map((p) => (
                  <Chip
                    key={p.member_id}
                    label={p.name || '?'}
                    on={alert.includes(p.member_id)}
                    onPress={() => onAlert(alert.includes(p.member_id) ? alert.filter((x) => x !== p.member_id) : [...alert, p.member_id])}
                  />
                ))}
              </Row>
              {can.some((p) => alert.includes(p.member_id)) ? (
                <View testID="alert-after" style={{ gap: space.sm }}>
                  <Muted>{tin.tellAfter}</Muted>
                  <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
                    {ALERT_CHOICES.map((m) => (
                      <Chip key={m} label={tin.span(m)} on={after === m} onPress={() => onAfter(m)} />
                    ))}
                  </Row>
                </View>
              ) : null}
              <Muted style={{ fontSize: 13 }}>{tin.tellHint(tin.span(after))}</Muted>
            </>
          ) : (
            <>
              <Muted style={{ fontSize: 13 }}>{tin.nobody}</Muted>
              <Button compact variant="soft" icon="people-outline" label={tin.circle} onPress={() => router.push('/circle' as Href)} style={{ alignSelf: 'flex-start' }} />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}
