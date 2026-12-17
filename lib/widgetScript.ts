// The Scriptable script the owner pastes on their iPhone: it reads the widget
// feed (supabase/functions/widget) with its own token and draws a small,
// medium or large home-screen widget, or a lock-screen one. Generated per
// token by components/WidgetCard.tsx. Preview it with scripts/widget-preview.

export type ScriptOptions = { feedUrl: string; token: string; appUrl: string; lang: 'fr' | 'en' };

const BODY = String.raw`
const T = LANG === 'fr'
  ? { offline: 'Hors ligne', basal: 'Lente', basalPump: 'Basale', basalDone: ' faite', nothing: 'Rien de prévu', stockOk: 'Stock au complet', noSpark: 'Pas de courbe', sensor: 'Capteur à changer', ago: 'il y a ', agoEnd: '', updated: 'maj ', iob: 'Insuline active', reservoir: 'Réservoir', battery: 'Pile pompe', active: 'actives', notice: 'Rappel, pas un avis médical.' }
  : { offline: 'Offline', basal: 'Basal', basalPump: 'Basal', basalDone: ' done', nothing: 'Nothing due', stockOk: 'Stock is fine', noSpark: 'No curve', sensor: 'Change sensor', ago: '', agoEnd: ' ago', updated: 'updated ', iob: 'Active insulin', reservoir: 'Reservoir', battery: 'Pump battery', active: 'active', notice: 'A reminder, not medical advice.' };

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

// The app's colours (constants/theme.ts): warm paper by day, ink blue by night.
const duo = (l, d) => Color.dynamic(new Color(l), new Color(d));
const C = {
  bg: duo('#f6f4ef', '#0b0e1c'),
  surface: duo('#fffefb', '#171d38'),
  ink: duo('#171a2c', '#eef0f8'),
  muted: duo('#646779', '#9095b0'),
  accent: duo('#0016d7', '#9aa4ff'),
  warm: duo('#b0431b', '#ff9c6b'),
  ok: duo('#00754a', '#3ad39a'),
  warn: duo('#975400', '#f5b547'),
  bad: duo('#c0211a', '#ff6f66'),
};
const RANGE = { veryLow: C.bad, low: C.bad, in: C.ok, high: C.warn, veryHigh: C.warn };

const url = (path) => APP_URL + path;
// The room inside a medium or large widget: bigger iPhones have bigger widgets.
const INNER = Device.screenSize().width >= 414 ? 332 : 306;

function font(size, weight) {
  if (weight === 'bold') return Font.boldRoundedSystemFont(size);
  if (weight === 'semi') return Font.semiboldRoundedSystemFont(size);
  return Font.mediumRoundedSystemFont(size);
}

function text(stack, s, size, color, weight) {
  const t = stack.addText(String(s));
  t.font = font(size, weight);
  t.textColor = color || C.ink;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function row(parent, path) {
  const r = parent.addStack();
  r.layoutHorizontally();
  r.centerAlignContent();
  if (path !== undefined) r.url = url(path);
  return r;
}

function column(parent, width, path) {
  const c = parent.addStack();
  c.layoutVertically();
  if (width) c.size = new Size(width, 0);
  if (path !== undefined) c.url = url(path);
  return c;
}

function icon(stack, name, size, color) {
  const i = stack.addImage(SFSymbol.named(name).image);
  i.imageSize = new Size(size, size);
  i.tintColor = color;
}

// "il y a 4 min", counting by itself between two refreshes.
function since(stack, before, when, size, color) {
  if (before) {
    text(stack, before.trim(), size, color);
    stack.addSpacer(3);
  }
  const d = stack.addDate(when);
  d.applyRelativeStyle();
  d.font = font(size);
  d.textColor = color;
  d.lineLimit = 1;
  d.minimumScaleFactor = 0.7;
  if (T.agoEnd) {
    stack.addSpacer(3);
    text(stack, T.agoEnd.trim(), size, color);
  }
}

const readingTime = (feed) => new Date(Date.parse(feed.at) - feed.glucose.minutes * 60000);
// A cached reading gets old: then it loses its range colour.
const isOld = (feed) => Date.now() - readingTime(feed).getTime() > 20 * 60000;
const glucoseColor = (feed) => (isOld(feed) ? C.muted : RANGE[feed.glucose.range] || C.ink);
const sensorDue = (feed) => !!feed.pump && feed.pump.sensorHours === 0 && !(feed.glucose && feed.glucose.sensor);

function glucose(parent, feed, size, offline) {
  const box = column(parent, 0, '');
  const g = feed.glucose;
  const line = row(box);
  if (g) {
    text(line, g.text, size, glucoseColor(feed), 'bold');
    if (g.arrow) {
      line.addSpacer(4);
      text(line, g.arrow, Math.round(size * 0.55), glucoseColor(feed), 'bold');
    }
  } else text(line, '—', size, C.muted, 'bold');
  const age = row(box);
  if (sensorDue(feed)) text(age, T.sensor, 11, C.warm, 'semi');
  else if (g) since(age, g.unit + ' · ' + T.ago, readingTime(feed), 11, C.muted);
  else text(age, offline ? T.offline : 'mg/dL', 11, C.muted);
}

// The last 3 h. Drawn in mid tones that read on both backgrounds: Scriptable
// cannot make a drawing switch with the system the way its text does.
function sparkImage(feed, width, height) {
  const dark = Device.isUsingDarkAppearance();
  const ink = dark
    ? { in: '#3ad39a', low: '#ff6f66', high: '#f5b547', band: '#3ad39a', grid: '#9095b0' }
    : { in: '#00935d', low: '#d6342d', high: '#c07200', band: '#00935d', grid: '#8b8577' };
  const [low, high] = feed.target || [70, 180];
  const values = feed.spark.map((p) => p[1]);
  const min = Math.min(low - 20, ...values);
  const max = Math.max(high + 30, ...values);
  const x = (ago) => 3 + (1 - ago / 180) * (width - 7);
  const y = (v) => 3 + (1 - (v - min) / (max - min)) * (height - 6);
  const color = (v) => new Color(v < low ? ink.low : v > high ? ink.high : ink.in);
  const dc = new DrawContext();
  dc.size = new Size(width, height);
  dc.opaque = false;
  dc.respectScreenScale = true;
  dc.setFillColor(new Color(ink.band, 0.13));
  const band = new Path();
  band.addRoundedRect(new Rect(0, y(high), width, y(low) - y(high)), 4, 4);
  dc.addPath(band);
  dc.fillPath();
  let prev = null;
  for (const [ago, v] of feed.spark) {
    if (prev && prev[0] - ago <= 16) {
      const path = new Path();
      path.move(new Point(x(prev[0]), y(prev[1])));
      path.addLine(new Point(x(ago), y(v)));
      dc.addPath(path);
      dc.setStrokeColor(color((v + prev[1]) / 2));
      dc.setLineWidth(2.5);
      dc.strokePath();
    }
    dc.setFillColor(color(v));
    dc.fillEllipse(new Rect(x(ago) - 1.25, y(v) - 1.25, 2.5, 2.5));
    prev = [ago, v];
  }
  if (prev) {
    dc.setFillColor(color(prev[1]));
    dc.fillEllipse(new Rect(x(prev[0]) - 3, y(prev[1]) - 3, 6, 6));
  }
  return dc.getImage();
}

function sparkline(parent, feed, width, height) {
  const box = row(parent, '');
  if (feed.spark && feed.spark.length > 1) {
    const i = box.addImage(sparkImage(feed, width, height));
    i.imageSize = new Size(width, height);
    return;
  }
  // Same room, said quietly.
  box.size = new Size(width, height);
  box.backgroundColor = C.surface;
  box.cornerRadius = 8;
  box.addSpacer();
  text(box, T.noSpark, 11, C.muted);
  box.addSpacer();
}

const basalName = (feed) => (feed.basal.pump ? T.basalPump : T.basal);

function basalRow(parent, feed, size) {
  const r = row(parent, 'plan');
  const done = feed.basal.done;
  icon(r, done ? 'checkmark.circle.fill' : 'clock.fill', size, done ? C.ok : C.warm);
  r.addSpacer(4);
  text(r, basalName(feed) + (done ? T.basalDone : feed.basal.due ? ' ' + feed.basal.due : ''), size, done ? C.ok : C.warm, 'bold');
}

const nextLines = (feed) => feed.next.map((n) => ({ icon: 'calendar', title: n.title, when: n.when, hot: n.late, path: 'plan' }));
const stockLines = (feed) => feed.stock.map((s) => ({ icon: 'shippingbox.fill', title: s.name, when: s.text, hot: s.now, path: 'stock' }));
const stepLines = (feed) => (feed.steps || []).map((s) => ({ icon: 'target', title: s.title, when: '', hot: s.late, path: 'plan' }));

const clip = (s, max) => (s.length > max ? s.slice(0, max - 1).trim() + '…' : s);

function item(parent, l, size) {
  const r = row(parent, l.path);
  icon(r, l.icon, size - 1, l.hot ? C.warm : l.quiet ? C.ok : C.accent);
  r.addSpacer(6);
  text(r, l.title, size, l.quiet ? C.muted : C.ink);
  r.addSpacer();
  if (l.when) text(r, l.when, size - 1, l.hot ? C.warm : C.muted, 'semi');
}

function pumpFacts(feed) {
  const p = feed.pump;
  if (!p) return [];
  const out = [];
  if (p.iob !== undefined) out.push({ label: T.iob, short: p.iob + ' U ' + T.active, value: p.iob + ' U' });
  if (p.reservoir !== undefined) out.push({ label: T.reservoir, short: p.reservoir + ' U', value: p.reservoir + ' U' });
  if (p.battery !== undefined) out.push({ label: T.battery, short: p.battery + ' %', value: p.battery + ' %' });
  return out;
}

function updated(parent, feed, offline, before) {
  const r = row(parent, '');
  const color = offline ? C.warn : C.muted;
  since(r, (before || '') + (offline ? T.offline + ' · ' : '') + T.updated + T.ago, new Date(feed.at), 10, color);
}

function small(w, feed, offline) {
  glucose(w, feed, 40, offline);
  w.addSpacer();
  sparkline(w, feed, 134, 34);
  w.addSpacer();
  basalRow(w, feed, 12);
  w.addSpacer(3);
  if (offline) return updated(w, feed, true);
  const first = nextLines(feed)[0] || stockLines(feed)[0] || stepLines(feed)[0];
  // No room for two columns: the time goes first, the title gives way.
  if (first) item(w, { ...first, title: (first.when ? first.when + ' · ' : '') + first.title, when: '' }, 11);
  else item(w, { icon: 'checkmark.circle', title: T.nothing, quiet: true, path: 'plan' }, 11);
}

function medium(w, feed, offline) {
  const main = row(w);
  main.topAlignContent();
  const left = column(main, 116);
  glucose(left, feed, 40, offline);
  left.addSpacer();
  sparkline(left, feed, 116, 40);
  left.addSpacer();
  basalRow(left, feed, 12);
  main.addSpacer(10);
  const right = column(main, INNER - 126);
  const facts = pumpFacts(feed);
  if (facts.length) {
    const r = row(right, '');
    text(r, facts.map((f) => f.short).join(' · '), 11, feed.pump.stale ? C.warn : C.muted, 'semi');
    r.addSpacer();
    right.addSpacer();
  }
  const next = nextLines(feed).slice(0, 3);
  const stock = stockLines(feed).slice(0, 2);
  const lines = [
    ...(next.length ? next : [{ icon: 'checkmark.circle', title: T.nothing, quiet: true, path: 'plan' }]),
    ...(stock.length ? stock : [{ icon: 'checkmark.circle', title: T.stockOk, quiet: true, path: 'stock' }]),
  ];
  // Goal steps take the room that is left.
  lines.push(...stepLines(feed).slice(0, Math.max(0, 5 - lines.length)));
  lines.forEach((l, i) => {
    if (i) right.addSpacer(3);
    // Keep the time readable: the title is what gets cut.
    item(right, { ...l, title: clip(l.title, (INNER > 306 ? 29 : 24) - (l.when || '').length) }, 12);
  });
  right.addSpacer();
  updated(right, feed, offline);
}

function tile(parent, label, value, color, path) {
  const r = row(parent, path);
  r.backgroundColor = C.surface;
  r.cornerRadius = 8;
  r.setPadding(3, 8, 3, 8);
  text(r, label, 11, C.muted);
  r.addSpacer();
  text(r, value, 12, color, 'bold');
}

function large(w, feed, offline) {
  const top = row(w);
  top.topAlignContent();
  const left = column(top, 158);
  glucose(left, feed, 52, offline);
  top.addSpacer();
  const tiles = column(top, 140);
  const b = feed.basal;
  tile(tiles, basalName(feed), b.done ? '✓' : b.due || '—', b.done ? C.ok : C.warm, 'plan');
  for (const f of pumpFacts(feed)) {
    tiles.addSpacer(3);
    tile(tiles, f.label, f.value, feed.pump.stale ? C.warn : C.ink, '');
  }

  const next = nextLines(feed).slice(0, 3);
  const stock = stockLines(feed).slice(0, 3);
  const groups = [
    next.length ? next : [{ icon: 'checkmark.circle', title: T.nothing, quiet: true, path: 'plan' }],
    stock.length ? stock : [{ icon: 'checkmark.circle', title: T.stockOk, quiet: true, path: 'stock' }],
    stepLines(feed).slice(0, 3),
  ].filter((g) => g.length);
  const rows = groups.reduce((n, g) => n + g.length, 0);
  // The curve takes what the lists leave.
  const room = Math.max(44, Math.min(140, 326 - 92 - rows * 18 - groups.length * 7 - 16));
  const height = feed.spark && feed.spark.length > 1 ? room : 64;

  w.addSpacer(8);
  sparkline(w, feed, INNER, height);
  w.addSpacer();
  groups.forEach((g, i) => {
    if (i) w.addSpacer(7);
    g.forEach((l, j) => {
      if (j) w.addSpacer(2);
      item(w, l, 13);
    });
  });
  w.addSpacer();
  updated(w, feed, offline, T.notice + ' · ');
}

// Lock screen: iOS tints these itself.
function circular(w, feed) {
  const g = feed.glucose;
  const a = row(w);
  a.addSpacer();
  text(a, g ? g.text : '—', 22, Color.white(), 'bold');
  a.addSpacer();
  const b = row(w);
  b.addSpacer();
  text(b, g ? g.arrow || 'mg/dL' : sensorDue(feed) ? '!' : 'mg/dL', g && g.arrow ? 16 : 9, Color.white(), 'semi');
  b.addSpacer();
}

function rectangular(w, feed, offline) {
  const g = feed.glucose;
  text(row(w), g ? g.text + ' ' + g.arrow + ' ' + g.unit : '—', 18, Color.white(), 'bold');
  const age = row(w);
  if (sensorDue(feed)) text(age, T.sensor, 12, Color.white());
  else if (g) since(age, (offline ? T.offline + ' · ' : '') + T.ago, readingTime(feed), 12, Color.white());
  const first = feed.next[0];
  const line = feed.basal.done
    ? first ? first.when + ' · ' + first.title : basalName(feed) + ' ✓'
    : basalName(feed) + (feed.basal.due ? ' ' + feed.basal.due : '');
  text(row(w), line, 12, Color.white(), 'semi');
}

function build(feed, offline, family) {
  const w = new ListWidget();
  w.url = APP_URL;
  // Ask iOS for a refresh in 5 minutes (it decides; usually 5–15).
  w.refreshAfterDate = new Date(Date.now() + 5 * 60000);
  const locked = family.startsWith('accessory');
  if (!locked) {
    w.backgroundColor = C.bg;
    w.setPadding(12, family === 'small' ? 12 : 14, 12, family === 'small' ? 12 : 14);
  }

  if (!feed) {
    text(w, 'remeed', 14, locked ? Color.white() : C.ink, 'bold');
    w.addSpacer(4);
    text(w, T.offline, 12, locked ? Color.white() : C.muted);
    return w;
  }

  if (family === 'accessoryCircular') circular(w, feed);
  else if (family.startsWith('accessory')) rectangular(w, feed, offline);
  else if (family === 'small') small(w, feed, offline);
  else if (family === 'large' || family === 'extraLarge') large(w, feed, offline);
  else medium(w, feed, offline);
  return w;
}

const { feed, offline } = await load();
const widget = build(feed, offline, config.widgetFamily || 'medium');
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
