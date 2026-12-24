// The app's version, worked out from git history, so it says what really shipped.
//
// From v1.0.0, each pull request merged into main moves it once:
//   a feature:              1.4.2 → 1.5.0
//   a fix or a visible change: 1.4.2 → 1.4.3
//   nothing for the person using it (docs, tests, deploy, dev tools): unchanged
//   a break (data that older apps can't read): 1.4.2 → 2.0.0
// A pull request says which with a line "Release: feature", "Release: fix", "Release: none" or
// "Release: major" in one of its commits (the strongest one wins). Without one, a pull request
// that touches the app counts as a fix, and one that doesn't, as none.
// The build number is the count of commits: it only grows, as app stores require.
// Anything not yet on main (a branch, a pull request, dev.remeed.fr) is "next version-dev".
//
//   node scripts/version.js          → 1.4.0 (612)
//   node scripts/version.js --log    → each pull request and what it did to the version

const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const START = { commit: 'd703202766b044423b31b4437c91e7582d90a2fc', version: [1, 0, 0] }; // v1.0.0
// Merged without a "Release:" line in their commits: before the lines existed (#47–#53), or with it
// only in the pull request's text (#75, which gathered #71–#74 and shipped as v1.17.2 instead of 1.18.0).
const BEFORE_TRAILERS = { 47: 'feature', 48: 'feature', 49: 'feature', 50: 'fix', 51: 'fix', 52: 'fix', 53: 'feature', 75: 'feature' };
// What the person using remeed gets. Everything else (docs, tests, CI, deploy, scripts) is none.
const APP = /^(app|components|constants|lib|public|assets|supabase\/(functions|migrations))\/|^(app\.json|app\.config\.js|package\.json|package-lock\.json|metro\.config\.js|babel\.config\.js)$/;
const TEST = /\.test\.tsx?$/;
const RANK = { none: 0, fix: 1, feature: 2, major: 3 };

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tryGit = (...args) => {
  try {
    return git(...args);
  } catch {
    return null;
  }
};

/** The kind of change a range of commits makes, from their "Release:" lines, else from the files they touch. */
function kindOf(range, files, pr) {
  let best = null;
  for (const m of git('log', '--format=%B', ...range).matchAll(/^Release:\s*(major|feature|fix|none)\s*$/gim)) {
    const k = m[1].toLowerCase();
    if (best === null || RANK[k] > RANK[best]) best = k;
  }
  if (best) return best;
  if (pr && BEFORE_TRAILERS[pr]) return BEFORE_TRAILERS[pr];
  return git('diff', '--name-only', ...files).split('\n').some((f) => APP.test(f) && !TEST.test(f)) ? 'fix' : 'none';
}

const bump = ([a, b, c], kind) => (kind === 'major' ? [a + 1, 0, 0] : kind === 'feature' ? [a, b + 1, 0] : kind === 'fix' ? [a, b, c + 1] : [a, b, c]);

function appVersion({ log = false } = {}) {
  if (tryGit('rev-parse', '--is-shallow-repository') !== 'false') {
    // EAS builds from a copy without the history: the computer that sent it worked the version out (scripts/native.js).
    const sent = sentVersion();
    if (sent) return { ...sent, lines: [] };
    // A shallow checkout can't tell: CI must fetch the history (fetch-depth: 0), never guess.
    if (process.env.CI) throw new Error('version: the git history is missing (checkout with fetch-depth: 0)');
    return { version: '0.0.0-dev', build: 0, lines: [] };
  }
  const main = ['origin/main', 'main'].find((b) => tryGit('rev-parse', '--verify', '--quiet', `${b}^{commit}`));
  const onMain = !main || tryGit('merge-base', '--is-ancestor', 'HEAD', main) !== null;
  const tip = onMain ? 'HEAD' : git('merge-base', 'HEAD', main);
  let v = START.version;
  const lines = [];
  for (const c of git('rev-list', '--first-parent', '--reverse', `${START.commit}..${tip}`).split('\n').filter(Boolean)) {
    const [subject, parents] = git('log', '-1', '--format=%s%x00%P', c).split('\0');
    const pr = Number((/^Merge pull request #(\d+)|\(#(\d+)\)$/.exec(subject) ?? []).slice(1).find(Boolean)) || null;
    const merged = parents.split(' ').length > 1;
    const kind = kindOf(merged ? [`${c}^1..${c}`] : ['-1', c], [`${c}^1`, c], pr);
    v = bump(v, kind);
    lines.push(`${v.join('.').padEnd(8)} ${kind.padEnd(8)} ${pr ? `#${pr} ` : ''}${subject}`);
  }
  if (!onMain) {
    v = bump(v, kindOf([`${tip}..HEAD`], [tip, 'HEAD'], null));
    lines.push(`${v.join('.')}-dev (not on main yet)`);
  }
  const build = Number(git('rev-list', '--count', 'HEAD'));
  return { version: `${v.join('.')}${onMain ? '' : '-dev'}`, build, ...(log ? { lines } : {}) };
}

/** Beside app.json, only while a build is being sent. */
const SENT = join(__dirname, '..', '.app-version.json');
function sentVersion() {
  try {
    const { version, build } = JSON.parse(readFileSync(SENT, 'utf8'));
    return /^\d+\.\d+\.\d+(-dev)?$/.test(version) && Number.isInteger(build) && build > 0 ? { version, build } : null;
  } catch {
    return null;
  }
}

module.exports = { appVersion, SENT };

if (require.main === module) {
  const v = appVersion({ log: process.argv.includes('--log') });
  if (v.lines) console.log(v.lines.join('\n'));
  console.log(`${v.version} (${v.build})`);
}
