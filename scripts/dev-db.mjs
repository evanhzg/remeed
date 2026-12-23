// The database of https://dev.remeed.fr: the small Supabase of deploy/dev-db, for test accounts and test data.
//   npm run dev:db -- migrate       runs the migrations it doesn't have yet
//   npm run dev:db -- functions     puts supabase/functions on it
//   npm run dev:db -- copy EMAIL    replaces that account on dev with its current state on remeed.fr
//   npm run dev:db -- give EMAIL N  gives that account N meeds on dev (below zero takes some back)
//   npm run dev:db -- demo          makes (again) the made-up test account and its year of data, up to now
// Reads ~/.config/remeed/dev.env (written once by deploy/setup-dev.sh's "db" step, see docs/DEPLOY.md) and
// goes through the deploy user's SSH tunnel. "copy" also needs SUPABASE_ACCESS_TOKEN, to read production.
// Production is only ever read, and only by "copy". No personal data is printed.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  // This is the dev database: only here can accounts flagged dev be used (20270102000000_dev_accounts.sql).
  const mark = `do $do$ begin if to_regclass('public.app_config') is not null then
    insert into public.app_config (key, value) values ('env', '{"dev": true}') on conflict (key) do update set value = excluded.value;
  end if; end $do$;`;
  for (const f of readdirSync('supabase/migrations').filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    // Its own functions, from inside: never the real ones.
    const text = readFileSync(`supabase/migrations/${f}`, 'utf8').replaceAll('https://<project-ref>.supabase.co', 'http://gateway:8000');
    if (text.split('\n').some((l) => l.includes('<project-ref>') && !l.trim().startsWith('--'))) fail(`${f} names the project in a way this script doesn't know.`);
    sql(`begin;\n${text}\n;insert into dev_ops.applied (name) values (${lit(f)});\nnotify pgrst, 'reload schema';\ncommit;`);
    console.log('migrated', f);
  }
  sql(mark);
  // The small server kills its functions when several start together (512 MB in all), and reminders then ring
  // late or not at all: the sensors go after the reminders, and only when someone has one connected.
  sql(`select cron.alter_job(j.jobid, command := format('select pg_sleep(%s) where exists (select 1 from public.%I);', w.wait, w.links)
      || regexp_replace(regexp_replace(j.command, '^select pg_sleep[^;]*;', ''), '\\s*(where exists \\(select 1 from public\\.\\w+\\))?\\s*;?\\s*$', '')
      || format(' where exists (select 1 from public.%I);', w.links))
    from cron.job j join (values ('remeed-sensor', 25, 'sensor_links'), ('remeed-carelink', 40, 'carelink_links')) w(name, wait, links) on w.name = j.jobname;`);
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
    'public.account_flags': `t.user_id = ${id}`,
    'public.profiles': `t.user_id = ${id}`,
    'public.plans': `t.user_id = ${id}`,
    'public.meeds_accounts': `t.user_id = ${id}`,
    'public.meeds_days': `t.user_id = ${id}`,
    'public.meeds_opened': `t.user_id = ${id}`,
    'public.meeds_extra': `t.user_id = ${id}`,
    'public.records': `t.user_id = ${id}`,
    'public.messages': `t.owner_id = ${id} and t.author_id = ${id}`,
    'public.thread_follows': `t.owner_id = ${id} and t.user_id = ${id}`,
  };
  const got = {};
  // Not there until its migration has run on remeed.fr.
  for (const table of ['public.consents', 'public.account_flags', 'public.meeds_accounts', 'public.meeds_days', 'public.meeds_opened', 'public.meeds_extra']) if (!(await readProd(`select to_regclass('${table}') is not null as yes`))[0].yes) delete own[table];
  for (const [table, where] of Object.entries(own)) got[table] = (await readProd(`select coalesce(jsonb_agg(to_jsonb(t)), '[]') as rows from ${table} t where ${where}`))[0].rows;
  if (got['auth.users'].length !== 1) fail('No such account on remeed.fr.');

  let run = `begin;\ndelete from auth.users where id = ${lit(got['auth.users'][0].id)}::uuid or lower(email) = ${q};\n`;
  // Copied messages are old news: nothing to send.
  run += 'alter table public.messages disable trigger user;\n';
  // What is stored there may be from before the consent question: copied as it is.
  const ASKS = ['records', 'thread_follows', ...(got['public.meeds_days'] ? ['meeds_days'] : [])];
  for (const t of ASKS) run += `alter table public.${t} disable trigger ${t}_need_consent;\n`;
  for (const [table, rows] of Object.entries(got)) {
    if (!rows.length) continue;
    const [schema, name] = table.split('.');
    const cols = sql(`select column_name c from information_schema.columns where table_schema = '${schema}' and table_name = '${name}' and is_generated = 'NEVER' and is_identity = 'NO'`, true).map((r) => r.c).filter((c) => c in rows[0]);
    const list = cols.map((c) => `"${c}"`).join(', ');
    run += `insert into ${table} (${list}) select ${list} from jsonb_populate_recordset(null::${table}, ${lit(rows)}::jsonb);\n`;
  }
  // A dev account is shut out of remeed.fr by this date; not here.
  run += `update auth.users set banned_until = null where id = ${lit(got['auth.users'][0].id)}::uuid and banned_until = '2999-12-31T00:00:00Z';\n`;
  for (const t of ASKS) run += `alter table public.${t} enable trigger ${t}_need_consent;\n`;
  sql(`${run}alter table public.messages enable trigger user;\ncommit;`);
  for (const [table, rows] of Object.entries(got)) {
    const [{ n }] = sql(`select count(*)::int n from ${table} t where ${own[table]}`, true);
    console.log(table, `${n}/${rows.length}`);
    if (n !== rows.length) process.exitCode = 1;
  }
}

/** Meeds, on dev only (supabase/migrations/20270107000000_meeds.sql). */
function give(email, n) {
  if (!email?.includes('@') || !/^-?[1-9]\d{0,4}$/.test(n ?? '')) fail('Which account, and how many? npm run dev:db -- give EMAIL 100');
  const who = `(select id from auth.users where lower(email) = lower(${lit(email.trim())}))`;
  const [{ given }] = sql(`select public.meeds_give(${lit(email)}, ${n}) as given`, true);
  const [{ has, plan }] = sql(`select public.meeds_balance(${who}) as has, public.has_design(${who}) as plan`, true);
  console.log(`given: ${n} (${given} in all). The account now has ${has} on dev.${plan ? '' : ' It has no remeed design there, so they will not show.'}`);
}

const DEMO = {
  camille: { id: 'de300000-0000-4000-8000-000000000001', email: 'camille@demo.test', name: 'Camille (démo)' },
  sam: { id: 'de300000-0000-4000-8000-000000000002', email: 'sam@demo.test', name: 'Sam (démo)' },
};
/** The password of both, made once and kept beside the other dev secrets, never in the repo. */
const DEMO_FILE = join(homedir(), '.config/remeed/demo-account.txt');
function demoPassword() {
  if (existsSync(DEMO_FILE)) return readFileSync(DEMO_FILE, 'utf8').match(/^password: (.+)$/m)[1];
  const word = () => Array.from({ length: 5 }, (_, i) => (i % 2 ? 'aeiou' : 'bdfglmnprstv')).map((set) => set[randomInt(set.length)]).join('');
  const password = `${word()}-${word()}-${word()}-${randomInt(100, 999)}`;
  writeFileSync(DEMO_FILE, `Test accounts of https://dev.remeed.fr (made-up data)\n${DEMO.camille.email}\n${DEMO.sam.email}\npassword: ${password}\n`, { mode: 0o600 });
  chmodSync(DEMO_FILE, 0o600);
  return password;
}

/** Camille, with a year of made-up data up to now, and Sam, in Camille's circle. Both flagged dev. Made again from nothing each time. */
async function demo() {
  process.env.TZ = 'Europe/Paris';
  const { demoYear, demoFriend } = await import('./demo-year.ts');
  if (!sql('select public.is_dev_database() as dev', true)[0].dev) throw new Error('Not marked as the dev database: run migrate first.');
  const { camille, sam } = DEMO;
  const { records, messages } = demoYear(Date.now(), camille.id);
  const both = [[camille, records], [sam, demoFriend(Date.now())]];
  const password = demoPassword();
  let run = `begin;\ndelete from auth.users where id in ('${camille.id}', '${sam.id}') or email in ('${camille.email}', '${sam.email}');\n`;
  for (const [who] of both) {
    run += `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', '${who.id}', 'authenticated', 'authenticated', '${who.email}', extensions.crypt(${lit(password)}, extensions.gen_salt('bf', 10)), now(),
        '{"provider": "email", "providers": ["email"]}', '{}', now() - interval '1 year', now(), '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), '${who.id}', '${who.id}', 'email', jsonb_build_object('sub', '${who.id}', 'email', '${who.email}', 'email_verified', true), now(), now(), now());
      insert into public.account_flags (user_id, dev) values ('${who.id}', true);
      insert into public.consents (user_id, version, given) values ('${who.id}', public.consent_min_version(), true);
      insert into public.profiles (user_id, name) values ('${who.id}', ${lit(who.name)});\n`;
  }
  for (const [who, rows] of both) {
    run += `insert into public.records (user_id, store, id, data, updated_at)
      select '${who.id}', store, id, data, now() from jsonb_to_recordset(${lit(rows)}::jsonb) as t(store text, id text, data jsonb);\n`;
  }
  // Everything of "remeed design" open, to try it.
  run += `insert into public.plans (user_id, until, source) values ('${camille.id}', null, 'gift');
    insert into public.shares (owner_id, member_id, role, scopes) values
      ('${camille.id}', '${sam.id}', 'editor', '{diabetes,reminders,stock,lists,goals}'), ('${sam.id}', '${camille.id}', 'viewer', '{reminders,stock}');
    insert into public.share_views (owner_id, member_id, scope, seen_at) values
      ('${camille.id}', '${sam.id}', 'reminders', now() - interval '2 hours'), ('${camille.id}', '${sam.id}', 'stock', now() - interval '3 days');
    alter table public.messages disable trigger user;
    insert into public.messages (owner_id, thread, author_id, body, created_at)
      select '${camille.id}', thread, case when mine then '${camille.id}'::uuid else '${sam.id}'::uuid end, body, at
      from jsonb_to_recordset(${lit(messages)}::jsonb) as t(thread text, mine boolean, body text, at timestamptz);
    alter table public.messages enable trigger user;\ncommit;`;
  sql(run);
  for (const { store, n } of sql(`select store, count(*)::int n from public.records where user_id = '${camille.id}' group by store order by n desc`, true)) console.log(store, n);
  console.log(`${camille.email} and ${sam.email} are ready; their password is in ${DEMO_FILE}`);
}

const [what, arg, more] = process.argv.slice(2);
const job = { migrate, functions, copy: () => copy(arg), give: () => give(arg, more), demo }[what];
if (!job) fail('migrate, functions, copy EMAIL, give EMAIL N or demo');
try {
  if (what !== 'functions') await reach();
  await job();
} catch (e) {
  fail(e.message);
}
process.exit();
