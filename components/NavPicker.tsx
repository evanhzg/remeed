import { Pressable, View } from 'react-native';
import { NAV_META } from '@/components/navMeta';
import { Body, Eyebrow, Icon, Muted, Mono, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { useHasDiabetes } from '@/lib/careStore';
import { tsu } from '@/lib/i18n';
import { NAV_IDS, type NavId, PRIORITY_TOPICS, setSlot, type Topic } from '@/lib/navPrefs';

/** Toggle chip: a label, an optional order badge. */
function Chip({ label, on, badge, icon, onPress }: { label: string; on: boolean; badge?: number; icon?: React.ComponentProps<typeof Icon>['name']; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={on}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: size.tap, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accentSoft : c.surface }}>
      {icon ? <Icon name={icon} size={18} color={on ? c.accentText : c.ink2} /> : null}
      <Body numberOfLines={1} style={{ fontFamily: on ? font.textMedium : font.text, fontSize: 15, color: on ? c.accentText : c.ink }}>{label}</Body>
      {badge ? <Mono style={{ fontSize: 13, color: c.accentText }}>{badge}</Mono> : null}
    </Pressable>
  );
}

/** What matters to the person, in the order they tap. */
export function TopicsPicker({ topics, onChange, diabetes }: { topics: Topic[]; onChange: (t: Topic[]) => void; /** Offer the diabetes topics? By default, when the person follows it. */ diabetes?: boolean }) {
  const followed = useHasDiabetes();
  const shown = PRIORITY_TOPICS.filter((k) => (diabetes ?? followed) || (k !== 'diabetes' && k !== 'meals') || topics.includes(k));
  return (
    <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
      {shown.map((k) => {
        const at = topics.indexOf(k);
        return <Chip key={k} label={tsu.topics[k]} on={at >= 0} badge={at >= 0 ? at + 1 : undefined} onPress={() => onChange(at >= 0 ? topics.filter((x) => x !== k) : [...topics, k])} />;
      })}
    </Row>
  );
}

/** Four places, each one a choice among the sections. */
export function NavPicker({ tabs, onChange }: { tabs: NavId[]; onChange: (tabs: NavId[]) => void }) {
  return (
    <View style={{ gap: space.lg }}>
      {tabs.map((current, slot) => (
        <View key={slot} style={{ gap: space.sm }} testID="nav-slot">
          <Eyebrow>{tsu.slot(slot + 1)}</Eyebrow>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {NAV_IDS.map((id) => (
              <Chip key={id} label={NAV_META[id].label} icon={current === id ? NAV_META[id].iconOn : NAV_META[id].icon} on={current === id} onPress={() => onChange(setSlot(tabs, slot, id))} />
            ))}
          </Row>
        </View>
      ))}
      <Muted style={{ fontSize: 13 }}>{tsu.navHint}</Muted>
    </View>
  );
}

/** The bar as it will look. */
export function BarPreview({ tabs }: { tabs: NavId[] }) {
  const c = usePalette();
  return (
    <Row style={{ justifyContent: 'space-around', padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
      {tabs.map((id) => (
        <View key={id} style={{ alignItems: 'center', gap: 4, flex: 1 }}>
          <Icon name={NAV_META[id].icon} size={22} color={c.ink2} />
          <Body numberOfLines={1} style={{ fontFamily: font.textMedium, fontSize: 13, lineHeight: 16, color: c.ink2 }}>{NAV_META[id].label}</Body>
        </View>
      ))}
    </Row>
  );
}
