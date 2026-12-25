import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, View } from 'react-native';
import { Body, Button, Icon, Mono, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { tst } from '@/lib/i18n';
import { dropItem, dropSection, nudgeItem, nudgeSection, numberOf, type Row, rowsOf, type Section } from '@/lib/outline';

/** Every row has the same height, so a place on the screen is a place in the list. */
const H = 56;
/** Closer than this to the top or bottom of the window, the page scrolls along. */
const EDGE = 110;

type Props = {
  sections: Section[];
  /** The text of an element. */
  label: (id: string) => string;
  /** The heading of the elements outside any chapter. */
  noSection: string;
  onChange: (next: Section[]) => void;
};

const keyOf = (r: Row) => (r.type === 'item' ? `i:${r.id}` : `s:${r.key}`);

/** The nearest scrolling box around an element (web). */
export function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let x = el?.parentElement ?? null; x; x = x.parentElement) {
    if (x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)) return x;
  }
  return null;
}

/** Chapters and elements as rows to drag by their handle, or to move with the arrows. A chapter takes its elements along. */
export function Reorder({ sections, label, noSection, onChange }: Props) {
  const c = usePalette();
  const [dragged, setDrag] = useState<{ key: string; dy: number } | null>(null);
  const start = useMemo(() => rowsOf(sections), [sections]);
  const tops = new Map(start.map((r, i) => [keyOf(r), i]));

  const preview = (d: { key: string; dy: number }): Section[] => {
    const top = tops.get(d.key);
    if (top === undefined) return sections;
    const at = top + d.dy / H;
    return d.key.startsWith('i:') ? dropItem(sections, d.key.slice(2), at) : dropSection(sections, d.key.slice(2), at);
  };
  // Gone meanwhile (deleted on another device): nothing is dragged any more.
  const drag = dragged && tops.has(dragged.key) ? dragged : null;
  const shown = drag ? preview(drag) : sections;
  const rows = rowsOf(shown);
  const places = new Map(rows.map((r, i) => [keyOf(r), i]));
  // A chapter under the finger carries its elements.
  const carried = new Set(drag?.key.startsWith('s:') ? (sections.find((s) => s.key === drag.key.slice(2))?.ids ?? []).map((id) => `i:${id}`) : []);

  // The handlers live as long as the drag: they read the latest of everything here.
  const live = useRef({ preview, onChange });
  live.current = { preview, onChange };
  const move = (key: string, dy: number) => setDrag({ key, dy });
  const drop = (key: string, dy: number) => {
    const next = live.current.preview({ key, dy });
    setDrag(null);
    live.current.onChange(next);
  };

  return (
    <View testID="reorder" style={{ height: rows.length * H }}>
      {/* In the order of the list as it is kept, which is what Tab and a screen reader follow. During a drag only
          the positions change, so nothing is remounted or moved in the tree. */}
      {start.map((r) => {
        const key = keyOf(r);
        const held = drag?.key === key || carried.has(key);
        const y = held ? tops.get(key)! * H + drag!.dy : places.get(key)! * H;
        const now = rows[places.get(key)!];
        const si = r.type === 'section' ? shown.findIndex((s) => s.key === r.key) : (now as Extract<Row, { type: 'item' }>).section;
        const heads = shown.some((s) => s.key);
        const loose = r.type === 'section' && !r.key;
        const name = r.type === 'section' ? r.key || noSection : label(r.id);
        const n = r.type === 'section' ? (loose ? '' : String(si + 1)) : numberOf(heads && shown[si].key ? si : undefined, shown[si].ids.indexOf(r.id));
        const nudge = (dir: -1 | 1) => (r.type === 'section' ? nudgeSection(sections, r.key, dir) : nudgeItem(sections, r.id, dir));
        return (
          <View
            key={key}
            testID="reorder-row"
            style={[
              { position: 'absolute', left: 0, right: 0, top: 0, height: H, flexDirection: 'row', alignItems: 'center', gap: space.xs, transform: [{ translateY: y }], borderBottomWidth: 1, borderBottomColor: c.line },
              held && { zIndex: 2, backgroundColor: c.surface, borderRadius: radius.md, boxShadow: c.shadowRaised },
              !held && Platform.OS === 'web' && ({ transitionProperty: 'transform', transitionDuration: '160ms' } as object),
            ]}>
            {loose ? <View style={{ width: size.icon }} /> : <Handle name={name} onMove={(dy) => move(key, dy)} onEnd={(dy) => drop(key, dy)} />}
            <Mono style={{ minWidth: 28, color: r.type === 'section' ? c.accentText : c.muted, fontSize: 13 }}>{n}</Mono>
            <Body numberOfLines={1} style={[{ flex: 1 }, r.type === 'section' && { fontFamily: font.textMedium }, loose && { color: c.muted }]}>
              {name}
            </Body>
            {!loose && (
              <>
                <Button compact variant="ghost" icon="chevron-up" accessibilityLabel={tst.up(name)} disabled={!nudge(-1)} onPress={() => onChange(nudge(-1)!)} style={!nudge(-1) && { opacity: 0.3 }} />
                <Button compact variant="ghost" icon="chevron-down" accessibilityLabel={tst.down(name)} disabled={!nudge(1)} onPress={() => onChange(nudge(1)!)} style={!nudge(1) && { opacity: 0.3 }} />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** The ≡ to drag. Near an edge of the window the page scrolls, and the row keeps up with the finger. */
function Handle({ name, onMove, onEnd }: { name: string; onMove: (dy: number) => void; onEnd: (dy: number) => void }) {
  const c = usePalette();
  const box = useRef<ComponentRef<typeof View>>(null);
  const cb = useRef({ onMove, onEnd });
  cb.current = { onMove, onEnd };
  const st = useRef({ dy: 0, y: 0, from: 0, scroller: null as HTMLElement | null, timer: undefined as ReturnType<typeof setInterval> | undefined });
  useEffect(() => () => clearInterval(st.current.timer), []);
  const pan = useMemo(() => {
    const s = st.current;
    const scrolled = () => (s.scroller ? s.scroller.scrollTop - s.from : 0);
    const stop = () => {
      clearInterval(s.timer);
      s.timer = undefined;
    };
    const end = () => {
      if (s.timer === undefined) return;
      stop();
      cb.current.onEnd(s.dy + scrolled());
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        s.dy = 0;
        s.y = e.nativeEvent.pageY;
        s.scroller = Platform.OS === 'web' ? scrollerOf(box.current as unknown as HTMLElement) : null;
        s.from = s.scroller?.scrollTop ?? 0;
        stop();
        s.timer = setInterval(() => {
          if (!s.scroller) return;
          const before = s.scroller.scrollTop;
          const by = s.y < EDGE ? -8 : s.y > window.innerHeight - EDGE ? 8 : 0;
          if (by && s.dy) s.scroller.scrollTop = before + by;
          if (s.scroller.scrollTop !== before) cb.current.onMove(s.dy + scrolled());
        }, 16);
        cb.current.onMove(0);
      },
      onPanResponderMove: (_, g) => {
        s.dy = g.dy;
        s.y = g.moveY;
        cb.current.onMove(g.dy + scrolled());
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);
  return (
    <View
      ref={box}
      aria-hidden
      testID={`drag-${name}`}
      {...pan.panHandlers}
      style={[{ width: size.icon, height: H, alignItems: 'center', justifyContent: 'center' }, Platform.OS === 'web' && ({ touchAction: 'none', cursor: 'grab', userSelect: 'none' } as object)]}>
      <Icon name="reorder-three-outline" size={24} color={c.muted} />
    </View>
  );
}
