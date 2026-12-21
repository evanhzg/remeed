// Builds public/medicines/NN.json from the official French list of medicines (BDPM), so that a
// scanned box is named by remeed itself: which medicine someone takes is never sent elsewhere.
// Run `npm run medicines` now and then, and commit the result. Files are split by two digits of
// the code: a scan loads about 10 KB, and the server only sees which hundredth was asked.
// One entry: code → [name, units in the box, unit, insulin kind, units of insulin per container].
const fs = require('node:fs');
const path = require('node:path');

const FROM = 'https://base-donnees-publique.medicaments.gouv.fr/download/file/';
const OUT = path.join(__dirname, '..', 'public', 'medicines');

/** Taken one by one: "plaquette(s) de 16 comprimé(s)" is 16. */
const PIECES = [
  ['tablet', /^comprim/], ['capsule', /^(gélule|capsule)/], ['suppository', /^suppositoire/], ['lozenge', /^pastille/],
  ['gum', /^gomme/], ['ovule', /^ovule/], ['lyophilisate', /^lyophilisat/], ['film', /^film/],
];
/** Counted as they come: "5 flacon(s) en verre de 10 ml" is 5. */
const CONTAINERS = [
  ['pen', /^stylo/], ['cartridge', /^cartouche/], ['syringe', /^seringue/], ['ampoule', /^ampoule/], ['vial', /^flacon/], ['sachet', /^sachet/],
  ['dose', /^(récipient|unidose)/], ['patch', /^(dispositif|patch)/], ['tube', /^tube/],
];
const unitOf = (table, word) => table.find(([, re]) => re.test(word))?.[0];

/** How many, and of what, or nothing when the text leaves a doubt. */
function pack(label) {
  const s = label.toLowerCase().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (/ \+ | et \d|;|multiple|\blots?\b|\d+ ?x ?\d*[2-9]/.test(s)) return undefined;
  const pens = /(\d+) stylos?/.exec(s) ?? (/stylo\(?s?\)? (pré|jetable)/.test(s) || /dans (des )?stylos? /.test(s) ? /^(\d+) cartouche/.exec(s) : null);
  if (pens) return { n: Number(pens[1]), unit: 'pen' };
  const first = /^(?:boîte de )?(\d+) ([a-zéè]+)/.exec(s);
  // "32 comprimés conditionnés en 4 plaquettes de 8 comprimés": the total comes first.
  const total = first && unitOf(PIECES, first[2]);
  if (total) return Number(first[1]) > 0 && Number(first[1]) <= 1000 ? { n: Number(first[1]), unit: total } : undefined;
  const pieces = [...s.matchAll(/\bde (\d+)(?: x 1)? ([a-zéè]+)/g)].map((m) => ({ n: Number(m[1]), unit: unitOf(PIECES, m[2]) })).filter((p) => p.unit);
  if (pieces.length > 1) return undefined;
  if (pieces.length) {
    const n = pieces[0].n * (first ? Number(first[1]) : 1);
    return n > 0 && n <= 1000 ? { n, unit: pieces[0].unit } : undefined;
  }
  if (!first) return undefined;
  const unit = unitOf(CONTAINERS, first[2]);
  const n = Number(first[1]);
  return unit && n > 0 && n <= 1000 ? { n, unit } : undefined;
}

/** "DOLIPRANE 1000 mg, comprimé" → "Doliprane 1000 mg". A part with a digit stays: it may be the strength. */
function tidy(name) {
  return name
    .replace(/\s+/g, ' ')
    .replace(/, [^\d]*$/, '')
    .replace(/[A-ZÀ-ÖØ-Þ]{4,}/g, (w) => w[0] + w.slice(1).toLowerCase())
    .trim()
    .slice(0, 80);
}

const BASAL = /GLARGINE|DÉGLUDEC|DEGLUDEC|DÉTÉMIR|DETEMIR|ISOPHANE/;
/** basal or rapid, only for one plain insulin: a mix is neither (Humalog Mix only says so in its name). */
function insulinKind(substances, name = '') {
  if (/\bmix|profil|mixtard/i.test(name)) return undefined;
  const all = [...new Set(substances.map((x) => x.trim().toUpperCase()))];
  if (!all.length || !all.every((x) => x.includes('INSULINE')) || all.some((x) => /BIPHASIQUE|PROTAMINE/.test(x))) return undefined;
  const kinds = new Set(all.map((x) => (BASAL.test(x) ? 'basal' : 'rapid')));
  return kinds.size === 1 ? [...kinds][0] : undefined;
}

/** "100 unités/ml" in "3 ml" → 300. */
function unitsPer(name, label) {
  const strength = /(\d+) ?(?:unités internationales|unités|ui) ?\/ ?(?:1 )?ml/i.exec(name);
  const volume = [...label.matchAll(/(\d+(?:,\d+)?) *ml/gi)];
  return strength && volume.length === 1 ? Math.round(Number(strength[1]) * Number(volume[0][1].replace(',', '.'))) : undefined;
}

function build(cisText, cipText, compoText) {
  const rows = (t) => t.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  const names = new Map(rows(cisText).map((r) => [r[0], r[1]]));
  const substances = new Map();
  for (const r of rows(compoText)) substances.set(r[0], [...(substances.get(r[0]) ?? []), r[3]]);
  const out = {};
  for (const r of rows(cipText)) {
    const name = names.get(r[0]);
    const code = r[6];
    if (!name || !/^3400\d{9}$/.test(code)) continue;
    const p = pack(r[2]);
    const kind = insulinKind(substances.get(r[0]) ?? [], name);
    out[code] = [tidy(name), ...(p ? [p.n, p.unit] : []), ...(p && kind && ['pen', 'cartridge', 'vial'].includes(p.unit) ? [kind, unitsPer(name, r[2])].filter((x) => x !== undefined) : [])];
  }
  return out;
}

async function main() {
  const get = async (file) => {
    const res = await fetch(FROM + file);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    const bytes = await res.arrayBuffer();
    // The site mixes both encodings from one file to the next.
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  };
  const all = build(...(await Promise.all(['CIS_bdpm.txt', 'CIS_CIP_bdpm.txt', 'CIS_COMPO_bdpm.txt'].map(get))));
  const codes = Object.keys(all).sort();
  if (codes.length < 15000) throw new Error(`only ${codes.length} medicines: the official files have changed`);
  const files = {};
  for (const c of codes) (files[c.slice(10, 12)] ??= []).push(`${JSON.stringify(c)}:${JSON.stringify(all[c])}`);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const [k, lines] of Object.entries(files)) fs.writeFileSync(path.join(OUT, `${k}.json`), `{\n${lines.join(',\n')}\n}\n`);
  console.log(`${codes.length} medicines in ${Object.keys(files).length} files, ${codes.filter((c) => all[c].length > 1).length} with their pack size, ${codes.filter((c) => all[c].length > 3).length} insulins`);
}

module.exports = { build, insulinKind, pack, tidy, unitsPer };
if (require.main === module) main().catch((e) => (console.error(e), process.exit(1)));
