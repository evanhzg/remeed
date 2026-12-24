import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { DateField } from '@/components/Reminders';
import { Button, Icon, Row, usePalette } from '@/components/ui';
import { radius, size, space } from '@/constants/theme';
import { badDay, dayOf } from '@/lib/itemTypes';
import { type Move, useStore } from '@/lib/store';
import { tun } from '@/lib/undoText';

/** A line of my item's history. A tap opens what can be corrected: take it back, or say which day the change was. */
export function MoveRow({ move, label, children }: { move: Move; label: string; children: ReactNode }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  // What is being typed (native has a plain field): applied once it is a whole date.
  const [day, setDay] = useState(() => dayOf(move.at));
  // Moved from elsewhere too ("it was yesterday"), or held between its neighbours. Never while it is
  // being typed: a half-typed day is already a date, and writing it back would restart the typing.
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setDay(dayOf(move.at));
  }, [move.at]);
  const focus = () => {
    typing.current = true;
  };
  // Left: what is stored, which may not be what was typed.
  const blur = () => {
    typing.current = false;
    setDay(dayOf(useStore.getState().moves.find((m) => m.id === move.id)?.at ?? move.at));
  };
  const redate = (typed: string) => {
    setDay(typed);
    if (!/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(typed) || badDay(typed)) return;
    const [y, m, d] = typed.split('-').map(Number);
    const at = new Date(move.at);
    at.setFullYear(y, m - 1, d);
    // Not in the future.
    useStore.getState().redate(move.id, Math.min(at.getTime(), Date.now()));
  };
  return (
    <View testID="move" style={{ gap: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tun.line(label)}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: size.tap, borderRadius: radius.sm, backgroundColor: pressed ? c.bgSubtle : 'transparent' })}>
        {children}
        <View style={{ paddingLeft: space.sm }}>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
        </View>
      </Pressable>
      {open ? (
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end', gap: space.sm }}>
          {move.reason === 'change' ? <DateField label={tun.changedOn} value={day} onChange={redate} onFocus={focus} onBlur={blur} /> : null}
          <Button compact variant="soft" icon="arrow-undo" label={tun.dropLine} onPress={() => useStore.getState().undoMoves([move.id])} />
        </Row>
      ) : null}
    </View>
  );
}
