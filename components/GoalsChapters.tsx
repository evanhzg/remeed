import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { fmtDay, ProgressBar, Sheet } from '@/components/GoalsBits';
import { DateField } from '@/components/DateField';
import { Body, Button, Field, Icon, Mono, Muted, Row, SaveBar, usePalette } from '@/components/ui';
import { font, size, space } from '@/constants/theme';
import { foldKey, useChapterFold } from '@/lib/chapterFold';
import { type Accent, cleanChapter, type Goal, isDay, MAX_CHAPTER, type StepGroup } from '@/lib/goals';
import { useGoals } from '@/lib/goalsStore';
import { tgc, tgd, tst } from '@/lib/i18n';
import { useConfirm } from '@/lib/useConfirm';

/** A chapter's collapsible header: chevron, name, due day (tinted when late), progress, n/m. */
export function ChapterHeader({ group, n, folded, onToggle, onEdit, accent, today }: { group: StepGroup; n?: number; folded: boolean; onToggle: () => void; onEdit?: () => void; accent?: Accent; today: string }) {
  const c = usePalette();
  const name = group.key || tgc.noChapter;
  const late = !!group.due && group.due < today && group.progress < 1;
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ gap: space.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={folded ? tgd.unfold(name) : tgd.fold(name)}
          accessibilityState={{ expanded: !folded }}
          aria-expanded={!folded}
          onPress={onToggle}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap }}>
          <Icon name={folded ? 'chevron-forward' : 'chevron-down'} size={18} color={c.muted} />
          <View style={{ flex: 1, gap: 2 }}>
            <Body numberOfLines={1} style={{ fontFamily: font.textMedium }}>
              {n ? <Text style={{ color: c.accentText, fontFamily: font.monoMedium, fontSize: 15 }}>{`${n}  `}</Text> : null}
              {name}
            </Body>
            {group.due ? (
              <Mono style={{ fontSize: 13, color: late ? c.warn : c.muted }}>{late ? tgd.late(fmtDay(group.due, today)) : tgd.by(fmtDay(group.due, today))}</Mono>
            ) : null}
          </View>
          <Mono style={{ color: c.muted, fontSize: 13, opacity: 0.85 }}>{`${tgc.groupDone(group.done, group.steps.length)} · ${Math.round(group.progress * 100)} %`}</Mono>
        </Pressable>
        {onEdit && <Button compact variant="ghost" icon="create-outline" accessibilityLabel={tgd.edit(name)} onPress={onEdit} />}
      </Row>
      <ProgressBar value={group.progress} accent={accent} height={3} />
    </View>
  );
}

/** Create or edit a chapter: name, date, position, delete. Save stays off until something changed. */
export function ChapterSheet({ goal, name, siblings, open, onClose }: { goal: Goal; name: string | null; siblings: string[]; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title={tgd.editorTitle(name ?? '')} onClose={onClose} testID="chapter-sheet">
      {open && <ChapterForm goal={goal} name={name} siblings={siblings} onClose={onClose} />}
    </Sheet>
  );
}

function ChapterForm({ goal, name, siblings, onClose }: { goal: Goal; name: string | null; siblings: string[]; onClose: () => void }) {
  const meta = goal.chapters?.find((c) => c.name === name);
  const [title, setTitle] = useState(name ?? '');
  const [due, setDue] = useState(meta?.due ?? '');
  const [armed, press] = useConfirm(tgd.confirmRemove);
  const clean = cleanChapter(title);
  const taken = !!clean && clean !== name && siblings.includes(clean);
  const changed = clean !== name || (due || undefined) !== meta?.due;
  const at = name ? siblings.indexOf(name) : -1;
  const { saveChapter, deleteChapter, duplicateChapter, moveChapter } = useGoals.getState();
  const save = () => {
    if (!clean || taken || !changed) return;
    saveChapter(goal.id, name, { name: clean, due: isDay(due) ? due : undefined });
    if (name && name !== clean) useChapterFold.getState().rename(foldKey(goal.id, name), foldKey(goal.id, clean));
    onClose();
  };
  return (
    <View style={{ gap: space.lg }}>
      <Row>
        <Field label={tgd.name} value={title} onChangeText={setTitle} maxLength={MAX_CHAPTER} onSubmitEditing={save} />
      </Row>
      <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <DateField label={tgd.due} value={due} onChange={setDue} />
        {due ? <Button compact variant="ghost" icon="close" label={tgd.noDue} onPress={() => setDue('')} /> : null}
      </Row>
      {name && siblings.length > 1 && (
        <Row style={{ gap: space.sm }}>
          <Button compact variant="soft" icon="arrow-up" label={tgd.up} disabled={at <= 0} onPress={() => moveChapter(goal.id, name, -1)} />
          <Button compact variant="soft" icon="arrow-down" label={tgd.down} disabled={at >= siblings.length - 1} onPress={() => moveChapter(goal.id, name, 1)} />
        </Row>
      )}
      {name && (
        <Button
          compact
          variant="soft"
          icon="copy-outline"
          label={tst.duplicateChapter}
          onPress={() => {
            onClose();
            duplicateChapter(goal.id, name);
          }}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
        {name ? (
          <View style={{ gap: 4, flexShrink: 1 }}>
            <Button
              compact
              variant="danger"
              icon="trash-outline"
              label={armed ? tgd.confirmRemove : tgd.remove}
              onPress={() =>
                press(() => {
                  onClose();
                  deleteChapter(goal.id, name);
                })
              }
            />
            <Muted style={{ fontSize: 13 }}>{tgd.removeHint}</Muted>
          </View>
        ) : (
          <View />
        )}
      </Row>
      <SaveBar inline icon="checkmark" onSave={save} disabled={!clean || taken || !changed} />
    </View>
  );
}
