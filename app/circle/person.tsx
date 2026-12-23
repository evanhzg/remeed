import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { CheckinInSpace } from '@/components/Checkin';
import { ScopeChips } from '@/components/CircleCard';
import { AccessPicker, type Access, CircleStatus, Mark, Preview, RelationPicker } from '@/components/CircleBits';
import { useColors } from '@/components/CircleColors';
import { SeenLine } from '@/components/CircleSeen';
import { PushPrompt } from '@/components/PushPrompt';
import { FoldCard } from '@/components/Flow';
import { TutorTie } from '@/components/Tutors';
import { Body, Button, Card, Eyebrow, Field, goBack, H2, Muted, PageHeader, SaveBar, Screen, useDirty, usePalette } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { allowedNotify, threadPath } from '@/lib/circle';
import { removeShare, updateShare, useMe } from '@/lib/circleApi';
import { useCircle } from '@/lib/circleData';
import { markVisited, newDraft, setDraft, useCircleDevice } from '@/lib/circleDeviceStore';
import { type CirclePerson, type Link, NEW_MS, unreadCount } from '@/lib/circlePeople';
import { cleanWords, NICKNAME_MAX, noWords, presetOf, type Words } from '@/lib/circlePresets';
import { saveWords } from '@/lib/circleRelationsApi';
import { useHasDiabetes } from '@/lib/careStore';
import { tcw } from '@/lib/circleWelcomeText';
import { tcircle } from '@/lib/i18n';
import { tpe } from '@/lib/peopleText';
import { useReminders } from '@/lib/remindersStore';
import { useTutors } from '@/lib/tutorApi';
import { tieWith } from '@/lib/tutors';
import { ask } from '@/lib/device';

const back = () => goBack('/circle' as Href);

/** Everything about one person of my circle: /circle/person?id=<their account>. */
export default function CirclePersonScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const me = useMe();
  if (me && id) return <Loaded key={`${me.id}:${id}`} me={me.id} id={id} />;
  return (
    <Screen>
      <PageHeader back title={tpe.title} onClose={back} />
      {me === null ? <Muted>{tcircle.signInFirst}</Muted> : me ? <Gone /> : null}
    </Screen>
  );
}

function Gone() {
  return (
    <Card style={{ gap: space.md }}>
      <Body>{tpe.gone}</Body>
      <Button variant="soft" icon="people-outline" label={tpe.backToCircle} onPress={() => router.replace('/circle' as Href)} />
    </Card>
  );
}

type Act = (fn: () => Promise<void>) => Promise<boolean>;

function Loaded({ me, id }: { me: string; id: string }) {
  const c = usePalette();
  const { data, people, status, reload } = useCircle(me);
  const color = useColors(me, people);
  const person = people.find((p) => p.id === id);
  const { state: tutors } = useTutors();
  const tie = tieWith(tutors, id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const here = !!person;
  useEffect(() => {
    if (here) markVisited(me, id);
  }, [me, id, here]);

  // Offline, what was last known is shown and nothing can be changed.
  const frozen = busy || status !== 'ok';
  const act: Act = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await reload();
      return true;
    } catch {
      setError(tcircle.error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const name = person?.name || tpe.someone;

  return (
    <Screen>
      {/* The name is on the page: in the bar only once that has scrolled away. */}
      <PageHeader back scrollTitle={person ? name : ''} onClose={back} />
      <CircleStatus status={status} at={data?.at} onRetry={() => void reload()} />
      {data && !person ? <Gone /> : null}
      {error ? (
        <Muted role="alert" style={{ color: c.danger }}>
          {error}
        </Muted>
      ) : null}
      {person && (
        <>
          <Who person={person} name={name} color={color(id)} />
          <CheckinInSpace me={me} owner={id} name={name} />
          {tie ? <TutorTie tie={tie} id={id} /> : null}
          <AtMine me={me} person={person} name={name} seen={data!.seen} act={act} frozen={frozen} held={tie === 'tutor'} />
          <AtTheirs person={person} name={name} />
          {person.theirs ? <Notifications me={me} share={person.theirs} name={name} act={act} frozen={frozen} /> : null}
          {data!.words !== null ? <WordsCard me={me} person={person} name={name} act={act} frozen={frozen} /> : null}
          {/* A tutor's share is ended elsewhere, by its own rules (docs/TUTORS.md). */}
          {tie ? null : <Leave me={me} person={person} name={name} act={act} frozen={frozen} />}
        </>
      )}
    </Screen>
  );
}

function Who({ person: p, name, color }: { person: CirclePerson; name: string; color: string }) {
  const relation = p.words.relation === 'other' ? p.words.label : p.words.relation ? tpe.relations[p.words.relation] : null;
  return (
    <View style={{ alignItems: 'center', gap: space.sm }}>
      <Mark name={name} color={color} size={72} />
      <H2 accessibilityRole="header" style={{ textAlign: 'center' }}>
        {name}
      </H2>
      {relation ? <Muted>{relation}</Muted> : null}
      {p.words.nickname && p.profileName && p.words.nickname !== p.profileName ? <Muted style={{ fontSize: 13 }}>{tpe.theirName(p.profileName)}</Muted> : null}
      {unreadCount(p) ? (
        <Button variant="warm" icon="chatbubble-ellipses-outline" label={tpe.unread(unreadCount(p))} onPress={() => router.push(threadPath(p.unread[0].owner, p.unread[0].thread) as Href)} />
      ) : null}
    </View>
  );
}

/** What they see at my place: said in plain words, changed only when saved. */
function AtMine({ me, person, name, seen, act, frozen, held }: { /** My tutor's: not mine to change. */ held: boolean; me: string; person: CirclePerson; name: string; seen: Parameters<typeof SeenLine>[0]['rows'] | null; act: Act; frozen: boolean }) {
  const hasDiabetes = useHasDiabetes();
  const [editing, setEditing] = useState<Access | null>(null);
  const [saved, setSaved] = useState(false);
  const share = person.mine;

  if (!share) {
    return (
      <Card testID="at-mine" style={{ gap: space.md }}>
        <Eyebrow>{tpe.atMine(name)}</Eyebrow>
        <Body>{tpe.notShared(name)}</Body>
        <Button
          variant="soft"
          icon="person-add-outline"
          label={tpe.inviteBack(name)}
          onPress={async () => {
            const w = person.words;
            const nickname = w.nickname ?? person.profileName;
            // An invitation half written for someone else is not thrown away unasked.
            const { draft } = useCircleDevice.getState();
            const other = draft && !draft.link ? draft.nickname.trim() : '';
            if (other && other !== nickname && !(await ask(tpe.replaceDraft(other)))) return;
            setDraft(newDraft({ nickname, relation: w.relation, label: w.label ?? '' }));
            router.push('/circle/invite' as Href);
          }}
        />
      </Card>
    );
  }

  const choice = presetOf(share);
  const changed = !!editing && (editing.role !== share.role || editing.scopes.join() !== share.scopes.join());
  return (
    <Card testID="at-mine" style={{ gap: space.md }}>
      <Eyebrow>{tpe.atMine(name)}</Eyebrow>
      <Body testID="current-choice" style={{ fontFamily: font.textSemi }}>
        {tpe.chosen[choice]}
      </Body>
      {editing ? (
        <>
          <AccessPicker label={tpe.whatTitle(name)} value={editing} onChange={setEditing} hasDiabetes={hasDiabetes} shared={share.scopes} />
          <Preview name={name} role={editing.role} scopes={editing.scopes} hasDiabetes={hasDiabetes || share.scopes.includes('diabetes')} />
          {!editing.scopes.length ? <Muted>{tpe.needChoice}</Muted> : null}
          <SaveBar
            inline
            label={tpe.save}
            onCancel={() => setEditing(null)}
            disabled={frozen || !changed || !editing.scopes.length}
            onSave={() =>
              void act(() => updateShare(me, person.id, { role: editing.role, scopes: editing.scopes })).then((ok) => {
                if (!ok) return;
                setEditing(null);
                setSaved(true);
              })
            }
          />
        </>
      ) : (
        <>
          <Preview name={name} role={share.role} scopes={share.scopes} hasDiabetes={hasDiabetes || share.scopes.includes('diabetes')} />
          {saved ? <Muted role="status">{tpe.saved}</Muted> : null}
          {held ? null : (
            <Button
              variant="soft"
              icon="options-outline"
              label={tpe.change}
              disabled={frozen}
              onPress={() => {
                setSaved(false);
                setEditing({ choice, role: share.role, scopes: share.scopes });
              }}
            />
          )}
          {seen ? <SeenLine rows={seen} member={person.id} name={name} scopes={share.scopes} /> : null}
          <Telling share={share} name={name} />
        </>
      )}
    </Card>
  );
}

/** Someone just joined, and whether they are told of a reminder left undone. */
function Telling({ share, name }: { share: Link; name: string }) {
  const count = useReminders((s) => s.reminders.filter((r) => r.alert?.includes(share.member_id)).length);
  const recent = !!share.created_at && Date.now() - Date.parse(share.created_at) <= NEW_MS;
  const canTell = share.scopes.includes('reminders') || share.scopes.includes('diabetes');
  return (
    <View testID={recent ? 'circle-joined' : 'circle-telling'} style={{ gap: space.sm }}>
      {recent ? <Body>{tcw.joined(name)}</Body> : null}
      {!canTell ? null : count ? (
        <Muted>{tpe.told(name, count)}</Muted>
      ) : (
        <>
          <Button variant="soft" icon="notifications-outline" label={tcw.tell(name)} onPress={() => router.push('/plan?tab=reminders' as Href)} />
          <Muted style={{ fontSize: 13 }}>{tcw.tellHow}</Muted>
        </>
      )}
    </View>
  );
}

function AtTheirs({ person, name }: { person: CirclePerson; name: string }) {
  const share = person.theirs;
  return (
    <Card testID="at-theirs" style={{ gap: space.md }}>
      <Eyebrow>{tpe.atTheirs(name)}</Eyebrow>
      {share ? (
        <>
          <View style={{ gap: space.xs }}>
            {share.scopes.map((s) => (
              <Body key={s}>• {tcircle.scopes[s]}</Body>
            ))}
          </View>
          <Muted>{share.role === 'editor' ? tcircle.canAdd : tcircle.viewOnly}</Muted>
          <Button icon="arrow-forward" label={tpe.openSpace(name)} onPress={() => router.push(`/circle/${person.id}` as Href)} />
        </>
      ) : (
        <Body>{tpe.notTheirs(name)}</Body>
      )}
    </Card>
  );
}

function Notifications({ me, share, name, act, frozen }: { me: string; share: Link; name: string; act: Act; frozen: boolean }) {
  const allowed = allowedNotify(share);
  return (
    <Card testID="my-notifications" style={{ gap: space.md }}>
      <Eyebrow>{tpe.myNotifications(name)}</Eyebrow>
      {allowed.length ? (
        <>
          <Muted>{tpe.notificationsHint}</Muted>
          <View pointerEvents={frozen ? 'none' : 'auto'} style={{ opacity: frozen ? 0.6 : 1 }}>
            <ScopeChips short allowed={allowed} value={share.notify} onChange={(notify) => !frozen && void act(() => updateShare(share.owner_id, me, { notify }))} />
          </View>
          {share.notify.length ? <PushPrompt bare text={tcw.pushWhy} /> : null}
        </>
      ) : (
        <Muted>{tpe.noNotifications(name)}</Muted>
      )}
    </Card>
  );
}

function WordsCard({ me, person, name, act, frozen }: { me: string; person: CirclePerson; name: string; act: Act; frozen: boolean }) {
  const saved = person.words;
  const [words, setWords] = useState<{ relation: Words['relation']; label: string; nickname: string }>({ relation: saved.relation, label: saved.label ?? '', nickname: saved.nickname ?? '' });
  const dirty = useDirty(cleanWords(saved), cleanWords(words));
  // "Another word" still empty would take the relation away: not saved yet.
  const unfinished = words.relation === 'other' && !words.label.trim();
  return (
    <FoldCard testID="my-words" title={tpe.relationTitle(name)} hint={saved.relation === 'other' ? saved.label : saved.relation ? tpe.relations[saved.relation] : tpe.relationPrivate(name)}>
      <Muted style={{ fontSize: 13 }}>{tpe.relationPrivate(name)}</Muted>
      <RelationPicker relation={words.relation} label={words.label} onChange={(relation, label) => setWords({ ...words, relation, label })} />
      <Field label={tpe.nickname} value={words.nickname} onChangeText={(nickname) => setWords({ ...words, nickname })} maxLength={NICKNAME_MAX} />
      <SaveBar
        inline
        disabled={frozen || !dirty || unfinished}
        onSave={() => {
          const clean = cleanWords(words);
          void act(() => saveWords(me, person.id, clean)).then((ok) => {
            if (ok) setWords({ relation: clean.relation, label: clean.label ?? '', nickname: noWords(clean) ? '' : (clean.nickname ?? '') });
          });
        }}
      />
    </FoldCard>
  );
}

function Leave({ me, person, name, act, frozen }: { me: string; person: CirclePerson; name: string; act: Act; frozen: boolean }) {
  const end = async (owner: string, member: string, question: string, other: boolean) => {
    if (!(await ask(question))) return;
    void act(async () => {
      await removeShare(owner, member);
      // Nothing left between us: back to the circle, where they no longer are.
      if (!other) {
        useCircleDevice.setState({ last: null });
        router.dismissTo('/circle' as Href);
      }
    });
  };
  return (
    <FoldCard testID="stop-sharing" title={tpe.removeTitle}>
      {person.mine ? (
        <View style={{ gap: space.sm }}>
          <Muted>{tpe.removeWhat(name)}</Muted>
          <Button variant="danger" icon="person-remove-outline" label={tpe.remove(name)} disabled={frozen} onPress={() => end(me, person.id, tpe.removeWhat(name), !!person.theirs)} />
        </View>
      ) : null}
      {person.theirs ? (
        <View style={{ gap: space.sm }}>
          <Muted>{tpe.leaveWhat(name)}</Muted>
          <Button variant="danger" icon="exit-outline" label={tpe.leave(name)} disabled={frozen} onPress={() => end(person.id, me, tpe.leaveWhat(name), !!person.mine)} />
        </View>
      ) : null}
    </FoldCard>
  );
}
