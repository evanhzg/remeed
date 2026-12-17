import { Pressable, View } from 'react-native';
import { Body, Icon, type IconName, pressedState, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { CONDITION_IDS, type ConditionId, CONDITIONS } from '@/lib/care';
import { tca } from '@/lib/careText';

/** What the person lives with: as many as they like, in a fixed order. */
export function ConditionPicker({ value, onChange }: { value: ConditionId[]; onChange: (v: ConditionId[]) => void }) {
  const c = usePalette();
  return (
    <View testID="conditions" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {CONDITION_IDS.map((id) => {
        const on = value.includes(id);
        return (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={tca.conditions[id]}
            {...pressedState(on)}
            onPress={() => onChange(on ? value.filter((x) => x !== id) : [...value, id])}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.xs,
              minHeight: size.tap,
              paddingHorizontal: space.md,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: on ? c.accent : c.line,
              backgroundColor: on ? c.accentSoft : pressed ? c.bgMuted : c.surface,
            })}>
            <Icon name={(on ? 'checkmark' : CONDITIONS[id].icon) as IconName} size={18} color={on ? c.accentText : c.ink2} />
            <Body numberOfLines={1} style={{ fontSize: 15, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink }}>{tca.conditions[id]}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}
