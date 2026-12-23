import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Disc, Grid } from '@/components/Tinted';
import { Body, Button, Eyebrow, Icon, Mono, Muted, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import type { Accent } from '@/lib/goals';
import { tfl } from '@/lib/flowText';
import { t } from '@/lib/i18n';
import { tplan } from '@/lib/planText';
import { tintOf } from '@/lib/tint';

export type Suggestion = { key: string; title: string; hint: string; icon: string; accent: Accent; add: () => void; hide: () => void };

const FIRST = 4;

/** What could be useful, as coloured cards side by side: one tap turns it on, × puts it away. */
export function Suggestions({ list }: { list: Suggestion[] }) {
  const [all, setAll] = useState(false);
  // One left over is shown rather than hidden behind a tap (as Fold does).
  const cut = list.length > FIRST + 1;
  return (
    <View testID="suggestions" style={{ gap: space.sm }}>
      <Eyebrow>{t.suggestions}</Eyebrow>
      <Muted style={{ fontSize: 13 }}>{tplan.suggestHint}</Muted>
      <Grid>{(cut && !all ? list.slice(0, FIRST) : list).map((s) => <SuggestionCard key={s.key} s={s} />)}</Grid>
      {cut ? <Button compact variant="ghost" icon={all ? 'chevron-up' : 'chevron-down'} label={all ? tfl.less : tfl.others(list.length - FIRST)} aria-expanded={all} onPress={() => setAll(!all)} style={{ alignSelf: 'center' }} /> : null}
    </View>
  );
}

function SuggestionCard({ s }: { s: Suggestion }) {
  const c = usePalette();
  const tint = tintOf(c, s.accent);
  return (
    <View testID="suggestion-card" style={{ flex: 1, minHeight: 158, borderRadius: 20, borderWidth: 1, borderColor: tint.line, backgroundColor: tint.soft, padding: space.md, gap: space.sm }}>
      <Disc icon={s.icon} accent={s.accent} size={38} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.hide} · ${s.title}`}
        onPress={s.hide}
        style={{ position: 'absolute', right: 2, top: 2, width: size.tap, height: size.tap, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="close" size={18} color={c.ink2} />
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Body numberOfLines={3} style={{ fontFamily: font.textMedium, fontSize: 15 }}>{s.title}</Body>
        {s.hint ? <Mono style={{ color: c.ink2, fontSize: 12 }}>{s.hint}</Mono> : null}
      </View>
      <Button compact variant="outline" icon="add" label={t.enable} accessibilityLabel={`${t.enable} · ${s.title}`} onPress={s.add} />
    </View>
  );
}
