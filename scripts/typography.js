// French typography in the strings of the app: a non-breaking space before : ; ? ! and inside « »
// (so none of them starts a line), the curly apostrophe, and one inclusive form (« seul·e »).
//
//   node scripts/typography.js          fixes the sources
//   lib/typography.test.ts              fails while something is left to fix
//
// It cannot tell French from English: a template shared by both languages takes its mark from lib/i18n.ts
// (`ask(label)`, `${label}${colon} ${value}`), never a typed " ?" or " :" (lib/punctuation.test.ts checks).
//
// Only string literals are read, with the TypeScript parser: code and comments are never touched.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const DIRS = ['app', 'components', 'lib'];
/** Its strings are the source of a script, where " ? " and " : " are code. */
const CODE = ['lib/widgetScript.ts'];

const NBSP = '\u00a0';
const LETTER = 'a-zàâäçéèêëîïôöùûüœ';
/** An elision ("l'eau", "jusqu'au"), which English never writes: its "don't" and "it's" are left alone. */
const ELISION = new RegExp(`(?<![${LETTER}\\\\])((?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu|presqu|quelqu|aujourd))\\\\?'(?=[${LETTER}h]|\\$\\{|$)`, 'gi');

/** The source of one literal's content, corrected. */
function fix(raw) {
  return raw
    .replace(ELISION, '$1’')
    .replace(/(?<=[^\s]) (?=[:;?!»](?![\w/=[(]))/g, NBSP)
    .replace(/^ (?=[:;?!»](?: |$))/, NBSP)
    .replace(/« /g, `«${NBSP}`)
    .replace(new RegExp(`(?<=[${LETTER}é])\\(e\\)`, 'g'), '·e');
}

function files(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) return files(at);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !CODE.includes(at) ? [at] : [];
  });
}

/** Every literal of one file that is not as it should be: where its content is, and what goes there. */
function findings(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const out = [];
  const visit = (node) => {
    // The source of a pattern: " ?" means "maybe a space" there.
    if (ts.isNewExpression(node) && node.expression.getText(source) === 'RegExp') return;
    const K = ts.SyntaxKind;
    // How many characters of the token open and close it.
    const edges = {
      [K.StringLiteral]: [1, 1],
      [K.NoSubstitutionTemplateLiteral]: [1, 1],
      [K.TemplateHead]: [1, 2],
      [K.TemplateMiddle]: [1, 2],
      [K.TemplateTail]: [1, 1],
      [K.JsxText]: [0, 0],
    }[node.kind];
    if (edges) {
      const from = (node.kind === K.JsxText ? node.pos : node.getStart(source)) + edges[0];
      const to = node.end - edges[1];
      const raw = text.slice(from, to);
      const fixed = fix(raw);
      if (fixed !== raw) out.push({ file, from, to, raw, fixed, line: source.getLineAndCharacterOfPosition(from).line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

const check = () => DIRS.flatMap(files).flatMap((f) => findings(f, fs.readFileSync(path.join(ROOT, f), 'utf8')));

module.exports = { check, fix };

if (require.main === module) {
  const all = check();
  for (const file of new Set(all.map((f) => f.file))) {
    let text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const f of all.filter((x) => x.file === file).sort((a, b) => b.from - a.from)) text = text.slice(0, f.from) + f.fixed + text.slice(f.to);
    fs.writeFileSync(path.join(ROOT, file), text);
  }
  console.log(`${all.length} strings fixed`);
}
