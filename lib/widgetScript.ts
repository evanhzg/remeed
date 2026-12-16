// The Scriptable script the owner pastes on their iPhone: it reads the widget
// feed (supabase/functions/widget) with its own token and draws a small or
// medium home-screen widget. Generated per token by components/WidgetCard.tsx.

export type ScriptOptions = { feedUrl: string; token: string; appUrl: string; lang: 'fr' | 'en' };

const BODY = String.raw`
const T = LANG === 'fr'
  ? { offline: 'Hors ligne', basalDone: 'Lente ✓', basal: 'Lente', nothing: 'Rien à faire', ago: 'il y a', pump: 'Pompe', old: 'données anciennes' }
  : { offline: 'Offline', basalDone: 'Basal ✓', basal: 'Basal', nothing: 'Nothing due', ago: '', pump: 'Pump', old: 'old data' };

const fm = FileManager.local();
const cachePath = fm.joinPath(fm.cacheDirectory(), 'remeed-widget.json');

async function load() {
  try {
    const req = new Request(FEED_URL);
    req.headers = { 'x-widget-token': TOKEN };
    req.timeoutInterval = 15;
    const feed = await req.loadJSON();
    if (req.response.statusCode !== 200 || !feed || feed.v !== 1) throw new Error(String(req.response.statusCode));
    fm.writeString(cachePath, JSON.stringify(feed));
    return { feed, offline: false };
  } catch (e) {
    if (fm.fileExists(cachePath)) return { feed: JSON.parse(fm.readString(cachePath)), offline: true };
    return { feed: null, offline: true };
  }
}

const ink = Color.dynamic(new Color('#1e1e1e'), new Color('#f2f2f2'));
const muted = Color.dynamic(new Color('#6b6b6b'), new Color('#9a9a9a'));
const bg = Color.dynamic(new Color('#ffffff'), new Color('#141416'));
const RANGE = {
  veryLow: Color.dynamic(new Color('#c4231b'), new Color('#f87171')),
  low: Color.dynamic(new Color('#c4231b'), new Color('#f87171')),
  in: Color.dynamic(new Color('#00784b'), new Color('#34d399')),
  high: Color.dynamic(new Color('#a15c00'), new Color('#fbbf24')),
  veryHigh: Color.dynamic(new Color('#a15c00'), new Color('#fbbf24')),
};
const warn = Color.dynamic(new Color('#a15c00'), new Color('#fbbf24'));

function text(stack, s, size, color, weight) {
  const t = stack.addText(s);
  t.font = weight === 'bold' ? Font.boldRoundedSystemFont(size) : weight === 'mono' ? Font.semiboldMonospacedSystemFont(size) : Font.systemFont(size);
  t.textColor = color || ink;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function glucoseBlock(stack, feed) {
  const g = feed.glucose;
  if (!g) {
    text(stack, '—', 40, muted, 'bold');
    return;
  }
  const row = stack.addStack();
  row.centerAlignContent();
  text(row, g.text, 40, RANGE[g.range] || ink, 'bold');
  row.addSpacer(4);
  if (g.arrow) text(row, g.arrow, 22, RANGE[g.range] || ink, 'bold');
  const line = stack.addStack();
  line.centerAlignContent();
  text(line, g.unit + ' · ', 11, muted);
  // Updates by itself between refreshes: "5 min", "12 min"…
  const when = new Date(new Date(feed.at).getTime() - g.minutes * 60000);
  const d = line.addDate(when);
  d.applyRelativeStyle();
  d.font = Font.systemFont(11);
  d.textColor = muted;
  d.lineLimit = 1;
}

function basalLine(stack, feed) {
  if (feed.basal.done) text(stack, T.basalDone, 13, RANGE.in, 'bold');
  else text(stack, T.basal + (feed.basal.due ? ' ' + feed.basal.due : ''), 13, warn, 'bold');
}

function build(feed, offline) {
  const w = new ListWidget();
  w.backgroundColor = bg;
  w.url = APP_URL;
  w.setPadding(12, 14, 12, 14);
  // Ask iOS for a refresh in 5 minutes (it decides; usually 5–15).
  w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
  const family = config.widgetFamily || 'medium';

  if (!feed) {
    text(w, 'remeed', 14, ink, 'bold');
    w.addSpacer(4);
    text(w, T.offline, 12, muted);
    return w;
  }

  if (family === 'small') {
    glucoseBlock(w, feed);
    w.addSpacer();
    basalLine(w, feed);
    const first = feed.next[0] || feed.stock[0];
    if (first) text(w, first.title ? first.when + ' · ' + first.title : first.name + ' · ' + first.text, 11, first.late || first.now ? warn : muted);
    if (offline) text(w, T.offline, 10, muted);
    return w;
  }

  const row = w.addStack();
  const left = row.addStack();
  left.layoutVertically();
  left.size = new Size(120, 0);
  glucoseBlock(left, feed);
  left.addSpacer();
  basalLine(left, feed);
  if (feed.pump) {
    const p = feed.pump;
    const bits = [];
    if (p.reservoir !== undefined) bits.push(p.reservoir + ' U');
    if (p.battery !== undefined) bits.push(p.battery + ' %');
    if (bits.length) text(left, T.pump + ' ' + bits.join(' · '), 10, p.stale ? warn : muted);
  }
  row.addSpacer(10);
  const right = row.addStack();
  right.layoutVertically();
  const lines = [];
  for (const n of feed.next) lines.push({ a: n.when, b: n.title, hot: n.late });
  for (const s of feed.stock) lines.push({ a: s.text, b: s.name, hot: s.now });
  if (!lines.length) text(right, T.nothing, 12, muted);
  for (const l of lines.slice(0, 5)) {
    const r = right.addStack();
    r.centerAlignContent();
    text(r, l.a, 11, l.hot ? warn : muted, 'mono');
    r.addSpacer(6);
    text(r, l.b, 12, ink);
    right.addSpacer(3);
  }
  right.addSpacer();
  if (offline) text(right, T.offline + ' · ' + T.old, 10, muted);
  return w;
}

const { feed, offline } = await load();
const widget = build(feed, offline);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
`;

/** The full script, with this widget's address and token baked in. */
export function widgetScript(o: ScriptOptions): string {
  const header = [
    '// remeed — home-screen widget for Scriptable (https://scriptable.app).',
    '// Keep this script private: it holds the key to your remeed summary.',
    '// Revoke it any time in remeed → Réglages → Widget.',
    `const FEED_URL = ${JSON.stringify(o.feedUrl)};`,
    `const TOKEN = ${JSON.stringify(o.token)};`,
    `const APP_URL = ${JSON.stringify(o.appUrl)};`,
    `const LANG = ${JSON.stringify(o.lang)};`,
  ];
  return header.join('\n') + '\n' + BODY.trimStart();
}
