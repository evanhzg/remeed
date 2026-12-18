// The README's screenshots: the built site (npm run build:web) on a phone screen, with made-up data.
//   node scripts/readme-shots.mjs   → docs/readme/*.png
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';

const PORT = 4398;
const OUT = new URL('../docs/readme/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const server = spawn('node', ['e2e/serve.mjs'], { env: { ...process.env, E2E_PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));

const now = Date.now();
const H = 3_600_000;
const D = 24 * H;
const iso = (t) => new Date(t).toISOString();
// A day of sensor readings every 5 min: a gentle curve, mostly in range.
const readings = Array.from({ length: 288 }, (_, i) => {
  const t = now - (287 - i) * 5 * 60_000;
  const h = i / 12;
  const v = 128 + 42 * Math.sin(h / 3.1) + 30 * Math.exp(-(((h - 13) / 1.4) ** 2)) - 18 * Math.exp(-(((h - 4) / 1.2) ** 2));
  return { id: `cl-${t}`, at: iso(t), value: Math.round(v) };
});
const item = (id, name, icon, type, qty, minQty, extra = {}) => ({ id, name, icon, type, unit: 'u', qty, minQty, leadDays: 7, createdAt: now - 40 * D, ...extra });
const items = [
  item('s', 'Capteurs', 'activity', 'sensor', 3, 2, { changeEveryDays: 10, lastChangedAt: now - 6 * D, unit: 'capteur' }),
  item('i', 'Insuline rapide', 'syringe', 'insulin', 4, 2, { usagePerDay: 0.3, unit: 'stylo' }),
  item('c', 'Cathéters', 'droplet', 'pumpSite', 9, 5, { changeEveryDays: 3, lastChangedAt: now - 1 * D }),
  item('v', 'Vitamine D', 'pill', 'medication', 22, 10, { usagePerDay: 1, unit: 'comprimé' }),
  item('b', 'Bandelettes', 'test-tube', 'supply', 35, 50, { usagePerDay: 2 }),
];
const at = (h, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
const reminders = [
  { id: 'r1', kind: 'basal', title: 'Insuline lente', time: at(21), everyDays: 1, enabled: true, icon: 'syringe' },
  { id: 'r2', kind: 'custom', title: 'Vitamine D · 1 comprimé', time: at(9), everyDays: 1, enabled: true, icon: 'pill', itemId: 'v', uses: 1 },
  { id: 'r3', kind: 'change', title: 'Capteur', nextDue: iso(now + 4 * D), everyDays: 10, enabled: true, icon: 'activity', itemId: 's' },
  { id: 'r4', kind: 'appointment', title: 'Diabétologue', nextDue: iso(now + 9 * D + 2 * H), enabled: true, icon: 'stethoscope' },
];
const goals = {
  goals: [
    { id: 'g1', title: 'Marcher 8 000 pas', accent: 'sage', icon: 'footprints', createdAt: now - 9 * D, updatedAt: now },
    { id: 'g2', title: 'Courir un 10 km', accent: 'clay', createdAt: now - 20 * D, updatedAt: now },
  ],
  steps: [
    { id: 'p1', goalId: 'g1', title: 'Pas du jour', kind: 'counter', value: 5400, target: 8000, unit: 'pas' },
    { id: 'p2', goalId: 'g2', title: '3 sorties cette semaine', kind: 'counter', value: 2, target: 3 },
    { id: 'p3', goalId: 'g2', title: 'Fractionné', kind: 'check', done: true },
  ],
};
// A meal and its insulin, two hours ago.
const entries = [
  { id: 'd1', at: iso(now - 2 * H), kind: 'carbs', value: 45, tag: 'before_meal' },
  { id: 'd2', at: iso(now - 2 * H), kind: 'insulin', value: 4.5, insulin: 'rapid' },
];
const seed = { items, reminders, goals, readings, entries };

async function shoot(name, path, { dark = false, wait, tap } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await ctx.route(/supabase\.(co|in)/, (r) => (new URL(r.request().url()).pathname === '/auth/v1/settings' ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ external: { google: true }, passkeys_enabled: true }) }) : r.abort()));
  await ctx.addInitScript(
    ([s, dark]) => {
      if (localStorage.getItem('shots')) return;
      localStorage.setItem('shots', '1');
      localStorage.setItem('remeed-test-signed-in', s.signedIn ? '1' : '');
      localStorage.setItem('remeed-theme', dark ? 'dark' : 'light');
      localStorage.setItem('remeed-nav-prefs', JSON.stringify({ state: { tabs: ['today', 'stock', 'plan', 'follow'], topics: [], seen: s.tour ? 0 : 2, setupDone: true, stockList: false, stockSort: 'urgency' }, version: 0 }));
      localStorage.setItem('remeed-care', JSON.stringify({ state: { care: { conditions: ['diabetes'], measures: [], custom: [] }, tracks: [] }, version: 0 }));
      localStorage.setItem('remeed-v1', JSON.stringify({ state: { items: s.items, moves: [] }, version: 2 }));
      localStorage.setItem('remeed-reminders', JSON.stringify({ state: { reminders: s.reminders, dismissed: [] }, version: 1 }));
      localStorage.setItem('remeed-goals', JSON.stringify({ state: s.goals, version: 1 }));
      localStorage.setItem('remeed-diabetes', JSON.stringify({ state: { entries: s.entries }, version: 0 }));
      localStorage.setItem('remeed-cgm', JSON.stringify({ state: { cursor: null, readings: s.readings }, version: 0 }));
    },
    [{ ...seed, signedIn: name !== 'sign-in', tour: name === 'welcome' }, dark],
  );
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${PORT}/${path}`);
  if (wait) await page.getByText(wait).first().waitFor({ timeout: 20_000 });
  if (tap) await tap(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}${name}.png` });
  await browser.close();
  console.log('shot', name);
}

// node scripts/readme-shots.mjs [name…] takes only those.
const only = process.argv.slice(2);
const take = (name, ...rest) => (only.length && !only.includes(name) ? null : shoot(name, ...rest));
try {
  await take('today', '', { wait: "Aujourd'hui" });
  await take('stock', 'stock', { wait: 'Capteurs' });
  await take('plan', 'plan', { wait: 'Vitamine D' });
  await take('goals', 'plan?tab=goals', { wait: 'Courir un 10 km' });
  await take('today-dark', '', { dark: true, wait: "Aujourd'hui" });
  await take('stock-dark', 'stock', { dark: true, wait: 'Capteurs' });
  await take('plan-dark', 'plan', { dark: true, wait: 'Vitamine D' });
  await take('welcome', 'welcome', { wait: 'remeed' });
  await take('sign-in', 'settings/account', { wait: 'Google' });
  if (!only.length || only.includes('banner')) await banners();
} finally {
  server.kill();
}

// The README's banner, light and dark: the logo, the name and three screens, in the app's own fonts.
async function banners() {
  const fonts = (f) => `file://${process.cwd()}/node_modules/@expo-google-fonts/${f}`;
  const logo = readFileSync('public/icon-flat.svg', 'utf8');
  const shot = (n) => `file://${OUT}${n}.png`;
  for (const dark of [false, true]) {
    const c = dark
      ? { bg: '#0b0e1c', ink: '#eef0f8', ink2: '#c4c8da', accent: '#4c5cff', soft: '#1c2257', dot: '#ffffff14', logoInk: '#f1ece1', logoCream: '#0b0e1c' }
      : { bg: '#f6f4ef', ink: '#171a2c', ink2: '#43475a', accent: '#0016d7', soft: '#e5e8fb', dot: '#171a2c14', logoInk: '#26262d', logoCream: '#f1ece1' };
    const html = `<!doctype html><html><head><style>
      @font-face { font-family: Outfit; src: url(${fonts('outfit/800ExtraBold/Outfit_800ExtraBold.ttf')}); }
      @font-face { font-family: Inter; src: url(${fonts('inter/400Regular/Inter_400Regular.ttf')}); }
      @font-face { font-family: Mono; src: url(${fonts('jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf')}); }
      * { margin: 0; box-sizing: border-box; }
      body { width: 1600px; height: 760px; overflow: hidden; background: ${c.bg}; font-family: Inter;
        background-image: radial-gradient(${c.dot} 1.6px, transparent 1.6px); background-size: 28px 28px; position: relative; }
      .glow { position: absolute; width: 900px; height: 900px; right: -120px; top: -160px; border-radius: 50%;
        background: radial-gradient(circle, ${c.accent}33, transparent 62%); }
      .left { position: absolute; left: 96px; top: 150px; width: 640px; }
      .mark { width: 112px; height: 112px; }
      .mark path:first-child { fill: ${c.logoInk}; } .mark path:last-child { fill: ${c.logoCream}; }
      h1 { font-family: Outfit; font-size: 132px; letter-spacing: -5px; color: ${c.ink}; line-height: 1; margin-top: 34px; }
      p { font-size: 34px; color: ${c.ink2}; line-height: 1.35; margin-top: 22px; }
      .chips { display: flex; gap: 12px; margin-top: 38px; flex-wrap: wrap; }
      .chip { font-family: Mono; font-size: 21px; letter-spacing: 1px; color: ${c.accent}; background: ${c.soft}; padding: 10px 18px; border-radius: 999px; }
      .phone { position: absolute; width: 300px; border-radius: 42px; background: ${c.bg}; overflow: hidden;
        border: 9px solid ${dark ? '#262b45' : '#171a2c'}; box-shadow: 0 40px 80px -20px #0b0e1c66, 0 0 0 1px #ffffff10; }
      .phone img { width: 100%; display: block; }
    </style></head><body><div class="glow"></div>
      <div class="left">
        <div class="mark">${logo.replace('<svg ', '<svg width="112" height="112" ')}</div>
        <h1>remeed</h1>
        <p>Stock, soins, rappels et proches,<br>au quotidien.</p>
        <div class="chips"><span class="chip">STOCK</span><span class="chip">DIABÈTE</span><span class="chip">RAPPELS</span><span class="chip">CERCLE</span></div>
      </div>
      <div class="phone" style="left: 830px; top: 190px; transform: rotate(-7deg);"><img src="${shot('stock' + (dark ? '-dark' : ''))}"></div>
      <div class="phone" style="left: 1250px; top: 190px; transform: rotate(7deg);"><img src="${shot('plan' + (dark ? '-dark' : ''))}"></div>
      <div class="phone" style="left: 1040px; top: 110px; z-index: 2;"><img src="${shot('today' + (dark ? '-dark' : ''))}"></div>
    </body></html>`;
    const file = `${OUT}banner.html`;
    writeFileSync(file, html);
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1600, height: 760 }, deviceScaleFactor: 1.5 });
    await page.goto(`file://${file}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}banner-${dark ? 'dark' : 'light'}.png` });
    await browser.close();
    unlinkSync(file);
    console.log('banner', dark ? 'dark' : 'light');
  }
}
