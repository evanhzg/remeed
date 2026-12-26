// Runs after `expo export`: writes the precache list and a content version into dist/sw.js.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const dist = path.join(__dirname, '..', 'dist');

// The version, worked out from git history now: Metro's cache can keep an older one in the
// bundle (app.config.js), so the page carries it and the app reads it from there.
{
  const { appVersion } = require('./version');
  const { version, build } = appVersion();
  const at = path.join(dist, 'index.html');
  const page = fs.readFileSync(at, 'utf8');
  if (!page.includes('</head>')) throw new Error('stamp-sw: index.html has no </head>');
  fs.writeFileSync(at, page.replace(/<meta name="remeed-version"[^>]*>\n?/, '').replace('</head>', `<meta name="remeed-version" content="${version} (${build})">\n</head>`));
  console.log(`version ${version} (${build})`);
}

// A branch's own preview (PREVIEW_BASE="/b/<branch>", .github/workflows/preview-branch.yml): Expo
// puts its bundles in that folder (app.config.js), not what comes from public/. The page's links,
// the manifests and the service worker follow, so the folder is an app of its own: its own worker,
// scope and home-screen icon, never in the way of the one at the root.
const base = process.env.PREVIEW_BASE ?? '';
{
  if (base && (!/^\/b\/[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(base) || !process.env.PREVIEW)) throw new Error(`stamp-sw: PREVIEW_BASE "${base}" is not "/b/<branch>" of a preview build`);
  const at = path.join(dist, 'index.html');
  const page = fs.readFileSync(at, 'utf8');
  const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  // A build cache from another base path would leave the bundles where the page doesn't look.
  if (!scripts.length || scripts.some((src) => !src.startsWith(`${base}/_expo/`))) throw new Error(`stamp-sw: the bundles are not under "${base}/", see app.config.js`);
  if (base) {
    let n = 0;
    const moved = page
      .replace(/(["'])\/(?=manifest|flat\/|apple-touch-icon|icon-|sw\.js)/g, (_, q) => (n++, `${q}${base}/`))
      .replace("scope: '/'", () => (n++, `scope: '${base}/'`));
    // The three links, the icon switch's five (it builds the manifest's name) and the service worker's two.
    if (n !== 10) throw new Error(`stamp-sw: index.html has changed, ${n} of its paths moved to "${base}/" instead of 10`);
    fs.writeFileSync(at, moved);
    const inBase = (u) => (typeof u === 'string' && u.startsWith('/') ? base + u : u);
    for (const f of ['manifest.webmanifest', 'manifest-flat.webmanifest', 'manifest-en.webmanifest', 'manifest-flat-en.webmanifest']) {
      const file = path.join(dist, f);
      const m = JSON.parse(fs.readFileSync(file, 'utf8'));
      // Its own id: installed next to the root's (or another branch's), not instead of it.
      for (const k of ['id', 'start_url', 'scope']) m[k] = inBase(m[k]);
      for (const icon of m.icons ?? []) icon.src = inBase(icon.src);
      for (const s of m.shortcuts ?? []) {
        s.url = inBase(s.url);
        for (const icon of s.icons ?? []) icon.src = inBase(icon.src);
      }
      fs.writeFileSync(file, JSON.stringify(m, null, 2) + '\n');
    }
  }
}

// A preview build (dev.remeed.fr): PREVIEW="branch · commit" names it apart from the
// real app, on the home screen and with a small tag on the page. Before anything is hashed.
const preview = (process.env.PREVIEW ?? '').replace(/[^\p{L}\p{N} ·./_-]/gu, '').slice(0, 60);
if (preview) {
  const edit = (file, pairs) => {
    const at = path.join(dist, file);
    let text = fs.readFileSync(at, 'utf8');
    for (const [from, to] of pairs) {
      if (!text.includes(from)) throw new Error(`stamp-sw: ${file} has changed, "${from}" not found`);
      text = text.replace(from, to);
    }
    fs.writeFileSync(at, text);
  };
  const tag = `<div aria-hidden="true" style="position:fixed;z-index:99999;left:50%;top:env(safe-area-inset-top);transform:translateX(-50%);padding:1px 10px 2px;border-radius:0 0 9px 9px;background:#b0431b;color:#fff;font:600 10px/1.5 system-ui,sans-serif;white-space:nowrap;pointer-events:none">dev · ${preview}</div>`;
  edit('index.html', [
    ['name="apple-mobile-web-app-title" content="remeed"', 'name="apple-mobile-web-app-title" content="remeed dev"'],
    ['</body>', `${tag}\n  </body>`],
  ]);
  // Its icons in rust, the colour of the tag, to tell it from the real app on the home screen.
  tintIcons();
  for (const f of ['manifest.webmanifest', 'manifest-flat.webmanifest', 'manifest-en.webmanifest', 'manifest-flat-en.webmanifest']) edit(f, [[/"short_name": *"[^"]*"/.exec(fs.readFileSync(path.join(dist, f), 'utf8'))?.[0] ?? '"short_name"', '"short_name": "remeed dev"']]);
}

/** dev.remeed.fr: the icon's dark disc in rust, shading and cream lettering kept. */
function tintIcons() {
  const { PNG } = require('pngjs'); // comes with Expo (@expo/image-utils)
  const rust = [176, 67, 27];
  for (const f of ['apple-touch-icon.png', 'pwa-192.png', 'pwa-512.png', 'pwa-maskable-512.png'].flatMap((n) => [n, `flat/${n}`])) {
    const at = path.join(dist, f);
    if (!fs.existsSync(at)) continue;
    const png = PNG.sync.read(fs.readFileSync(at));
    const d = png.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      // The disc is dark (< 0.35), the paper and letters light: only the dark parts take the colour.
      const w = Math.max(0, Math.min(1, (0.55 - lum) / 0.25));
      if (!w) continue;
      const shade = 0.55 + lum * 1.6;
      for (let k = 0; k < 3; k++) d[i + k] = Math.round(d[i + k] * (1 - w) + Math.min(255, rust[k] * shade) * w);
    }
    fs.writeFileSync(at, PNG.sync.write(png));
  }
  for (const [f, pairs] of [
    ['icon-relief.svg', [['#34353c', '#c4532a'], ['#27272e', '#b0431b'], ['#1e1d23', '#8f3514']]],
    ['icon-flat.svg', [['#26262d', '#b0431b']]],
  ]) {
    const at = path.join(dist, f);
    let text = fs.readFileSync(at, 'utf8');
    for (const [from, to] of pairs) {
      if (!text.includes(from)) throw new Error(`stamp-sw: ${f} has changed, "${from}" not found`);
      text = text.replaceAll(from, to);
    }
    fs.writeFileSync(at, text);
  }
}

// The page's Content-Security-Policy: only our own files run, plus the page's own
// inline scripts (by hash), and only Supabase is talked to. Sign-in keys live in the
// browser's storage, so a script from elsewhere must never run here.
// nginx adds what a page can't say for itself (frame-ancestors).
const index = path.join(dist, 'index.html');
const html = fs.readFileSync(index, 'utf8');
const real = fs.readFileSync(path.join(__dirname, '..', 'lib', 'supabase.ts'), 'utf8').match(/https:\/\/([a-z0-9]+\.supabase\.co)/)[1];
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL || `https://${real}`).replace(/^https:\/\//, '');
// dev.remeed.fr never reads or writes real data, and remeed.fr never the test data.
if (!['dev.remeed.fr', real].includes(api) || !!preview !== (api !== real)) throw new Error(`stamp-sw: ${preview ? 'a preview' : 'this'} build has the wrong database, see docs/DEPLOY.md`);
const code = fs.readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dist, f), 'utf8'));
if (!code.some((c) => c.includes(api)) || (preview && code.some((c) => c.includes(real)))) throw new Error('stamp-sw: the app was built for another database (an old build cache?)');
// The roadmap screen is for dev.remeed.fr only (metro.config.js): nothing of it in the real app,
// and a preview build that lost it says so. These are its address, its live file and a storage key.
for (const mark of ['./roadmap.tsx', '/_live/roadmap.json', 'remeed-dev-ticks']) {
  if (code.some((c) => c.includes(mark)) !== !!preview) throw new Error(`stamp-sw: ${preview ? `the preview build lacks "${mark}"` : `"${mark}" is in this build`}, see metro.config.js`);
}
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
const policy = [
  "default-src 'self'",
  // 'wasm-unsafe-eval': the barcode reader is WebAssembly (our own file, /zxing_reader.wasm); it runs no JavaScript from strings.
  `script-src 'self' 'wasm-unsafe-eval' ${inline.join(' ')}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  // They name a scanned product: only its code is sent. French medicines are looked up here, never there.
  `connect-src 'self' https://${api} wss://${api} ${['food', 'beauty', 'products', 'petfood'].map((k) => `https://world.open${k}facts.org`).join(' ')} https://api.fda.gov`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const CHARSET = '<meta charset="utf-8" />';
if (!html.includes(CHARSET) || inline.length !== 2) throw new Error('stamp-sw: index.html has changed, check the Content-Security-Policy');
// First in the page: it only covers what comes after it.
fs.writeFileSync(index, html.replace(CHARSET, `${CHARSET}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`));

// The barcode reader for browsers without one (iPhone): served from here, never from a CDN.
fs.copyFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'), path.join(dist, 'zxing_reader.wasm'));

const files = fs
  .readdirSync(dist, { recursive: true })
  .map((f) => String(f).split(path.sep).join('/'))
  .filter((f) => fs.statSync(path.join(dist, f)).isFile());

const precache = files
  .filter((f) => f !== 'sw.js' && f !== 'metadata.json')
  // For search engines, share previews and Android: never needed offline.
  .filter((f) => !['og.png', 'robots.txt', 'sitemap.xml'].includes(f) && !f.startsWith('.well-known') && !/^google[0-9a-f]+\.html$/.test(f))
  // The welcome tour's 3D code: big, and needed once. It loads (and is then cached) when the tour opens.
  .filter((f) => !path.basename(f).startsWith('scene3d-'))
  // The barcode reader (1 MB): fetched, then cached, from Stock on a good connection or at the first scan.
  .filter((f) => f !== 'zxing_reader.wasm')
  // The list of French medicines: one small part is loaded, then cached, when a box is scanned.
  .filter((f) => !f.startsWith('medicines/'))
  // @expo/vector-icons names its whole Ionicons file, which the web never loads (lib/appFonts.web.ts).
  .filter((f) => !f.endsWith('.ttf'))
  .sort();

const hash = createHash('sha256');
for (const f of precache) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
const version = hash.digest('hex').slice(0, 12);

const swPath = path.join(dist, 'sw.js');
const source = fs.readFileSync(swPath, 'utf8');
// Browsers leave [ ] unescaped in request URLs; the cache keys must match.
const urls = precache.map((f) => `${base}/` + encodeURI(f).replace(/%5B/g, '[').replace(/%5D/g, ']'));
const out = source
  .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
  .replace("const BASE = '/';", `const BASE = '${base}/';`)
  // For the reader an older cache holds (keepReader in sw.js).
  .replace("const READER = '';", `const READER = '${createHash('sha256').update(fs.readFileSync(path.join(dist, 'zxing_reader.wasm'))).digest('hex')}';`)
  .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(urls)};`)
  // The same server the app talks to (checked above): "Fait" from a notification goes there.
  .replace("const API = '';", `const API = 'https://${api}';`);
if (out === source || !out.includes(`const API = 'https://${api}';`) || !out.includes(`const BASE = '${base}/';`) || out.includes("const READER = '';")) throw new Error('stamp-sw: placeholders not found in sw.js');
fs.writeFileSync(swPath, out);
console.log(`sw.js ${version}: ${urls.length} files precached`);
