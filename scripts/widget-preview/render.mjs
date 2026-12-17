// Draws the widget at iPhone point sizes into docs/widget/*.png.
// An approximation of iOS: good for layout and colour, not for exact fonts.
//   node --experimental-strip-types scripts/widget-preview/render.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { widgetScript } from '../../lib/widgetScript.ts';
import { runWidget } from './fake.mjs';
import { samples } from './samples.mjs';

// Points on a 430 pt iPhone, then on a 390 pt one (the tighter fit).
const SIZES = {
  wide: { small: [170, 170], medium: [364, 170], large: [364, 382], accessoryRectangular: [172, 76], accessoryCircular: [76, 76] },
  narrow: { small: [158, 158], medium: [338, 158], large: [338, 354] },
};
const SYMBOLS = { calendar: '▦', 'shippingbox.fill': '▣', target: '◎', 'checkmark.circle.fill': '✔', 'checkmark.circle': '✓', 'clock.fill': '◷', 'square.and.pencil': '✎' };

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const css = (c, dark) => {
  const x = c.light ? (dark ? c.dark : c.light) : c;
  return x.alpha === 1 ? x.hex : x.hex + Math.round(x.alpha * 255).toString(16).padStart(2, '0');
};

function svg({ drawing }, size) {
  const shapes = drawing.map((s) => {
    if (s.type === 'ellipse') {
      const r = s.rect;
      return `<ellipse cx="${r.x + r.width / 2}" cy="${r.y + r.height / 2}" rx="${r.width / 2}" ry="${r.height / 2}" fill="${css(s.fill)}"/>`;
    }
    const rect = s.ops.find((o) => o[0] === 'R');
    if (rect) return `<rect x="${rect[1].x}" y="${rect[1].y}" width="${rect[1].width}" height="${rect[1].height}" rx="${rect[2]}" fill="${css(s.fill)}"/>`;
    const d = s.ops.map((o) => `${o[0]}${o[1]},${o[2]}`).join(' ');
    return `<path d="${d}" fill="none" stroke="${css(s.stroke)}" stroke-width="${s.width}" stroke-linecap="round"/>`;
  });
  return `<svg width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">${shapes.join('')}</svg>`;
}

function age(date) {
  const min = Math.max(0, Math.round((Date.now() - date.getTime()) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

// As in SwiftUI, a flexible spacer in a column takes the height that is left.
const grows = (n) =>
  n.kind === 'stack' && !n.size?.height && ((n.direction === 'column' && n.children.some((c) => c.kind === 'spacer' && c.length === undefined)) || n.children.some(grows));

function html(node, dark, parent) {
  if (node.kind === 'spacer') {
    const s = node.length === undefined ? 'flex:1 1 0;min-width:0;min-height:0' : `flex:0 0 ${node.length}px`;
    return `<i style="${s}"></i>`;
  }
  if (node.kind === 'text' || node.kind === 'date') {
    const text = node.kind === 'date' ? age(node.date) : node.text;
    return `<span style="font-size:${node.font.size}px;font-weight:${node.font.weight};color:${css(node.textColor, dark)}">${esc(text)}</span>`;
  }
  if (node.kind === 'image') {
    const { width, height } = node.imageSize;
    if (node.image.symbol)
      return `<b style="width:${width}px;height:${height}px;font-size:${height}px;color:${css(node.tintColor, dark)}">${SYMBOLS[node.image.symbol] ?? '?'}</b>`;
    return svg(node.image, node.imageSize);
  }
  const style = [`flex-direction:${node.direction}`];
  if (node.direction === 'row') style.push(`align-items:${node.align}`);
  // In a column, a row spans the width so that its spacers can push.
  if (parent === 'column') style.push('align-self:stretch');
  if (grows(node)) style.push(parent === 'column' ? 'flex:1 0 auto' : 'align-self:stretch');
  if (node.size?.width) style.push(`width:${node.size.width}px`, 'flex:0 0 auto');
  if (node.size?.height) style.push(`height:${node.size.height}px`);
  if (node.padding) style.push(`padding:${node.padding.map((p) => `${p}px`).join(' ')}`);
  if (node.backgroundColor) style.push(`background:${css(node.backgroundColor, dark)}`);
  if (node.cornerRadius) style.push(`border-radius:${node.cornerRadius}px`);
  return `<div style="${style.join(';')}">${node.children.map((c) => html(c, dark, node.direction)).join('')}</div>`;
}

async function card(sample, family, [width, height], dark, screen) {
  const code = widgetScript({ feedUrl: 'https://x/feed', token: 't', appUrl: 'https://x/', lang: 'fr' });
  const { widget } = await runWidget(code, { response: { status: 200, body: sample }, family, dark, screen });
  const locked = family.startsWith('accessory');
  const bg = locked ? '#3a4266' : css(widget.backgroundColor, dark);
  const radius = family === 'accessoryCircular' ? 38 : locked ? 12 : 24;
  const pad = widget.padding ? widget.padding.map((p) => `${p}px`).join(' ') : '4px';
  const body = widget.children.map((c) => html(c, dark, 'column')).join('');
  return `<figure><section style="width:${width}px;height:${height}px;background:${bg};border-radius:${radius}px;padding:${pad}">${body}</section><figcaption>${family} ${width}×${height}${dark ? ' · dark' : ''}</figcaption></figure>`;
}

const page = (cards, dark) => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:16px;background:${dark ? '#000' : '#cfd3dc'};color:${dark ? '#aaa' : '#333'};font:12px ui-rounded,"SF Pro Rounded",Nunito,system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;width:768px}
figure{margin:0}figcaption{margin-top:4px}
section{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;overflow:hidden}
div{display:flex;box-sizing:border-box;min-width:0;flex-shrink:0}
span{line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
b{display:flex;align-items:center;justify-content:center;line-height:1;font-weight:400;flex:0 0 auto}
i{display:block}svg{display:block;flex:0 0 auto}
</style>${cards.join('')}`;

const out = new URL('../../docs/widget/', import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
const feeds = samples();
for (const [fit, sizes] of Object.entries(SIZES))
  for (const [state, feed] of Object.entries(feeds))
    for (const dark of [false, true]) {
      const cards = [];
      for (const [family, size] of Object.entries(sizes)) cards.push(await card(feed, family, size, dark, fit === 'wide' ? 430 : 390));
      await tab.setContent(page(cards, dark));
      // What does not fit is cut off on the phone too: say so.
      const over = await tab.$$eval('section', (all) =>
        all.map((s, i) => [i, Math.max(s.scrollHeight - s.clientHeight, s.scrollWidth - s.clientWidth)]).filter(([, d]) => d > 0),
      );
      for (const [i, d] of over) console.warn(`overflow: ${fit} ${state} ${Object.keys(sizes)[i]} by ${d}px`);
      const name = `${fit}-${state}-${dark ? 'dark' : 'light'}`;
      await tab.screenshot({ path: new URL(`${name}.png`, out).pathname, fullPage: true });
    }
await browser.close();
