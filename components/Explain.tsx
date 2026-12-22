import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Sheet } from '@/components/GoalsBits';
import { Body, Button, Eyebrow, Icon, Muted, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { explained, type ExplainId, texplain } from '@/lib/explain';

/** A figure's label with a small ⓘ: a tap opens what it means, its usual goal and its source. */
export function Explain({ id, children }: { id: ExplainId; children: React.ReactNode }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const e = explained(id);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={texplain.open(e.title)} onPress={() => setOpen(true)} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
        {children}
        <Icon name="information-circle-outline" size={15} color={c.muted} />
      </Pressable>
      <Sheet open={open} title={e.title} onClose={() => setOpen(false)} testID="explain">
        <View style={{ gap: space.md }}>
          <Body>{e.what}</Body>
          {e.target ? (
            <View style={{ gap: 4 }}>
              <Eyebrow>{texplain.target}</Eyebrow>
              <Body>{e.target}</Body>
            </View>
          ) : null}
          {e.source ? (
            <View style={{ gap: space.xs }}>
              <Eyebrow>{texplain.source}</Eyebrow>
              <Muted style={{ fontSize: 13 }}>{e.source.label}</Muted>
              <Button compact variant="soft" icon="open-outline" label={texplain.more} onPress={() => void Linking.openURL(e.source!.url)} style={{ alignSelf: 'flex-start' }} />
            </View>
          ) : null}
        </View>
      </Sheet>
    </>
  );
}
