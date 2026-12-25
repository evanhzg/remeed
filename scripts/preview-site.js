// A branch's own preview on dev.remeed.fr, at https://dev.remeed.fr/b/<slug>/ (docs/DEPLOY.md).
//   node scripts/preview-site.js slug <branch>     its folder's name
//   node scripts/preview-site.js index <file.json> [sites]  the page at /b/, from `gh pr list --json number,title,headRefName,url`
//                                                   and the folders that are there (one a line)
//   node scripts/preview-site.js slugs <file.json> the folders of those pull requests, one a line
const { createHash } = require('node:crypto');

/**
 * The folder's name: the branch's own name when it is already short and plain ("persona-pr7-first-run"),
 * else lower case, dashes for the rest, at most 40 letters, and a short mark of the exact name
 * (6 characters of its SHA-1), so that "fix/a" and "fix-a" don't share a folder. A plain name that
 * looks like it carries a mark ("fix-a-9f0c4f") gets one too. Two branches could still meet only
 * if their marks clashed: about one chance in 16 million for a pair of similar names.
 * The same branch always gets the same name.
 */
function slug(branch) {
  const plain = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  if (plain === branch && plain && !/(^|-)[0-9a-f]{6}$/.test(plain)) return plain;
  const mark = createHash('sha1').update(branch).digest('hex').slice(0, 6);
  return plain ? `${plain}-${mark}` : mark;
}

/** What a folder's name may be: the server's rules (deploy/nginx-dev.conf) and scripts/preview.sh check the same. */
const SLUG = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The page at https://dev.remeed.fr/b/: each open pull request, a link to its site when its folder is
 * there (`sites`). A branch has one from its first push that carries preview-branch.yml.
 */
function index(prs, sites = []) {
  const there = new Set(sites);
  const rows = [...prs]
    .sort((a, b) => b.number - a.number)
    .map((p) => {
      const name = slug(p.headRefName);
      const title = there.has(name) ? `<a href="/b/${name}/">${escape(p.title)}</a>` : `<span>${escape(p.title)}</span> <em>no site yet: it comes with the branch's next push, once the branch has main's preview-branch.yml</em>`;
      return `<li>${title}<small>#${p.number} · ${escape(p.headRefName)} · <a href="${escape(p.url)}">GitHub</a></small></li>`;
    });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>remeed dev · branches</title>
<style>
body { font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; padding: 24px 16px; max-width: 40rem; color: #26262d; background: #f6f4ef; }
@media (prefers-color-scheme: dark) { body { color: #f1ece1; background: #0b0e1c; } a { color: #f0a27f; } }
h1 { font-size: 1.4rem; margin: 0 0 4px; }
ul { list-style: none; padding: 0; }
li { padding: 10px 0; border-bottom: 1px solid #8884; }
li > a:first-child, li > span { font-weight: 600; }
em { display: block; font-size: 0.85rem; opacity: 0.75; }
small { display: block; opacity: 0.75; }
a { color: #b0431b; }
</style>
</head>
<body>
<h1>remeed dev · one site per branch</h1>
<p><a href="/">dev.remeed.fr</a> shows the latest push. Each open pull request also has its own site, listed here (updated at each deploy).</p>
${rows.length ? `<ul>\n${rows.join('\n')}\n</ul>` : '<p>No pull request is open.</p>'}
</body>
</html>
`;
}

module.exports = { slug, SLUG, index };

if (require.main === module) {
  const [what, arg] = process.argv.slice(2);
  if (what === 'slug' && arg) process.stdout.write(slug(arg) + '\n');
  else if ((what === 'index' || what === 'slugs') && arg) {
    const fs = require('node:fs');
    const prs = JSON.parse(fs.readFileSync(arg, 'utf8'));
    const sites = process.argv[4] ? fs.readFileSync(process.argv[4], 'utf8').split('\n').filter(Boolean) : [];
    process.stdout.write(what === 'index' ? index(prs, sites) : prs.map((p) => slug(p.headRefName) + '\n').join(''));
  } else {
    console.error('usage: node scripts/preview-site.js slug <branch> | index <prs.json> | slugs <prs.json>');
    process.exit(2);
  }
}
