import { useEffect } from 'react';
import { create } from 'zustand';
import { useCare } from './careStore';
import { circlesIBelong, type Person, useMe } from './circleApi';
import { useDiabetes } from './diabetesStore';
import { useGoals } from './goalsStore';
import { useReminders } from './remindersStore';
import { useStore } from './store';

// Someone who joined mainly to help: in a circle, with nothing of their own here.
const useOwners = create<{ owners: Person[] }>(() => ({ owners: [] }));

export function useNothingOfMine() {
  const care = useCare((s) => !!s.care);
  const items = useStore((s) => s.items.length);
  const reminders = useReminders((s) => s.reminders.length);
  const entries = useDiabetes((s) => s.entries.length);
  const goals = useGoals((s) => s.goals.length);
  return !care && !items && !reminders && !entries && !goals;
}

/** The people who share with them; empty for anyone who uses remeed for themselves. Asks the server only then. */
export function useHelping(): Person[] {
  const me = useMe();
  const empty = useNothingOfMine();
  const owners = useOwners((s) => s.owners);
  const id = me?.id;
  useEffect(() => {
    if (!id || !empty) return;
    circlesIBelong(id).then((o) => useOwners.setState({ owners: o }), () => undefined);
  }, [id, empty]);
  return id && empty ? owners : [];
}
