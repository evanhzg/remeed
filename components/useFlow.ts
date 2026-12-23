import { type RefObject, useEffect } from 'react';
import { Platform } from 'react-native';
import { useReducedMotion } from '@/components/Gummy';
import { type Edge, edgeLine, edgeOf, type Extent, pageShape, PAD, REACH, reachIn, spring, stepAside } from '@/lib/flow';

// Web: a page flows around what stands on its left edge (Today's bubbles). The cards bend their edge
// around it, and the words, icons and rows that would touch it step aside, then come back.
// Measured when the page changes; while it scrolls, only what is beside the bubbles is written to.

/** Marks a card: its edge bends, and what it holds moves on its own. */
export const flowCard = (Platform.OS === 'web' ? { dataSet: { flow: 'card' } } : null) as object | null;

/** Marks the column of a page. */
export const flowPage = (Platform.OS === 'web' ? { dataSet: { flow: 'page' } } : null) as object | null;

type Unit = Extent & { el: HTMLElement; top: number; bottom: number; origin: number; at: number; v: number };
type Box = { top: number; bottom: number; left: number };
type Ref = RefObject<unknown>;

const painted = (s: CSSStyleDeclaration) => (s.backgroundColor !== 'transparent' && !/,\s*0\)$/.test(s.backgroundColor)) || parseFloat(s.borderLeftWidth) > 0;

/** From where to where an element really draws: its words and pictures, not its empty room. */
function extent(node: Node): { left: number; right: number } | null {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.textContent?.trim()) return null;
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    return r.width ? r : null;
  }
  if (!(node instanceof Element)) return null;
  const r = node.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  if (/^(svg|img|canvas|input|textarea|video)$/i.test(node.tagName) || painted(getComputedStyle(node))) return r;
  let all: { left: number; right: number } | null = null;
  for (const child of node.childNodes) {
    const e = extent(child);
    if (e) all = all ? { left: Math.min(all.left, e.left), right: Math.max(all.right, e.right) } : { left: e.left, right: e.right };
  }
  // Words cut by "…" go no further than their box.
  return all && { left: Math.max(all.left, r.left), right: Math.min(all.right, r.right) };
}

/** The cards of a page, and the smallest things in it that can move without running into their neighbour. */
function survey(page: HTMLElement): { units: Unit[]; cards: Box[] } {
  const units: Unit[] = [];
  const cards: Box[] = [];
  const near = REACH + PAD;
  const origin = page.getBoundingClientRect();
  const visit = (el: HTMLElement, limit: number) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.left - origin.left > near) return;
    const style = getComputedStyle(el);
    // Drawings behind a card's words stay where they are.
    if (style.position === 'absolute' && el.getAttribute('aria-hidden') === 'true') return;
    const kids = [...el.children].filter((k): k is HTMLElement => k instanceof HTMLElement);
    if (el.dataset.flow === 'card') {
      cards.push({ top: r.top - origin.top, bottom: r.bottom - origin.top, left: r.left - origin.left });
      for (const k of kids) visit(k, r.right - origin.left - PAD);
      return;
    }
    const words = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    const goIn = () => {
      if (!kids.length || words || painted(style)) return false;
      if (!/flex/.test(style.display) || !style.flexDirection.startsWith('row') || el.querySelector('[data-flow="card"]')) {
        kids.forEach((k) => visit(k, limit));
        return true;
      }
      // A row moves whole, unless its first thing has room before the next.
      const [first, second] = kids.map((k) => ({ k, e: extent(k) })).filter((x) => x.e);
      if (!first || (second && first.e!.right + near > second.e!.left)) return false;
      visit(first.k, second ? second.e!.left - origin.left - PAD : limit);
      return true;
    };
    if (goIn()) return;
    const e = extent(el);
    if (!e || e.left - origin.left > near) return;
    units.push({ el, top: r.top - origin.top, bottom: r.bottom - origin.top, left: e.left - origin.left, right: e.right - origin.left, limit: Math.max(limit, e.right - origin.left), origin: e.right - r.left, at: 0, v: 0 });
  };
  visit(page, origin.width);
  return { units, cards };
}

function place(u: Unit, push: number) {
  if (Math.abs(push) < 0.05) {
    u.el.style.removeProperty('translate');
    u.el.style.removeProperty('scale');
    u.el.style.removeProperty('transform-origin');
    return;
  }
  const { shift, scale } = stepAside(u, push);
  // Their own properties: a pressed button's transform is left alone.
  u.el.style.setProperty('translate', `${shift.toFixed(2)}px 0`);
  u.el.style.setProperty('scale', `${scale.toFixed(4)} 1`);
  u.el.style.setProperty('transform-origin', `${u.origin.toFixed(1)}px 50%`);
}

const SVG = 'http://www.w3.org/2000/svg';
let ids = 0;
/** The line of the cards along their bent edge: one per card in reach, cut at its top and bottom. */
function rimOf(host: HTMLElement) {
  const id = `flow-${++ids}`;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', String(REACH + 4));
  svg.setAttribute('height', '100%');
  svg.style.display = 'block';
  const clip = document.createElementNS(SVG, 'clipPath');
  clip.id = id;
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('clip-path', `url(#${id})`);
  svg.append(clip, path);
  host.append(svg);
  const windows: SVGRectElement[] = [];
  return {
    bend: (e: Edge) => path.setAttribute('d', e.x.length ? edgeLine(e) : ''),
    show: (seen: Box[]) => {
      while (windows.length < seen.length) {
        const w = document.createElementNS(SVG, 'rect');
        w.setAttribute('width', '99');
        clip.append(w);
        windows.push(w);
      }
      windows.forEach((w, i) => {
        const b = seen[i];
        w.setAttribute('x', String(b?.left ?? 0));
        w.setAttribute('y', String(b?.top ?? 0));
        w.setAttribute('height', String(b ? b.bottom - b.top : 0));
      });
    },
    remove: () => svg.remove(),
  };
}

/** `scroller`: a ScrollView. `page`: the column in it. `aside`: what stands on the edge, its things one under the other. `rim`: an empty view over the page. */
export function useFlow(on: boolean, scroller: RefObject<{ getScrollableNode?: () => unknown } | null>, page: Ref, aside: Ref, rim: Ref) {
  const reduced = useReducedMotion();
  useEffect(() => {
    const box = scroller.current?.getScrollableNode?.() as HTMLElement | undefined;
    const [column, side, over] = [page.current, aside.current, rim.current] as (HTMLElement | null)[];
    if (Platform.OS !== 'web' || !on || !box || !column || !side || !over || typeof ResizeObserver === 'undefined') return;
    const line = rimOf(over);
    let edge: Edge = edgeOf([]);
    let units: Unit[] = [];
    let cards: Box[] = [];
    let live = new Set<Unit>();
    /** The column's top in the scroller, at rest, and how far it is from its left edge. */
    let [head, inset] = [0, 0];
    let [frame, last] = [0, 0];

    const step = (now: number) => {
      frame = 0;
      const dt = Math.min(1 / 40, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      const y = head - box.scrollTop;
      const moving = new Set<Unit>();
      let again = false;
      for (const u of units) {
        const inReach = u.bottom + y > edge.from && u.top + y < edge.to;
        if (!inReach && !live.has(u)) continue;
        const reach = inReach ? reachIn(edge, u.top + y, u.bottom + y) : 0;
        const to = reach ? Math.max(0, reach + PAD - (u.left + inset)) * Math.min(1, reach / 12) : 0;
        if (reduced) u.at = to;
        else [u.at, u.v] = spring(u.at, u.v, to, dt);
        if (Math.abs(u.at - to) < 0.1 && Math.abs(u.v) < 2) [u.at, u.v] = [to, 0];
        else again = true;
        place(u, u.at);
        if (u.at || u.v) moving.add(u);
      }
      live = moving;
      line.show(cards.flatMap((b) => (b.bottom + y > edge.from && b.top + y < edge.to ? [{ top: b.top + y, bottom: b.bottom + y, left: b.left + inset }] : [])));
      if (again) frame = requestAnimationFrame(step);
      else last = 0;
    };
    const wake = () => {
      frame ||= requestAnimationFrame(step);
    };

    const measure = () => {
      if (!column.offsetHeight) return;
      const was = new Map(units.map((u) => [u.el, u]));
      // Measured at rest, and put back before anything is drawn.
      units.forEach((u) => place(u, 0));
      const [b, p] = [box.getBoundingClientRect(), column.getBoundingClientRect()];
      [head, inset] = [p.top - b.top + box.scrollTop, p.left - b.left];
      const column2 = side.firstElementChild;
      edge = edgeOf(inset < REACH + PAD ? [...(column2?.children ?? [])].map((k) => ((k as HTMLElement).offsetTop + (k as HTMLElement).offsetHeight / 2) + side.offsetTop) : []);
      ({ units, cards } = survey(column));
      live = new Set();
      for (const u of units) {
        const old = was.get(u.el);
        if (!old?.at) continue;
        [u.at, u.v] = [old.at, old.v];
        place(u, u.at);
        live.add(u);
      }
      box.style.clipPath = edge.x.length ? `path('${pageShape(edge)}')` : '';
      line.bend(edge);
      wake();
    };
    let due = 0;
    const later = () => {
      due ||= requestAnimationFrame(() => {
        due = 0;
        measure();
      });
    };
    const size = new ResizeObserver(later);
    size.observe(column);
    size.observe(side);
    const change = new MutationObserver(later);
    change.observe(column, { childList: true, characterData: true, subtree: true });
    box.addEventListener('scroll', wake, { passive: true });
    later();
    return () => {
      size.disconnect();
      change.disconnect();
      box.removeEventListener('scroll', wake);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(due);
      units.forEach((u) => place(u, 0));
      box.style.clipPath = '';
      line.remove();
    };
  }, [on, reduced]);
}
