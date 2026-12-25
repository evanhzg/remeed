// scripts/preview.sh and scripts/preview-cleanup.sh against a pretend server: ssh, rsync and gh are
// stand-ins (on PATH) that write down what they were asked, and act on a folder that stands for the
// server's /. What goes up where, what is refused, and what is ever deleted.
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const realRsync = spawnSync('sh', ['-c', 'command -v rsync']).stdout?.toString().trim();
const HOST = 'deploy@dev.example.test';

const SSH = `#!/bin/sh
for a; do cmd=$a; done
printf 'SSH %s\\n' "$cmd" >> "$LOG"
[ -n "\${SSH_DOWN:-}" ] && exit 255
exec sh -c "$(printf '%s' "$cmd" | sed "s|/var/www|$SERVER/var/www|g")"
`;
// Keeps -e's value out, runs --rsync-path's command first, as the server would; then the real rsync, locally.
const RSYNC = `#!/bin/sh
printf 'RSYNC %s\\n' "$*" >> "$LOG"
set -- "$@" END; skip=
while [ "$1" != END ]; do
  a=$1; shift
  if [ -n "$skip" ]; then skip=; continue; fi
  case $a in
    -e) skip=1 ;;
    --rsync-path=*) sh -c "$(printf '%s' "\${a#--rsync-path=}" | sed "s|/var/www|$SERVER/var/www|g; s| && rsync$||")" ;;
    *:/*) set -- "$@" "$SERVER/\${a#*:/}" ;;
    *) set -- "$@" "$a" ;;
  esac
done
shift
exec "$REAL_RSYNC" "$@"
`;
const GH = `#!/bin/sh
cat "$GH_JSON"
`;

let root: string, repo: string, server: string, log: string;
const www = (...p: string[]) => join(server, 'var', 'www', ...p);
const sites = () => (existsSync(www('dev-branches', 'b')) ? readdirSync(www('dev-branches', 'b')).sort() : []);
const site = (name: string, daysOld = 0) => {
  const at = www('dev-branches', 'b', name);
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'index.html'), name);
  const t = (Date.now() - daysOld * 86_400_000) / 1000;
  utimesSync(at, t, t);
};
const dist = (base: string) => {
  mkdirSync(join(repo, 'dist', '_expo'), { recursive: true });
  writeFileSync(join(repo, 'dist', 'index.html'), `<meta name="apple-mobile-web-app-title" content="remeed dev"><script src="${base}/_expo/entry.js"></script>`);
  writeFileSync(join(repo, 'dist', '_expo', 'entry.js'), base);
};
const prs = (list: { number: number; headRefName: string; title?: string }[]) => {
  const at = join(root, 'gh-answer.json');
  writeFileSync(at, JSON.stringify(list.map((p) => ({ title: `PR ${p.number}`, url: `https://github.test/pull/${p.number}`, isCrossRepository: false, ...p }))));
  return at;
};

function run(script: string, args: string[], env: Record<string, string> = {}) {
  writeFileSync(log, '');
  const r = spawnSync('sh', [join('scripts', script), ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, LOG: log, SERVER: server, REAL_RSYNC: realRsync!, PREVIEW_KEY: '/dev/null', PREVIEW_HOST: HOST, PREVIEW_TRIES: '1', GITHUB_REPOSITORY: 'x/y', RUNNER_TEMP: root, ...env },
  });
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean);
  return { code: r.status, out: r.stdout + r.stderr, calls, removals: calls.filter((c) => /\brm\b/.test(c)) };
}

describe.skipIf(process.platform !== 'linux' || !realRsync)('the branches’ sites on the server', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'preview-'));
    repo = join(root, 'repo');
    server = join(root, 'server');
    log = join(root, 'log');
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    for (const f of ['preview.sh', 'preview-cleanup.sh', 'preview-site.js']) cpSync(join(__dirname, f), join(repo, 'scripts', f));
    mkdirSync(join(root, 'bin'));
    for (const [name, body] of [['ssh', SSH], ['rsync', RSYNC], ['gh', GH]]) {
      writeFileSync(join(root, 'bin', name), body);
      chmodSync(join(root, 'bin', name), 0o755);
    }
    mkdirSync(www('dev.remeed.fr', '_live'), { recursive: true });
    writeFileSync(www('dev.remeed.fr', '_live', 'roadmap.json'), '{}');
    mkdirSync(www('dev-branches', 'b'), { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  describe('upload', () => {
    it('puts a branch’s build in its own folder, and nothing else', () => {
      site('other');
      dist('/b/fix-a');
      const r = run('preview.sh', ['upload'], { PREVIEW_SLUG: 'fix-a' });
      expect(r.code).toBe(0);
      expect(r.calls).toEqual([
        'SSH test -d /var/www/dev-branches',
        `RSYNC -az --delete --rsync-path=mkdir -p /var/www/dev-branches/b/fix-a/ && rsync -e ssh -i /dev/null -p 22 -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20 dist/ ${HOST}:/var/www/dev-branches/b/fix-a/`,
      ]);
      expect(readFileSync(www('dev-branches', 'b', 'fix-a', '_expo', 'entry.js'), 'utf8')).toBe('/b/fix-a');
      expect(sites()).toEqual(['fix-a', 'other']);
      expect(readdirSync(www('dev.remeed.fr'))).toEqual(['_live']);
    });

    it('puts the latest push at the root, keeping /_live/, and never reaches the branches’ sites', () => {
      site('other');
      writeFileSync(www('dev.remeed.fr', 'old.js'), 'gone');
      dist('');
      const r = run('preview.sh', ['upload']);
      expect(r.code).toBe(0);
      expect(r.calls).toEqual([`RSYNC -az --delete --exclude=/_live/ -e ssh -i /dev/null -p 22 -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=20 dist/ ${HOST}:/var/www/dev.remeed.fr/`]);
      expect(readdirSync(www('dev.remeed.fr')).sort()).toEqual(['_expo', '_live', 'index.html']);
      expect(sites()).toEqual(['other']);
    });

    it('refuses a build made for another folder', () => {
      dist('/b/fix-a');
      expect(run('preview.sh', ['upload']).code).toBe(1);
      expect(run('preview.sh', ['upload'], { PREVIEW_SLUG: 'fix-b' }).code).toBe(1);
      dist('');
      const r = run('preview.sh', ['upload'], { PREVIEW_SLUG: 'fix-a' });
      expect(r.code).toBe(1);
      expect(r.calls).toEqual([]);
    });

    it('only warns while the server has no folder for them, and fails when it can’t be reached', () => {
      rmSync(www('dev-branches'), { recursive: true });
      dist('/b/fix-a');
      const r = run('preview.sh', ['upload'], { PREVIEW_SLUG: 'fix-a' });
      expect(r.code).toBe(0);
      expect(r.out).toContain('::warning::/var/www/dev-branches is missing');
      expect(r.calls).toEqual(['SSH test -d /var/www/dev-branches']);
      expect(run('preview.sh', ['upload'], { PREVIEW_SLUG: 'fix-a', SSH_DOWN: '1' }).code).toBe(1);
    });
  });

  describe('names', () => {
    const bad = ['', '../x', '../../dev.remeed.fr', 'a/b', '-x', 'x-', 'Fix', 'a b', 'ok\n;touch x', 'ok\nfine', '$(touch x)', '*', 'é'];

    it('removes no folder by a name that is not a site’s, and runs nothing with it', () => {
      site('ok');
      site('fine');
      for (const name of bad) {
        const r = run('preview.sh', ['remove', name]);
        expect(r.code, JSON.stringify(name)).not.toBe(0);
        expect(r.calls, JSON.stringify(name)).toEqual([]);
        const up = run('preview.sh', ['upload'], { PREVIEW_SLUG: name || 'x/' });
        expect(up.code, JSON.stringify(name)).not.toBe(0);
        expect(up.calls).toEqual([]);
      }
      expect(sites()).toEqual(['fine', 'ok']);
      expect(existsSync(join(repo, 'x'))).toBe(false);
    });

    it('removes a site by its name, only that one', () => {
      site('fix-a');
      site('fix-ab');
      const r = run('preview.sh', ['remove', 'fix-a']);
      expect(r.code).toBe(0);
      expect(r.removals).toEqual(['SSH rm -rf -- /var/www/dev-branches/b/fix-a']);
      expect(sites()).toEqual(['fix-ab']);
    });
  });

  describe('prune', () => {
    it('removes the sites untouched for 14 days, except those named; leaves odd names alone', () => {
      site('old-one', 20);
      site('fourteen', 14.1);
      site('thirteen', 13);
      site('kept-one', 20);
      site('fresh');
      site('x kept-one', 20);
      site('odd\nfresh', 20);
      const r = run('preview.sh', ['prune', 'kept-one']);
      expect(r.code).toBe(0);
      expect(r.out).toContain("left /b/x kept-one/ alone: not a branch site's name");
      expect(sites()).toEqual(['fresh', 'kept-one', 'odd\nfresh', 'thirteen', 'x kept-one']);
      // Each removal asks the folder itself again: a new line in an odd name never names a fresh site.
      expect(r.removals.every((c) => /^SSH find \/var\/www\/dev-branches\/b\/[a-z0-9-]+ -maxdepth 0 -type d -mtime \+13 -exec rm -rf -- \{\} \+ 2>\/dev\/null \|\| true$/.test(c))).toBe(true);
    });
  });

  describe('cleanup', () => {
    it('takes away a closed branch’s site, keeps those with an open pull request, and lists only the sites that are there', () => {
      site('closed-one');
      site('kept-one');
      site('other-open', 30);
      const gh = prs([
        { number: 7, headRefName: 'kept-one', title: 'Still open' },
        { number: 8, headRefName: 'other-open' },
        { number: 9, headRefName: 'no-site-yet' },
      ]);
      const r = run('preview-cleanup.sh', [], { BRANCH: 'closed-one', GH_JSON: gh });
      expect(r.code, r.out).toBe(0);
      expect(sites()).toEqual(['index.html', 'kept-one', 'other-open']);
      const page = readFileSync(www('dev-branches', 'b', 'index.html'), 'utf8');
      expect(page).toContain('<a href="/b/kept-one/">Still open</a>');
      expect(page).toContain('<a href="/b/other-open/">');
      expect(page).not.toContain('/b/no-site-yet/');
      expect(page).toContain('no site yet');
      expect(page).not.toContain('closed-one');

      const again = run('preview-cleanup.sh', [], { BRANCH: 'kept-one', GH_JSON: gh });
      expect(again.code).toBe(0);
      expect(again.out).toContain('stays: a pull request from kept-one is still open');
      expect(sites()).toEqual(['index.html', 'kept-one', 'other-open']);
      expect(readdirSync(www('dev.remeed.fr'))).toEqual(['_live']);
    });
  });
});
