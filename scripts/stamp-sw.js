// Runs after `expo export`: writes the precache list and a content version into dist/sw.js.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const dist = path.join(__dirname, '..', 'dist');
const files = fs
  .readdirSync(dist, { recursive: true })
  .map((f) => String(f).split(path.sep).join('/'))
  .filter((f) => fs.statSync(path.join(dist, f)).isFile());

// The font packages ship every weight; precache only the ones the theme uses.
const theme = fs.readFileSync(path.join(__dirname, '..', 'constants', 'theme.ts'), 'utf8');
const fonts = new Set([...theme.matchAll(/'(\w+_\d{3}\w+)'/g)].map((m) => m[1]).concat('Ionicons'));

const precache = files
  .filter((f) => f !== 'sw.js' && f !== 'metadata.json')
  // The welcome tour's 3D code: big, and needed once. It loads (and is then cached) when the tour opens.
  .filter((f) => !path.basename(f).startsWith('scene3d-'))
  .filter((f) => !f.endsWith('.ttf') || fonts.has(path.basename(f).split('.')[0]))
  .sort();

const hash = createHash('sha256');
for (const f of precache) hash.update(f).update(fs.readFileSync(path.join(dist, f)));
const version = hash.digest('hex').slice(0, 12);

const swPath = path.join(dist, 'sw.js');
const source = fs.readFileSync(swPath, 'utf8');
// Browsers leave [ ] unescaped in request URLs; the cache keys must match.
const urls = precache.map((f) => '/remeed/' + encodeURI(f).replace(/%5B/g, '[').replace(/%5D/g, ']'));
const out = source
  .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
  .replace('const PRECACHE = [];', `const PRECACHE = ${JSON.stringify(urls)};`);
if (out === source) throw new Error('stamp-sw: placeholders not found in sw.js');
fs.writeFileSync(swPath, out);
console.log(`sw.js ${version}: ${urls.length} files precached`);
