import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Body, Button, Card, Eyebrow } from '@/components/ui';
import { space } from '@/constants/theme';
import { canWrite, type Share } from '@/lib/circle';
import { tcw } from '@/lib/circleWelcomeText';

/** First visits to someone's space: what can be tapped. Put away once, for that person, on this device. */
export function CircleHint({ owner, name, share }: { owner: string; name: string; share: Share }) {
  const key = `circle-hint:${owner}`;
  const [show, setShow] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(key).then((v) => setShow(!v), () => undefined);
  }, [key]);
  if (!show) return null;
  const lines = [
    canWrite(share, 'reminder') && tcw.hintDone,
    canWrite(share, 'item') && tcw.hintStock,
    canWrite(share, 'listItem') && tcw.hintLists,
    canWrite(share, 'step') && tcw.hintGoals,
    share.scopes.some((s) => s !== 'diabetes') ? tcw.hintTalk(name) : tcw.hintRead,
  ].filter((l): l is string => !!l);
  return (
    <Card testID="circle-hint" style={{ gap: space.sm }}>
      <Eyebrow>{tcw.hintTitle}</Eyebrow>
      {lines.map((l) => (
        <Body key={l}>{l}</Body>
      ))}
      <Button
        compact
        variant="soft"
        icon="checkmark"
        label={tcw.gotIt}
        style={{ alignSelf: 'flex-start' }}
        onPress={() => {
          setShow(false);
          void AsyncStorage.setItem(key, '1');
        }}
      />
    </Card>
  );
}
