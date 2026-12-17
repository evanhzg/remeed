import { Linking, View } from 'react-native';
import { openUrl } from '@/components/Reminders';
import { Button, Card, Eyebrow, Muted } from '@/components/ui';
import { space } from '@/constants/theme';
import { ELSEWHERE_URL, LINES, tca } from '@/lib/careText';

export const callNumber = (tel: string) => void Linking.openURL(`tel:${tel}`).catch(() => undefined);

/** Who answers right now, one tap away. Works offline: the phone places the call. */
export function CrisisLines() {
  return (
    <Card testID="crisis-lines" style={{ gap: space.md }}>
      <Eyebrow>{tca.callNow}</Eyebrow>
      {LINES.map((l, i) => (
        <View key={l.tel} style={{ gap: 4 }}>
          <Button variant={i === 0 ? 'primary' : 'soft'} icon="call" label={tca.call(l.name)} onPress={() => callNumber(l.tel)} />
          <Muted style={{ fontSize: 13 }}>{l.hint}</Muted>
        </View>
      ))}
      <Button compact variant="ghost" icon="globe-outline" label={tca.elsewhere} onPress={() => openUrl(ELSEWHERE_URL)} style={{ alignSelf: 'flex-start' }} />
      <Muted style={{ fontSize: 13 }}>{tca.notWatched}</Muted>
    </Card>
  );
}
