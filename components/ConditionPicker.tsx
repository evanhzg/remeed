import { Pressable, View } from 'react-native';
import { useChosenFirst } from '@/components/Flow';
import { Body, Button, Icon, type IconName, pressedState, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { CONDITION_IDS, type ConditionId, CONDITIONS } from '@/lib/care';
import { tca } from '@/lib/careText';
import { tfl } from '@/lib/flowText';

/** What the person lives with: as many as they like, in a fixed order. `chosenFirst`: the others behind a button, once some are chosen. */
export function ConditionPicker({ value, onChange, chosenFirst }: { value: ConditionId[]; onChange: (v: ConditionId[]) => void; chosenFirst?: boolean }) {
  const c = usePalette();
  const { shown, more, open } = useChosenFirst(CONDITION_IDS, value, !chosenFirst || !value.length);
  return (
    <View testID="conditions" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {shown.map((id) => {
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
              // A long name wraps inside its chip on a narrow or zoomed screen, never cut.
              maxWidth: '100%',
              minHeight: size.tap,
              paddingHorizontal: space.md,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: on ? c.accent : c.line,
              backgroundColor: on ? c.accentSoft : pressed ? c.bgMuted : c.surface,
            })}>
            <Icon name={(on ? 'checkmark' : CONDITIONS[id].icon) as IconName} size={18} color={on ? c.accentText : c.ink2} />
            <Body style={{ flexShrink: 1, fontSize: 15, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink }}>{tca.conditions[id]}</Body>
          </Pressable>
        );
      })}
      {more ? <Button compact variant="ghost" icon="chevron-down" label={tfl.others(more)} onPress={open} /> : null}
    </View>
  );
}
