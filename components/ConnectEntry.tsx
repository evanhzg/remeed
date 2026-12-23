import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { useMe } from '@/lib/circleApi';
import { isWaiting } from '@/lib/connect';
import { connectState } from '@/lib/connectApi';
import { tcn } from '@/lib/connectText';

/**
 * The way to the instant connection (app/connect.tsx), to put anywhere: it needs nothing, and shows
 * nothing signed out, offline, or while the server doesn't have it yet.
 */
export function ConnectEntry() {
  const me = useMe()?.id;
  const [known, setKnown] = useState<'yes' | 'waiting' | null>(null);
  useEffect(() => {
    if (!me) return setKnown(null);
    let alive = true;
    connectState().then(({ state }) => alive && setKnown(isWaiting(state) ? 'waiting' : 'yes'), () => alive && setKnown(null));
    return () => {
      alive = false;
    };
  }, [me]);
  if (!known) return null;
  return (
    <View testID="connect-entry" style={{ gap: space.xs }}>
      <Button variant="soft" icon="qr-code-outline" label={known === 'waiting' ? tcn.resume : tcn.entry} onPress={() => router.push('/connect' as Href)} />
      <Muted style={{ fontSize: 13 }}>{tcn.entryHint}</Muted>
    </View>
  );
}
