// The database of https://dev.remeed.fr: a Supabase project of its own, for test accounts and test data.
//   npm run dev:db -- setup         once: settings, secrets, then migrate and functions; writes .env.dev.local
//   npm run dev:db -- migrate       runs the migrations it doesn't have yet
//   npm run dev:db -- functions     puts supabase/functions on it
//   npm run dev:db -- copy EMAIL    replaces that account on dev with its current state on remeed.fr
// SUPABASE_DEV_TOKEN: a Supabase token that reaches the dev project (and production, for copy).
// DEV_REF: the dev project, for setup; afterwards it is read from .env.dev.local.
// Production is only ever read, and only by "copy". No personal data is printed.
import { execFileSync } from 'node:child_process';
import { createECDH, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const ENV = '.env.dev.local';
const REF = /https:\/\/([a-z0-9]+)\.supabase\.co/;
const PROD = readFileSync('lib/supabase.ts', 'utf8').match(REF)[1];
const DEV = process.env.DEV_REF || (existsSync(ENV) ? readFileSync(ENV, 'utf8').match(REF)?.[1] : '');
const TOKEN = process.env.SUPABASE_DEV_TOKEN;
const fail = (why) => {
  console.error(why);
  process.exit(1);
};
if (!TOKEN) fail('SUPABASE_DEV_TOKEN is missing.');
if (!/^[a-z0-9]{15,30}$/.test(DEV ?? '')) fail(`No dev project: set DEV_REF, or run setup to write ${ENV}.`);
if (DEV === PROD) fail('That is the production project.');

async function api(path, method = 'GET', body) {
  const form = body instanceof FormData;
  const r = await fetch(`https://api.supabase.com/v1/projects/${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
  });
  const text = await r.text();
  // The message only: an answer of the database may quote a row.
  if (!r.ok) throw new Error(`${method} ${path.replace(/^[a-z0-9]+/, 'project')}: ${r.status} ${path.includes('/database/') && path.startsWith(PROD) ? '' : (JSON.parse(text || '{}').message ?? '').split('\n')[0]}`);
  return text ? JSON.parse(text) : null;
}
const sql = (query) => api(`${DEV}/database/query`, 'POST', { query });
const readProd = (query) => api(`${PROD}/database/query/read-only`, 'POST', { query });

/** A value as an SQL text literal, whatever it contains. */
const lit = (v) => {
  const tag = `$q${randomBytes(6).toString('hex')}$`;
  return `${tag}${typeof v === 'string' ? v : JSON.stringify(v)}${tag}`;
};

async function migrate() {
  await sql('create schema if not exists dev_ops; revoke all on schema dev_ops from public; create table if not exists dev_ops.applied (name text primary key, at timestamptz not null default now())');
  const done = new Set((await sql('select name from dev_ops.applied')).map((r) => r.name));
  for (const f of readdirSync('supabase/migrations').filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const text = readFileSync(`supabase/migrations/${f}`, 'utf8').replaceAll('<project-ref>', DEV);
    await sql(`begin;\n${text}\n;insert into dev_ops.applied (name) values (${lit(f)});\ncommit;`);
    console.log('migrated', f);
  }
}

async function functions() {
  execFileSync('sh', ['scripts/build-functions.sh']);
  for (const slug of readdirSync('supabase/functions')) {
    const dir = `supabase/functions/${slug}`;
    if (!existsSync(`${dir}/index.ts`)) continue;
    const form = new FormData();
    form.append('metadata', JSON.stringify({ entrypoint_path: 'index.ts', name: slug, verify_jwt: false }));
    const shared = existsSync(`${dir}/_shared`) ? readdirSync(`${dir}/_shared`).map((f) => `_shared/${f}`) : [];
    for (const f of ['index.ts', ...shared]) form.append('file', new Blob([readFileSync(`${dir}/${f}`)], { type: 'application/typescript' }), f);
    await api(`${DEV}/functions/deploy?slug=${slug}`, 'POST', form);
    console.log('deployed', slug);
  }
}

async function setup() {
  // Sign-up is open here: that is what the dev address is for. Production is by invitation.
  await api(`${DEV}/config/auth`, 'PATCH', {
    site_url: 'https://dev.remeed.fr/', uri_allow_list: 'https://dev.remeed.fr/**,http://localhost:8081/**',
    disable_signup: false, mailer_autoconfirm: true, password_min_length: 10,
  });
  await sql("create extension if not exists pg_cron; create extension if not exists pg_net with schema extensions; select 1");
  const keys = await api(`${DEV}/api-keys?reveal=true`);
  const key = keys.find((k) => k.type === 'publishable')?.api_key ?? keys.find((k) => k.name === 'anon')?.api_key;
  if (!key) fail('The dev project has no public key.');
  // Its own secrets. Run again, setup keeps them: phones are subscribed with this key.
  const has = new Set((await api(`${DEV}/secrets`)).map((s) => s.name));
  let vapid = existsSync(ENV) ? readFileSync(ENV, 'utf8').match(/^EXPO_PUBLIC_VAPID_KEY=(.+)$/m)?.[1] : '';
  if (!vapid || !has.has('VAPID_PRIVATE_KEY')) {
    const pair = createECDH('prime256v1');
    pair.generateKeys();
    vapid = pair.getPublicKey('base64url');
    const cron = randomBytes(32).toString('hex');
    await api(`${DEV}/secrets`, 'POST', [
      { name: 'VAPID_PUBLIC_KEY', value: vapid },
      // Padded: the number may start with zeros.
      { name: 'VAPID_PRIVATE_KEY', value: Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()]).subarray(-32).toString('base64url') },
      { name: 'VAPID_SUBJECT', value: 'mailto:contact@remeed.fr' },
      { name: 'PUSH_CRON_SECRET', value: cron },
      { name: 'SENSOR_KEY', value: randomBytes(32).toString('base64') },
    ]);
    await sql(`delete from vault.secrets where name = 'push_cron_secret'; select 1 from vault.create_secret(${lit(cron)}, 'push_cron_secret')`);
  }
  writeFileSync(ENV, `EXPO_PUBLIC_SUPABASE_URL=https://${DEV}.supabase.co\nEXPO_PUBLIC_SUPABASE_KEY=${key}\nEXPO_PUBLIC_VAPID_KEY=${vapid}\n`);
  await migrate();
  await functions();
  console.log(`Ready. ${ENV} is written; its three values go to the repository's secrets (docs/DEPLOY.md).`);
}

/**
 * The account as it is now: sign-in (same password), records, plan, and its own side of the chats.
 * Left out on purpose: the other people of the circle (their data isn't ours to copy), phones'
 * notification addresses (everything would ring twice), widget and invitation codes, and the
 * CareLink and sensor links (their keys change at each use: two copies would cut the real one off).
 */
async function copy(email) {
  if (!email?.includes('@')) fail('Which account? npm run dev:db -- copy EMAIL');
  const q = lit(email.trim().toLowerCase());
  const id = `(select id from auth.users where lower(email) = ${q})`;
  const own = {
    'auth.users': `t.id = ${id}`,
    'auth.identities': `t.user_id = ${id}`,
    'public.profiles': `t.user_id = ${id}`,
    'public.plans': `t.user_id = ${id}`,
    'public.records': `t.user_id = ${id}`,
    'public.messages': `t.owner_id = ${id} and t.author_id = ${id}`,
    'public.thread_follows': `t.owner_id = ${id} and t.user_id = ${id}`,
  };
  const got = {};
  for (const [table, where] of Object.entries(own)) got[table] = (await readProd(`select coalesce(jsonb_agg(to_jsonb(t)), '[]') as rows from ${table} t where ${where}`))[0].rows;
  if (got['auth.users'].length !== 1) fail('No such account on remeed.fr.');

  let run = `begin;\ndelete from auth.users where id = ${lit(got['auth.users'][0].id)}::uuid or lower(email) = ${q};\n`;
  // Copied messages are old news: nothing to send.
  run += 'alter table public.messages disable trigger user;\n';
  for (const [table, rows] of Object.entries(got)) {
    if (!rows.length) continue;
    const [schema, name] = table.split('.');
    const cols = (await sql(`select column_name c from information_schema.columns where table_schema = '${schema}' and table_name = '${name}' and is_generated = 'NEVER'`)).map((r) => r.c).filter((c) => c in rows[0]);
    const list = cols.map((c) => `"${c}"`).join(', ');
    run += `insert into ${table} (${list}) select ${list} from jsonb_populate_recordset(null::${table}, ${lit(rows)}::jsonb);\n`;
  }
  await sql(`${run}alter table public.messages enable trigger user;\ncommit;`);
  for (const [table, rows] of Object.entries(got)) {
    const [{ n }] = await sql(`select count(*)::int n from ${table} t where ${own[table]}`);
    console.log(table, `${n}/${rows.length}`);
    if (n !== rows.length) process.exitCode = 1;
  }
}

const [what, arg] = process.argv.slice(2);
const job = { setup, migrate, functions, copy: () => copy(arg) }[what];
if (!job) fail('setup, migrate, functions or copy EMAIL');
await job().catch((e) => fail(e.message));
