import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GoalCard } from '@/components/GoalCard';
import { usePersonColors, useViewer } from '@/components/PersonColors';
import { Body, Eyebrow } from '@/components/ui';
import { space } from '@/constants/theme';
import { circlesIBelong, ownerRecords, useMe, watchOwner } from '@/lib/circleApi';
import { type Goal, sortGoals, type Step, stepsOf } from '@/lib/goals';
import { tcircle, tsg } from '@/lib/i18n';

type Owner = { id: string; name: string; goals: Goal[]; steps: Step[] };

/** What was last loaded, in memory only: shown at once on coming back, and offline. */
let cache: { me: string; owners: Owner[] } | undefined;

/** Plan → Objectifs: the goals others share with me, by person. Nothing signed out or with none. */
export function GoalsSharedWithMe() {
  const me = useMe();
  return me ? <Shared key={me.id} me={me.id} /> : null;
}

function Shared({ me }: { me: string }) {
  const [owners, setOwners] = useState<Owner[]>(() => (cache?.me === me ? cache.owners : []));

  useEffect(() => {
    let alive = true;
    let run = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watched = new Map<string, () => void>();
    const reload = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 800);
    };
    const load = async () => {
      const mine = ++run;
      try {
        const people = (await circlesIBelong(me)).filter((p) => p.scopes.includes('goals'));
        const next = await Promise.all(
          people.map(async (p) => {
            const recs = await ownerRecords(p.owner_id, ['goal', 'step']);
            const of = <T,>(store: string) => recs.filter((r) => r.store === store).map((r) => r.data as T);
            return { id: p.owner_id, name: p.name, goals: of<Goal>('goal'), steps: of<Step>('step') };
          }),
        );
        // A newer load, or the panel gone: drop this answer.
        if (!alive || mine !== run) return;
        cache = { me, owners: next };
        setOwners(next);
        for (const p of people) {
          if (!watched.has(p.owner_id)) watched.set(p.owner_id, watchOwner(p.owner_id, reload, `shared-goals:${p.owner_id}`));
        }
      } catch {
        // Offline: keep what was last loaded.
      }
    };
    void load();
    // Realtime says nothing about a goal that stops being shared: read again on coming back.
    const seen = () => document.visibilityState === 'visible' && reload();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', seen);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', seen);
      watched.forEach((stop) => stop());
    };
  }, [me]);

  const groups = owners
    .map((o) => ({ ...o, goals: sortGoals(o.goals.filter((g) => g.shared && !g.archived)) }))
    .filter((o) => o.goals.length > 0);
  if (groups.length === 0) return null;

  return (
    <View testID="shared-goals" style={{ gap: space.sm, marginTop: space.md }}>
      <Eyebrow>{tsg.title}</Eyebrow>
      {groups.map((o) => (
        <View key={o.id} style={{ gap: space.sm }}>
          <Body style={{ fontSize: 17 }}>{o.name || tcircle.someone}</Body>
          {o.goals.map((g) => (
            <SharedCard key={g.id} owner={o.id} goal={g} steps={stepsOf(o.steps, g.id)} />
          ))}
        </View>
      ))}
    </View>
  );
}

function SharedCard({ owner, goal, steps }: { owner: string; goal: Goal; steps: Step[] }) {
  const viewer = useViewer();
  const colors = usePersonColors({ owner, viewer, steps, shared: true });
  return <GoalCard goal={goal} steps={steps} segments={colors.bar(steps)} href={`/circle/${owner}?goal=${encodeURIComponent(goal.id)}`} />;
}
