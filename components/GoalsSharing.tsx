import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Body, Button, Muted, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { myCircle, useMe } from '@/lib/circleApi';
import type { Goal } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tcircle, tgs } from '@/lib/i18n';

const manage = () => router.push('/settings/circle' as Href);

/** In a goal's ⋯ card (my own goals only): share it, and who then sees it. Saved at once. */
export function GoalSharing({ goal }: { goal: Goal }) {
  const me = useMe();
  if (me === undefined) return null;
  if (me === null) {
    return (
      <View style={{ gap: space.sm }}>
        <Muted>{tgs.signIn}</Muted>
        <Button compact variant="soft" icon="people-outline" label={tgs.manage} onPress={manage} style={{ alignSelf: 'flex-start' }} />
      </View>
    );
  }
  return <Signed me={me.id} goal={goal} />;
}

function Signed({ me, goal }: { me: string; goal: Goal }) {
  const c = usePalette();
  /** Who has the 'goals' scope; null while loading. */
  const [who, setWho] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    myCircle(me).then(
      (people) => setWho(people.filter((p) => p.scopes.includes('goals')).map((p) => p.name || tcircle.someone)),
      () => setFailed(true),
    );
  }, [me]);

  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between', minHeight: size.tap }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Body>{tgs.share}</Body>
          <Muted style={{ fontSize: 13 }}>{tgs.shareHint}</Muted>
        </View>
        <Switch
          accessibilityLabel={tgs.share}
          value={!!goal.shared}
          onValueChange={(on) => useGoals.getState().editGoal(goal.id, { shared: on || undefined })}
          trackColor={{ true: c.accent, false: c.lineDefault }}
          thumbColor={c.surface}
          {...({ activeThumbColor: c.surface } as object)}
        />
      </Row>
      {failed ? <Muted style={{ fontSize: 13, color: c.danger }}>{tcircle.loadFailed}</Muted> : null}
      {who ? <Muted style={{ fontSize: 13 }}>{who.length ? tgs.whoSees(who.join(', ')) : tgs.nobody}</Muted> : null}
      <Button compact variant="soft" icon="people-outline" label={tgs.manage} onPress={manage} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}
