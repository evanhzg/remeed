import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AccentDot, Sheet } from '@/components/GoalsBits';
import { Body, Button, Eyebrow, Field, Icon, ItemIcon, Muted, Row, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import type { Accent } from '@/lib/goals';
import { isFr } from '@/lib/i18n';
import { ICON_SETS, type IconInfo, iconInfo, searchIcons } from '@/lib/icons';
import { tic } from '@/lib/iconsText';

export { ItemIcon };

/** A goal's mark: its icon, else its colour dot. */
export function GoalMark({ goal, size = 10 }: { goal: { accent?: Accent; icon?: string }; size?: number }) {
  if (goal.icon) return <ItemIcon name={goal.icon} size={Math.max(18, size * 1.8)} />;
  return <AccentDot accent={goal.accent} size={size} />;
}

const label = (i: IconInfo) => (isFr ? i.label.fr : i.label.en);

/** The icons, by set, with a search; "Automatique" gives back the one its name gives. */
export function IconPicker({ open, value, auto, none, onPick, onClose }: { open: boolean; value?: string; auto?: string; none?: { label: string; hint: string }; onPick: (name: string | undefined) => void; onClose: () => void }) {
  const c = usePalette();
  const [q, setQ] = useState('');
  const found = useMemo(() => (q.trim() ? searchIcons(q) : null), [q]);
  const cell = (i: IconInfo) => {
    const on = i.name === value;
    return (
      <Pressable
        key={i.name}
        testID={`icon-${i.name}`}
        accessibilityRole="radio"
        aria-checked={on}
        accessibilityState={{ checked: on }}
        accessibilityLabel={tic.pick(label(i))}
        onPress={() => {
          onPick(i.name);
          onClose();
        }}
        style={({ pressed }) => ({
          width: 48,
          height: 48,
          borderRadius: radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: on ? c.accent : 'transparent',
          backgroundColor: on ? c.accentSoft : pressed ? c.bgMuted : 'transparent',
        })}>
        <ItemIcon name={i.name} size={24} color={on ? c.accentText : undefined} />
      </Pressable>
    );
  };
  const grid = (list: IconInfo[]) => (
    <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
      {list.map(cell)}
    </View>
  );
  return (
    <Sheet open={open} title={tic.title} onClose={onClose} testID="icon-picker">
      <Field bare label={tic.search} value={q} onChangeText={setQ} autoComplete="off" inputMode="search" enterKeyHint="search" />
      {auto !== undefined && (
        <Row style={{ gap: space.sm }}>
          <Button
            compact
            variant={value ? 'soft' : 'primary'}
            label={none?.label ?? tic.auto}
            onPress={() => {
              onPick(undefined);
              onClose();
            }}
          />
          {auto ? <ItemIcon name={auto} /> : null}
          <Muted style={{ flex: 1, fontSize: 13 }}>{none?.hint ?? tic.autoHint}</Muted>
        </Row>
      )}
      {found ? (
        found.length ? grid(found) : <Body>{tic.none}</Body>
      ) : (
        ICON_SETS.map((set) => (
          <View key={set} style={{ gap: space.xs }}>
            <Eyebrow>{tic.sets[set]}</Eyebrow>
            {grid(searchIcons('').filter((i) => i.set === set))}
          </View>
        ))
      )}
    </Sheet>
  );
}

/**
 * A form's icon: the one chosen, else the one its name gives (`auto`). A tap opens the picker.
 * `value` undefined means automatic.
 */
export function IconField({ value, auto, none, onChange }: { value?: string; auto?: string; none?: { label: string; hint: string }; onChange: (name: string | undefined) => void }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const shown = value ?? auto;
  const info = shown ? iconInfo(shown) : undefined;
  return (
    <View style={{ gap: space.xs }}>
      <Eyebrow>{tic.icon}</Eyebrow>
      <Pressable
        testID="icon-field"
        accessibilityRole="button"
        accessibilityLabel={`${tic.change}${info ? ` (${label(info)})` : ''}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          minHeight: 52,
          paddingHorizontal: space.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.lineDefault,
          backgroundColor: pressed ? c.bgMuted : c.surface,
          alignSelf: 'flex-start',
        })}>
        <View style={{ width: 28, alignItems: 'center' }}>{shown ? <ItemIcon name={shown} size={24} /> : <Icon name="image-outline" size={22} color={c.muted} />}</View>
        <Body>{value ? (info ? label(info) : tic.change) : `${none?.label ?? tic.auto}${info ? ` · ${label(info)}` : ''}`}</Body>
        <Icon name="chevron-forward" size={18} color={c.muted} />
      </Pressable>
      <IconPicker open={open} value={value} auto={auto ?? ''} none={none} onPick={onChange} onClose={() => setOpen(false)} />
    </View>
  );
}
