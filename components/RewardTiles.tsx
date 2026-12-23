import { type Href, router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { DesignName } from '@/components/DesignName';
import { MeedMark } from '@/components/MeedMark';
import { Body, Card, Muted, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { useDesign } from '@/lib/designStore';
import { t, tmenu } from '@/lib/i18n';
import { useBalance, useCanSpend } from '@/lib/meedsStore';

/** Meeds (with the plan) and "remeed design", side by side at the top of Réglages: two taps from any tab. */
export function RewardTiles() {
  const c = usePalette();
  const n = useBalance();
  const plan = useDesign();
  const spend = useCanSpend();
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      {plan ? <Tile testID="settings-meeds" href="/meeds" icon={<MeedMark size={24} />} name={t.meeds.count(n)} title={t.meeds.count(n)} note={spend ? tmenu.toSpend : tmenu.earned} color={spend ? c.accentText : undefined} /> : null}
      <Tile testID="settings-design" href="/design" icon={<BrandMark size={26} design />} name="remeed design" title={<DesignName>remeed design</DesignName>} wide note={plan ? tmenu.designOn : tmenu.designOff} />
    </View>
  );
}

function Tile({ testID, href, icon, name, title, note, color, wide }: { testID: string; href: string; icon: ReactNode; name: string; title: ReactNode; note: string; color?: string; /** Room for the longer name on a small phone. */ wide?: boolean }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${name}, ${note}`} onPress={() => router.push(href as Href)} style={{ flex: wide ? 1.15 : 1 }}>
      {({ pressed }) => (
        <Card testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, backgroundColor: pressed ? c.accentSoft : c.surface }}>
          {icon}
          <View style={{ flex: 1 }}>
            <Body numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 15 }}>{title}</Body>
            <Muted numberOfLines={1} style={{ fontSize: 13, color: color ?? c.muted }}>{note}</Muted>
          </View>
        </Card>
      )}
    </Pressable>
  );
}
