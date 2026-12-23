import { View } from 'react-native';
import { Button, Card, Mono, Muted, Row, Body, pressedState, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { moveLine, thh } from '@/lib/householdText';
import { num } from '@/lib/i18n';
import type { Item } from '@/lib/predict';
import type { Move } from '@/lib/store';

/** A line of an item's history: "Ana, +1 boîte, hier", and the units it stands for. */
export function MoveBy({ move, item, name }: { move: Move; item: Item; name?: string }) {
  const c = usePalette();
  return (
    <Row testID="move-by" style={{ justifyContent: 'space-between', gap: space.sm }}>
      <Body style={{ flex: 1, fontSize: 15 }}>{moveLine(name ?? thh.someone, move, item)}</Body>
      {move.boxes ? <Mono style={{ color: c.success }}>{`+${num(move.delta)}`}</Mono> : null}
    </Row>
  );
}

/** "Garder pour moi": hides an item from the circle, at the next sync. */
export function KeepToMyself({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Card style={{ gap: space.sm }} testID="keep-to-myself">
      <Row>
        <Button compact variant={on ? 'primary' : 'soft'} icon={on ? 'lock-closed' : 'lock-open-outline'} label={thh.keep} {...pressedState(on)} onPress={() => onChange(!on)} />
        <View style={{ flex: 1 }} />
      </Row>
      <Muted style={{ fontSize: 13 }}>{on ? thh.keepHint : thh.shownHint}</Muted>
    </Card>
  );
}
