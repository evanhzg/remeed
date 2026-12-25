import { type ReactNode, useContext, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Body, Button, Card, Eyebrow, Icon, type IconName, InSheet, Mono, Muted, Row, usePalette } from '@/components/ui';
import { font, NARROW_BREAKPOINT, radius, size, space } from '@/constants/theme';
import { useNarrow } from '@/lib/textScale';
import { tfl } from '@/lib/flowText';

// The pieces that keep a page short: a list cut to its first lines, and rows that lead somewhere.

/** Room for the shadow of a highlighted chip: a sideways scroller cuts whatever leaves its box. */
const SHADE = { top: 8, bottom: 22 };

/** Choices on one line that scrolls sideways, from edge to edge of the page. The line takes no more room than its chips. */
export function ChipBar({ label, testID, children }: { label?: string; testID?: string; children: ReactNode }) {
  // A sheet cuts at the edge of its text, so no bleed there: only room for the shadow.
  const sheet = useContext(InSheet);
  const bleed = sheet ? 0 : space.lg;
  const side = sheet ? space.sm : space.lg;
  // Narrow, the choices take more lines rather than leave the screen.
  const narrow = useNarrow(NARROW_BREAKPOINT);
  if (narrow)
    return (
      <View accessibilityLabel={label} testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {children}
      </View>
    );
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={label}
      testID={testID}
      style={{ flexGrow: 0, marginHorizontal: -bleed, marginTop: -SHADE.top, marginBottom: -SHADE.bottom }}
      contentContainerStyle={{ gap: space.sm, paddingHorizontal: side, paddingTop: SHADE.top, paddingBottom: SHADE.bottom }}>
      {children}
    </ScrollView>
  );
}

/**
 * What a page is about, right under its title (which is in the PageHeader): its note, how far it is,
 * the facts on one line, and its small actions at the end of that line.
 */
export function PageSummary({ note, progress, facts, actions, children }: { note?: string; progress?: ReactNode; facts?: string; actions?: ReactNode; children?: ReactNode }) {
  const c = usePalette();
  return (
    <View testID="page-summary" style={{ gap: space.sm }}>
      {note ? <Muted>{note}</Muted> : null}
      {progress}
      {facts || actions ? (
        <Row style={{ gap: space.sm }}>
          <Mono style={{ flex: 1, color: c.muted, fontSize: 13 }}>{facts}</Mono>
          {actions}
        </Row>
      ) : null}
      {children}
    </View>
  );
}

/** The first `first` of a list, then a button for the others. One left over is shown rather than hidden behind a tap. */
export function Fold<T>({ items, first, children }: { items: T[]; first: number; children: (item: T, index: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  const cut = items.length > first + 1;
  return (
    <>
      {(cut && !all ? items.slice(0, first) : items).map(children)}
      {cut ? <Button compact variant="ghost" icon={all ? 'chevron-up' : 'chevron-down'} label={all ? tfl.less : tfl.others(items.length - first)} aria-expanded={all} onPress={() => setAll(!all)} style={{ alignSelf: 'center' }} /> : null}
    </>
  );
}

/** A long history: the newest `first`, then `page` more at each tap, down to the oldest. */
export function Paged<T>({ items, first, page, full, onMore, children }: { items: T[]; first: number; page: number; /** `items` is all that was asked for: there may be more to fetch. */ full?: boolean; /** Told how many are now wanted on screen. */ onMore?: (shown: number) => void; children: (item: T, index: number) => ReactNode }) {
  const [shown, setShown] = useState(first);
  // One line more is shown rather than announced.
  const end = items.length > shown + 1 ? shown : Math.min(items.length, full ? shown : items.length);
  const left = items.length - end;
  return (
    <>
      {items.slice(0, end).map(children)}
      {left || full ? (
        <Button
          compact
          variant="ghost"
          icon="chevron-down"
          // Not all fetched: how many remain isn't known.
          label={full ? tfl.seeMore : left > page ? tfl.older(page, left) : tfl.others(left)}
          onPress={() => (setShown(end + page), onMore?.(end + page))}
          style={{ alignSelf: 'center' }}
        />
      ) : null}
      {shown > first ? <Button compact variant="ghost" icon="chevron-up" label={tfl.less} onPress={() => setShown(first)} style={{ alignSelf: 'center' }} /> : null}
    </>
  );
}

/** A card closed on its title: what is rarely changed waits there, with what it is set to. */
export function FoldCard({ title, hint, testID, children }: { title: string; hint?: string | null; testID?: string; children: ReactNode }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <Card testID={testID} style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 12, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: pressed ? c.bgMuted : 'transparent' })}>
        <View style={{ flex: 1 }}>
          <Body style={{ fontFamily: font.textMedium }}>{title}</Body>
          {hint && !open ? <Muted numberOfLines={1} style={{ fontSize: 13 }}>{hint}</Muted> : null}
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
      </Pressable>
      {open ? <View style={{ gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.lg }}>{children}</View> : null}
    </Card>
  );
}

/**
 * Which of a long list of choices to show: the ones already made when the page opened and any made since;
 * all of them when nothing was chosen yet, or once asked for. Nothing moves under the finger.
 */
export function useChosenFirst<K extends string>(ids: readonly K[], chosen: readonly K[], showAll: boolean) {
  const [first] = useState(() => [...chosen]);
  const [all, setAll] = useState(showAll);
  const shown = all ? ids : ids.filter((id) => first.includes(id) || chosen.includes(id));
  return { shown, more: ids.length - shown.length, open: () => setAll(true) };
}

export type LinkRow = { key: string; icon: IconName; label: string; hint?: string; onPress: () => void };

/** Rows that each open something, under one title. Nothing when there are none. */
export function LinkGroup({ title, rows }: { title: string; rows: LinkRow[] }) {
  const c = usePalette();
  if (!rows.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Eyebrow>{title}</Eyebrow>
      <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
        {rows.map((r, i) => (
          <Pressable
            key={r.key}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={r.onPress}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: size.tap + 12, paddingHorizontal: space.md, paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.accentSoft : 'transparent' })}>
            <Icon name={r.icon} size={20} color={c.accentText} />
            <View style={{ flex: 1 }}>
              <Body style={{ fontFamily: font.textMedium, fontSize: 15 }}>{r.label}</Body>
              {r.hint ? <Muted style={{ fontSize: 13 }}>{r.hint}</Muted> : null}
            </View>
            <Icon name="chevron-forward" size={16} color={c.muted} />
          </Pressable>
        ))}
      </Card>
    </View>
  );
}
