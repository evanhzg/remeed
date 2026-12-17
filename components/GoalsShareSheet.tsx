import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { Segments, Sheet } from '@/components/GoalsBits';
import { Body, Button, Eyebrow, Mono, Muted, Row, usePalette } from '@/components/ui';
import { size, space } from '@/constants/theme';
import { inviteLink, type Role } from '@/lib/circle';
import { CircleError, createInvite, myCircle, myName, type Person, useMe } from '@/lib/circleApi';
import type { Goal } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tcircle, tgsh } from '@/lib/i18n';
import { inviteError, shareOrCopy } from '@/lib/shareLink';

const ORIGIN = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://tools.evanhz.fr';

/**
 * "Partager" on a goal (its owner): makes it visible to the circle, shows who
 * sees it, and sends an invitation (scope: goals) through the phone's share sheet.
 */
export function GoalShareSheet({ goal, open, onClose }: { goal: Goal; open: boolean; onClose: () => void }) {
  const me = useMe();
  return (
    <Sheet open={open} title={tgsh.title(goal.title)} onClose={onClose} testID="share-sheet">
      {open && me === null && <SignedOut onClose={onClose} />}
      {open && me ? <Signed me={me.id} goal={goal} /> : null}
    </Sheet>
  );
}

function SignedOut({ onClose }: { onClose: () => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <Muted>{tgsh.signIn}</Muted>
      <Button
        compact
        variant="soft"
        icon="people-outline"
        label={tgsh.manage}
        onPress={() => {
          onClose();
          router.push('/settings/circle' as Href);
        }}
        style={{ alignSelf: 'flex-start' }}
      />
    </View>
  );
}

function Signed({ me, goal }: { me: string; goal: Goal }) {
  const c = usePalette();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  useEffect(() => {
    myCircle(me).then(setPeople, () => setNote({ text: tcircle.loadFailed, bad: true }));
    myName(me).then(setName, () => undefined);
  }, [me]);

  const seen = (people ?? []).filter((p) => p.scopes.includes('goals'));

  const send = async (url: string) => {
    const text = tgsh.shareText(name || tcircle.someone, goal.title);
    const r = await shareOrCopy({ title: 'remeed', text, url });
    if (r === 'copied') setNote({ text: tgsh.copied });
    else if (r === 'shared') setNote({ text: tgsh.shared });
    else if (r === 'failed') setNote({ text: url });
  };

  const invite = async () => {
    setBusy(true);
    setNote(null);
    try {
      // The goal has to be visible for the invitation to show it.
      if (!goal.shared) useGoals.getState().editGoal(goal.id, { shared: true });
      const { code } = await createInvite(role, ['goals']);
      const url = inviteLink(ORIGIN, code);
      setLink(url);
      await send(url);
    } catch (e) {
      setNote({ text: tgsh.errors[inviteError(e instanceof CircleError ? e.message : 'other')], bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.lg }}>
      <Row style={{ justifyContent: 'space-between', minHeight: size.tap }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Body>{tgsh.on}</Body>
          <Muted style={{ fontSize: 13 }}>{tgsh.onHint}</Muted>
        </View>
        <Switch
          accessibilityLabel={tgsh.on}
          value={!!goal.shared}
          onValueChange={(on) => useGoals.getState().editGoal(goal.id, { shared: on || undefined })}
          trackColor={{ true: c.accent, false: c.lineDefault }}
          thumbColor={c.surface}
          {...({ activeThumbColor: c.surface } as object)}
        />
      </Row>

      <View style={{ gap: space.xs }}>
        <Eyebrow>{tgsh.who}</Eyebrow>
        {people === null ? null : seen.length === 0 ? (
          <Muted>{tgsh.nobody}</Muted>
        ) : (
          seen.map((p) => (
            <Row key={p.member_id} style={{ gap: space.sm, minHeight: size.tap / 1.4 }}>
              <Body style={{ flex: 1 }}>{p.name || tcircle.someone}</Body>
              <Mono style={{ color: c.muted, fontSize: 13 }}>{p.role === 'editor' ? tgsh.canEdit : tgsh.canView}</Mono>
            </Row>
          ))
        )}
      </View>

      <View style={{ gap: space.sm }}>
        <Eyebrow>{tgsh.invite}</Eyebrow>
        <Body>{tgsh.role}</Body>
        <Segments options={[{ key: 'editor' as Role, label: tgsh.editor }, { key: 'viewer' as Role, label: tgsh.viewer }]} value={role} onChange={setRole} />
        <Muted style={{ fontSize: 13 }}>{tgsh.scopeHint}</Muted>
        <Button icon="share-outline" label={link ? tgsh.again : tgsh.send} disabled={busy} onPress={() => void (link ? send(link) : invite())} />
        {link ? <Muted style={{ fontSize: 13 }}>{tgsh.linkHint}</Muted> : null}
        {note ? (
          <Muted accessibilityRole="alert" aria-live="polite" testID="share-note" style={{ fontSize: 13, color: note.bad ? c.danger : c.muted }}>
            {note.text}
          </Muted>
        ) : null}
      </View>
    </View>
  );
}
