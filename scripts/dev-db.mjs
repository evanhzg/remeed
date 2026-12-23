// The database of https://dev.remeed.fr: the small Supabase of deploy/dev-db, for test accounts and test data.
//   npm run dev:db -- migrate       runs the migrations it doesn't have yet
//   npm run dev:db -- functions     puts supabase/functions on it
//   npm run dev:db -- copy EMAIL    replaces that account on dev with its current state on remeed.fr
// Reads ~/.config/remeed/dev.env (written once by deploy/setup-dev.sh's "db" step, see docs/DEPLOY.md) and
// goes through the deploy user's SSH tunnel. "copy" also needs SUPABASE_ACCESS_TOKEN, to read production.
// Production is only ever read, and only by "copy". No personal data is printed.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const fail = (why) => {
  console.error(why);
  process.exit(1);
};
const ENV = process.env.REMEED_DEV_ENV || join(homedir(), '.config/remeed/dev.env');
if (!existsSync(ENV)) fail(`${ENV} is missing: see docs/DEPLOY.md.`);
const env = Object.fromEntries(readFileSync(ENV, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
// LOCAL=folder: a trial on this computer (docker compose in that folder), without SSH.
const LOCAL = process.env.DEV_DB_LOCAL;
const KEY = process.env.PREVIEW_KEY || join(homedir(), '.ssh/remeed_deploy');
const HOST = process.env.PREVIEW_HOST || 'deploy@213.130.147.107';
const SSH = ['-i', KEY, '-o', 'StrictHostKeyChecking=yes', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20'];
const FUNCTIONS = '/srv/remeed-dev/functions/';

const open = (port) => new Promise((ok) => {
  const s = connect(port, '127.0.0.1', () => (s.destroy(), ok(true)));
  s.on('error', () => ok(false));
});

let port = 54322;
let tunnel;
async function reach() {
  if (LOCAL) return;
  port = 54300 + Math.floor(Math.random() * 90) + 100;
  tunnel = spawn('ssh', [...SSH, '-o', 'ExitOnForwardFailure=yes', '-N', '-L', `127.0.0.1:${port}:127.0.0.1:54322`, HOST], { stdio: ['ignore', 'ignore', 'inherit'] });
  process.on('exit', () => tunnel.kill());
  for (let i = 0; i < 60; i++) {
    if (await open(port)) return;
    if (tunnel.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  fail('The server did not open the tunnel.');
}

/** Runs SQL on dev. Nothing of it reaches the command line or the screen; answers are JSON rows. */
function sql(query, rows = false) {
  const text = rows ? `select coalesce(jsonb_agg(q), '[]') from (${query}) q` : query;
  const r = spawnSync('psql', ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse', '-v', 'SHOW_CONTEXT=never'], {
    input: text, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, PGPASSWORD: env.DEV_DB_PASSWORD },
  });
  if (r.status !== 0) throw new Error((r.stderr || String(r.error ?? 'psql failed')).split('\n')[0].slice(0, 300));
  return rows ? JSON.parse(r.stdout) : undefined;
}

/** A value as an SQL text literal, whatever it contains. */
const lit = (v) => {
  const tag = `$q${randomBytes(6).toString('hex')}$`;
  return `${tag}${typeof v === 'string' ? v : JSON.stringify(v)}${tag}`;
};

function migrate() {
  sql(`set client_min_messages = warning;
    create schema if not exists dev_ops; revoke all on schema dev_ops from public;
    create table if not exists dev_ops.applied (name text primary key, at timestamptz not null default now());
    create extension if not exists pg_cron; create extension if not exists pg_net with schema extensions;
    delete from vault.secrets where name = 'push_cron_secret';`);
  sql(`do $do$ begin perform vault.create_secret(${lit(env.DEV_CRON_SECRET)}, 'push_cron_secret'); end $do$;`);
  const done = new Set(sql('select name from dev_ops.applied', true).map((r) => r.name));
  for (const f of readdirSync('supabase/migrations').filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    // Its own functions, from inside: never the real ones.
    const text = readFileSync(`supabase/migrations/${f}`, 'utf8').replaceAll('https://<project-ref>.supabase.co', 'http://gateway:8000');
    if (text.split('\n').some((l) => l.includes('<project-ref>') && !l.trim().startsWith('--'))) fail(`${f} names the project in a way this script doesn't know.`);
    sql(`begin;\n${text}\n;insert into dev_ops.applied (name) values (${lit(f)});\nnotify pgrst, 'reload schema';\ncommit;`);
    console.log('migrated', f);
  }
  // The small server drops runs when its functions all start on the same second (reminders then ring a
  // minute late): the sensors go after the reminders. remeed.fr has no such trouble.
  sql(`select cron.alter_job(jobid, command := 'select pg_sleep(' || case jobname when 'remeed-sensor' then 25 else 40 end || ');' || command)
    from cron.job where jobname in ('remeed-sensor', 'remeed-carelink') and command not like 'select pg_sleep%';`);
}

function functions() {
  execFileSync('sh', ['scripts/build-functions.sh']);
  const out = mkdtempSync(join(tmpdir(), 'remeed-fn-'));
  try {
    execFileSync('cp', ['-r', 'supabase/functions/.', out]);
    writeFileSync(join(out, 'version'), randomBytes(8).toString('hex'));
    // --chmod: the temporary folder is closed to others, the server's reader isn't its owner.
    const args = ['-rlt', '--delete', '--chmod=D755,F644'];
    if (LOCAL) execFileSync('rsync', [...args, `${out}/`, `${LOCAL}/functions/`]);
    else execFileSync('rsync', [...args, '-e', ['ssh', ...SSH].join(' '), `${out}/`, `${HOST}:${FUNCTIONS}`]);
  } finally {
    rmSync(out, { recursive: true });
  }
  console.log('functions are up');
}

async function readProd(query) {
  const ref = readFileSync('lib/supabase.ts', 'utf8').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)[1];
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query/read-only`, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  // The number only: the message may quote a row.
  if (!r.ok) throw new Error(`reading production: ${r.status}`);
  return r.json();
}

/**
 * The account as it is now: sign-in (same password), records, plan, and its own side of the chats.
 * Left out on purpose: the other people of the circle (their data isn't ours to copy), phones'
 * notification addresses (everything would ring twice), widget and invitation codes, and the
 * CareLink and sensor links (their keys change at each use: two copies would cut the real one off).
 */
async function copy(email) {
  if (!email?.includes('@')) fail('Which account? npm run dev:db -- copy EMAIL');
  if (!process.env.SUPABASE_ACCESS_TOKEN) fail('SUPABASE_ACCESS_TOKEN is missing.');
  const q = lit(email.trim().toLowerCase());
  const id = `(select id from auth.users where lower(email) = ${q})`;
  const own = {
    'auth.users': `t.id = ${id}`,
    'auth.identities': `t.user_id = ${id}`,
    'public.consents': `t.user_id = ${id}`,
    'public.profiles': `t.user_id = ${id}`,
    'public.plans': `t.user_id = ${id}`,
    'public.records': `t.user_id = ${id}`,
    'public.messages': `t.owner_id = ${id} and t.author_id = ${id}`,
    'public.thread_follows': `t.owner_id = ${id} and t.user_id = ${id}`,
  };
  const got = {};
  // Not there until its migration has run on remeed.fr.
  if (!(await readProd("select to_regclass('public.consents') is not null as yes"))[0].yes) delete own['public.consents'];
  for (const [table, where] of Object.entries(own)) got[table] = (await readProd(`select coalesce(jsonb_agg(to_jsonb(t)), '[]') as rows from ${table} t where ${where}`))[0].rows;
  if (got['auth.users'].length !== 1) fail('No such account on remeed.fr.');

  let run = `begin;\ndelete from auth.users where id = ${lit(got['auth.users'][0].id)}::uuid or lower(email) = ${q};\n`;
  // Copied messages are old news: nothing to send.
  run += 'alter table public.messages disable trigger user;\n';
  // What is stored there may be from before the consent question: copied as it is.
  const ASKS = ['records', 'thread_follows'];
  for (const t of ASKS) run += `alter table public.${t} disable trigger ${t}_need_consent;\n`;
  for (const [table, rows] of Object.entries(got)) {
    if (!rows.length) continue;
    const [schema, name] = table.split('.');
    const cols = sql(`select column_name c from information_schema.columns where table_schema = '${schema}' and table_name = '${name}' and is_generated = 'NEVER' and is_identity = 'NO'`, true).map((r) => r.c).filter((c) => c in rows[0]);
    const list = cols.map((c) => `"${c}"`).join(', ');
    run += `insert into ${table} (${list}) select ${list} from jsonb_populate_recordset(null::${table}, ${lit(rows)}::jsonb);\n`;
  }
  for (const t of ASKS) run += `alter table public.${t} enable trigger ${t}_need_consent;\n`;
  sql(`${run}alter table public.messages enable trigger user;\ncommit;`);
  for (const [table, rows] of Object.entries(got)) {
    const [{ n }] = sql(`select count(*)::int n from ${table} t where ${own[table]}`, true);
    console.log(table, `${n}/${rows.length}`);
    if (n !== rows.length) process.exitCode = 1;
  }
}

const [what, arg] = process.argv.slice(2);
const job = { migrate, functions, copy: () => copy(arg) }[what];
if (!job) fail('migrate, functions or copy EMAIL');
try {
  if (what !== 'functions') await reach();
  await job();
} catch (e) {
  fail(e.message);
}
process.exit();
