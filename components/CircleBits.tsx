// What the circle's pages share: a person's mark, the state of the loading, the
// presets, the preview of what someone will see, and my words for them.
import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { ScopeChips, RoleChips } from '@/components/CircleCard';
import { Body, Button, Card, Field, Icon, type IconName, Muted, Row, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import type { Role, Scope } from '@/lib/circle';
import type { Status } from '@/lib/circleData';
import { type Choice, LABEL_MAX, offeredPresets, offeredScopes, PRESETS, previewOf, type Relation, RELATIONS } from '@/lib/circlePresets';
import { tpe } from '@/lib/peopleText';

/** The initial in a ring of the person's colour. Decorative: the name is always beside it. */
export function Mark({ name, color, size = 48 }: { name: string; color?: string; size?: number }) {
  const c = usePalette();
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no" style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color ?? c.accent, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: font.display, fontSize: size * 0.42, color: c.ink }}>{[...name.trim()][0]?.toUpperCase() ?? '?'}</Text>
    </View>
  );
}

/** Loading, offline (with what was last known) or failed, each with a way to try again. */
export function CircleStatus({ status, at, onRetry }: { status: Status; at?: string; onRetry: () => void }) {
  const c = usePalette();
  if (status === 'ok') return null;
  if (status === 'loading') return <Muted accessibilityRole="progressbar">{tpe.loading}</Muted>;
  return (
    <Card testID="circle-problem" role="alert" style={{ gap: space.sm }}>
      <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Icon name="cloud-offline-outline" size={22} color={c.warn} />
        <Body style={{ flex: 1 }}>{status === 'stale' && at ? tpe.offline(tpe.date(at)) : tpe.failed}</Body>
      </Row>
      <Button compact variant="soft" icon="refresh" label={tpe.retry} onPress={onRetry} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}

/** One of several, told by its mark and its border, not by colour alone. */
function Option({ on, title, hint, badge, onPress, testID }: { on: boolean; title: string; hint: string; badge?: string; onPress: () => void; testID?: string }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      accessibilityLabel={[title, badge, hint].filter(Boolean).join('. ')}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 2, borderColor: on ? c.accent : c.line, backgroundColor: pressed ? c.bgMuted : on ? c.accentSoft : c.surface })}>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? c.accentText : c.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          <Body style={{ fontFamily: font.textSemi }}>{title}</Body>
          {badge ? (
            <Row style={{ gap: 4 }}>
              <Icon name="star" size={13} color={c.accentText} />
              <Text style={{ fontFamily: font.textMedium, fontSize: 13, color: c.accentText }}>{badge}</Text>
            </Row>
          ) : null}
        </Row>
        <Muted style={{ fontSize: 14 }}>{hint}</Muted>
      </View>
    </Pressable>
  );
}

export type Access = { choice: Choice | null; role: Role; scopes: Scope[] };

/** Presets first, then the boxes one by one for who wants them. A preset only fills the role and the boxes. */
export function AccessPicker({ value, onChange, hasDiabetes, shared = [], suggested, label }: { value: Access; onChange: (v: Access) => void; hasDiabetes: boolean; shared?: Scope[]; suggested?: Choice | null; label: string }) {
  const offered: Choice[] = [...offeredPresets(hasDiabetes, value.choice ?? undefined), 'custom'];
  return (
    <View accessibilityRole="radiogroup" aria-label={label} style={{ gap: space.sm }}>
      {offered.map((p) => (
        <Option
          key={p}
          testID={`preset-${p}`}
          on={value.choice === p}
          title={tpe.choice[p]}
          hint={tpe.choiceHint[p]}
          badge={suggested === p ? tpe.suggested : undefined}
          onPress={() => onChange(p === 'custom' ? { ...value, choice: p } : { choice: p, role: PRESETS[p].role, scopes: PRESETS[p].scopes })}
        />
      ))}
      {value.choice === 'custom' && (
        <View testID="custom-boxes" style={{ gap: space.sm, paddingTop: space.xs }}>
          <RoleChips value={value.role} onChange={(role) => onChange({ ...value, role })} />
          <ScopeChips allowed={offeredScopes(hasDiabetes, shared)} value={value.scopes} onChange={(scopes) => onChange({ ...value, scopes })} />
        </View>
      )}
    </View>
  );
}

function Line({ icon, color, title, children }: { icon: IconName; color: string; title: string; children: ReactNode }) {
  return (
    <Row style={{ gap: space.sm, alignItems: 'flex-start' }}>
      <View style={{ paddingTop: 2 }}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Body style={{ fontFamily: font.textSemi }}>{title}</Body>
        <Body>{children}</Body>
      </View>
    </Row>
  );
}

/** In plain words: what they will see, may do, and will not see. */
export function Preview({ name, role, scopes, hasDiabetes }: { name: string; role: Role; scopes: Scope[]; hasDiabetes: boolean }) {
  const c = usePalette();
  const p = previewOf(role, scopes, hasDiabetes);
  const words = (list: Scope[]) => tpe.list(list.map((s) => tpe.scopes[s]));
  return (
    <View testID="preview" aria-live="polite" style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.bgSubtle }}>
      <Line icon="eye-outline" color={c.success} title={tpe.theyWillSee(name)}>
        {p.sees.length ? words(p.sees) : tpe.nothing}
      </Line>
      <Line icon="create-outline" color={c.accentText} title={tpe.theyMay(name)}>
        {p.changes.length ? `${tpe.addIn(words(p.changes))}. ${tpe.talk}` : tpe.onlyLook}
      </Line>
      <Line icon="eye-off-outline" color={c.muted} title={tpe.theyWillNot(name)}>
        {tpe.list([...p.hides.map((s) => tpe.scopes[s]), tpe.settingsNever])}
      </Line>
    </View>
  );
}

/** Who they are to me: one tap, taken back with a second; "another word" opens a field. */
export function RelationPicker({ relation, label, onChange }: { relation: Relation | null; label: string; onChange: (relation: Relation | null, label: string) => void }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {RELATIONS.map((r) => (
          <Chip key={r} label={tpe.relations[r]} on={relation === r} onPress={() => onChange(relation === r ? null : r, label)} />
        ))}
      </Row>
      {relation === 'other' && <Field label={tpe.ownWord} value={label} onChangeText={(v) => onChange('other', v)} maxLength={LABEL_MAX} />}
    </View>
  );
}
