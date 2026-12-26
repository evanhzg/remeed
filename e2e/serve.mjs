// Serves dist/ like nginx on the VPS (deploy/nginx-remeed.conf):
// any unknown path answers with index.html.
// E2E_BASE="/b/<branch>": dist/ is a branch's own preview (PREVIEW_BASE), served from that folder
// as on dev.remeed.fr (deploy/nginx-dev.conf); the folder's unknown paths answer with its index.html.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const PORT = Number(process.env.E2E_PORT) || 4317;
const BASE = (process.env.E2E_BASE ?? '').replace(/\/+$/, '');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing: run "npm run build:web" first.');
  process.exit(1);
}

createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (BASE) {
    if (path === BASE) return res.writeHead(301, { location: `${BASE}/` }).end();
    // Outside the folder is the root's site, whose missing files (/_live/roadmap.json, say) answer with
    // its page: this one stands in for it.
    path = path.startsWith(`${BASE}/`) ? path.slice(BASE.length) : '/index.html';
  }
  let file = normalize(join(DIST, path.slice(1)));
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`http://localhost:${PORT}${BASE}/`));
