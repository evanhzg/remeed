# Deploy to remeed.fr (Hostinger VPS)

Every push to `main` runs typecheck, tests and the web build, then uploads `dist/` to the VPS over SSH with rsync.
Pull requests only build.

## One-time setup

### 0. Enable the workflow
The workflow file is in `deploy/ci-deploy.yml`. Claude's GitHub access can't create workflow files, so add it once yourself:
on GitHub, choose **Add file → Create new file**, name it `.github/workflows/ci-deploy.yml`, paste the contents of `deploy/ci-deploy.yml`, and commit to `main`.

### 1. On the VPS
```bash
# a dedicated deploy user, and the folder the app lives in
sudo adduser --disabled-password --gecos "" deploy
sudo install -d -o deploy -g deploy /var/www/remeed.fr
sudo apt-get install -y rsync
```
DNS (IONOS): `A` records for `remeed.fr` and `www.remeed.fr` to the VPS, and no `AAAA` record.
Then `deploy/setup-remeed-fr.sh prepare`, and `https` once the DNS answers: they install `deploy/nginx-remeed.conf` and get the certificate. certbot renews it by itself and reloads nginx.

### The old address
`https://tools.evanhz.fr/remeed` was the app's address until December 2026. It still serves the last build made for it (branch `old-address`), because a browser keeps an app's data per address: that build tells people to move, and sends everyone without data there straight to remeed.fr. Its nginx block is `deploy/nginx-old-address.conf`. Once nobody uses it, replace the block with a redirect to `https://remeed.fr/`.

### 2. Deploy key (on your computer)
```bash
ssh-keygen -t ed25519 -N "" -C "remeed-deploy" -f remeed_deploy
ssh-copy-id -i remeed_deploy.pub deploy@YOUR_VPS_IP
ssh-keyscan -p 22 YOUR_VPS_IP          # copy the output for VPS_KNOWN_HOSTS
```

### 3. GitHub secrets
In the repo, go to Settings → Secrets and variables → Actions → New repository secret:

| Secret | Value |
|---|---|
| `VPS_HOST` | VPS IP or hostname |
| `VPS_USER` | `deploy` |
| `VPS_PORT` | SSH port (optional, default 22) |
| `VPS_SSH_KEY` | contents of `remeed_deploy` (the **private** key) |
| `VPS_KNOWN_HOSTS` | output of `ssh-keyscan` |
| `VPS_PATH` | `/var/www/remeed.fr` (**must** end in `/remeed.fr`; rsync `--delete` cleans this folder only) |

Then re-run the workflow (Actions → CI & deploy → Run workflow), or push to `main`.

## Versions

The version is worked out from git history at build time (`scripts/version.js`, read by `app.config.js`), never typed by hand. From v1.0.0, each pull request merged into main moves it once: a feature 1.4.2 → 1.5.0, a fix or visible change 1.4.2 → 1.4.3, a break in the synced data 2.0.0, and nothing for docs, tests or deploy only. A pull request says which with a `Release: feature`, `Release: fix`, `Release: none` or `Release: major` line in one of its commits. Without one, a change to the app counts as a fix. The build number (iOS `buildNumber`, Android `versionCode`) is the count of commits.

`node scripts/version.js --log` lists each pull request and the version it made. Anything not on main yet is `<next>-dev`. After a deploy, CI publishes the GitHub release `v<version>` with its notes, unless the version didn't move. CI checks out the whole history for this (`fetch-depth: 0`) and refuses to build without it.

## Manual deploy
```bash
npm run build:web
rsync -az --delete dist/ deploy@YOUR_VPS_IP:/var/www/remeed.fr/
```

## The preview: dev.remeed.fr

Changes are tried there before they go to remeed.fr. Every push to any branch but `main` (and `old-address`) builds the app and puts it on https://dev.remeed.fr, **without** typecheck or tests (`.github/workflows/preview.yml`). The last push wins there (each branch also keeps a site of its own, below); the tag at the top of the page names the branch and commit. Merging to `main` is still what updates remeed.fr, after all the tests.

Quicker still, from a computer holding the deploy key: `npm run preview` builds the folder as it is, uncommitted changes included, and uploads it.

### One site per branch

Each branch also gets a site of its own, which no other branch replaces: **https://dev.remeed.fr/b/&lt;slug&gt;/** (`.github/workflows/preview-branch.yml`), so every open pull request can be tried at once. The slug is the branch's name when it is already short and plain (`persona-pr7-first-run` → `/b/persona-pr7-first-run/`); any other name is made lower case with dashes, cut to 40 letters, and gets six characters of its SHA-1 (`fix/Sign-in` → `/b/fix-sign-in-9f0c4f/`), as does a plain name that already ends like one. So two branches don't share a folder, short of a clash of those six characters (`scripts/preview-site.js`). https://dev.remeed.fr/b/ lists the open pull requests, with a link to those whose site is there: a branch gets one from its first push that carries `preview-branch.yml` (so after it takes main).

- Each one is built for its folder (`PREVIEW_BASE=/b/<slug>`, `app.config.js`): its links, its manifest (its own `id`, `start_url` and `scope`: it installs next to dev.remeed.fr, not over it) and its service worker, whose scope and caches are its folder's (`remeed@b/<slug>/<version>`, a name no root worker clears; `scripts/stamp-sw.js`, `public/sw.js`). The root's service worker leaves `/b/` alone. Once a site is taken away, its worker on a phone shows nothing more: at the next push it finds its own `sw.js` gone (404), lets go of its push address and unregisters.
- Only an older push of the same branch is cancelled. The account, the database and `/_live/roadmap.json` are dev.remeed.fr's, shared by all.
- The sites live in `/var/www/dev-branches/b/<slug>/` on the server, beside `/var/www/dev.remeed.fr/` rather than in it (an upload there deletes what it doesn't have). `sh deploy/setup-dev.sh branches` shows how the live nginx config would change (`diff -u`) and stops; read it (only the `/b/` lines of the map and the `location ^~ /b/` block should change), then `sh deploy/setup-dev.sh branches --yes` makes that folder and installs the config (`deploy/nginx-dev.conf`: each folder's unknown paths answer with its own `index.html`). Until then the uploads only warn.
- A site goes away when its pull request is closed or merged, or its branch deleted; once a day, those untouched for 14 days that no open pull request comes from (`.github/workflows/preview-cleanup.yml`, `scripts/preview-cleanup.sh`). Nothing else is ever removed: `scripts/preview.sh` only deletes a folder of `/b/` by its checked name, and the daily pass asks each folder's age again before removing it (`scripts/preview.test.ts` runs both scripts against a pretend server).
- From a computer: `npm run preview -- branch` builds and uploads the branch's own site.

A preview also has a page the real app never gets: **Roadmap** (at the top of Réglages, or `/roadmap`), with where the work stands and what to test. `metro.config.js` hides it from every other build and `scripts/stamp-sw.js` checks that. It reads `https://dev.remeed.fr/_live/roadmap.json`, uploaded on its own (the deploys leave `_live/` alone); without it, the copy in `dev/roadmap-snapshot.json`.

### Its database

dev.remeed.fr has a database of its own, so test accounts and test data never touch the real ones: the parts of Supabase that remeed uses, on the same server (`deploy/dev-db`, in `/srv/remeed-dev`, about 700 MB of memory, each part limited). It answers at dev.remeed.fr itself, so nothing of it is reachable without the password, except the widget's function, which checks its own key. Sign-up is open there.

From a computer with the deploy key and `~/.config/remeed/dev.env`:

- `npm run dev:db -- migrate` runs the migrations it doesn't have yet. **Do this before production**: it is where a migration is tried.
- `npm run dev:db -- functions` puts the functions on it.
- `npm run dev:db -- copy EMAIL` replaces an account on dev with its current state on remeed.fr (same password); needs `SUPABASE_ACCESS_TOKEN`. What was changed in it on dev is lost. CareLink and sensor links, notification addresses, the widget and the circle's other people are left out: connect or turn on again what you want to test.
- `npm run dev:db -- give EMAIL 100` gives an account meeds, on dev only (below zero takes some back). On remeed.fr: `docs/REMEED-DESIGN.md`.
- `npm run dev:db -- demo` makes the test accounts `camille@demo.test` (a made-up year of data, up to now: `scripts/demo-year.ts`) and `sam@demo.test` (in Camille's circle), or puts them back as new. Their password is in `~/.config/remeed/demo-account.txt`, never here.

**Dev accounts.** `account_flags.dev` marks an account for testing. On remeed.fr such an account can't sign in and nobody sees it; on dev it is an ordinary account. In the SQL editor: `select public.set_dev('someone@example.com');`, and `select public.set_dev('someone@example.com', false);` to undo. A database counts as production unless `app_config` has `env` = `{"dev": true}`, which only `dev:db -- migrate` writes.

To set it up: as root, `setup-dev.sh db` with the folder `deploy/dev-db` next to it, then `setup-dev.sh db-keys` sent straight to `~/.config/remeed/dev.env` (mode 600). The three `EXPO_PUBLIC_` values also go to the repository's secrets: `DEV_SUPABASE_URL`, `DEV_SUPABASE_KEY`, `DEV_VAPID_KEY`. Then `https` (nginx), `migrate` and `functions`.

Not there: payments (no `STRIPE_*` keys), backups, Supabase's dashboard.

### Its lock and its server

- **The lock:** one password, checked by nginx before any file is sent. The server only holds a SHA-256 fingerprint of it (`/etc/nginx/remeed-dev.key`), so choose a long one. Each device keeps it a year in a cookie. Wrong passwords are limited to about ten a minute. The icons and the manifest are readable without it, as phones need them to install the app.
- **Set up the server:** DNS `A` record `dev`, then as root, with `deploy/nginx-dev.conf` and `deploy/dev-lock.html` next to it, `deploy/setup-dev.sh prepare`, `key`, then `https`.
- **Change the password:** send the new fingerprint to `setup-dev.sh key`; every device is asked again.
  ```bash
  printf 'remeed-dev:%s' "$PASSWORD" | sha256sum | cut -d' ' -f1 | ssh root@YOUR_VPS_IP 'sh setup-dev.sh key'
  ```

## Supabase (sync and notifications)

The app syncs with the Supabase project `remeed` (eu-central-1). Merging to `main` deploys only the web app: the database and the push function are deployed by hand.

- **Database:** apply each file of `supabase/migrations/` in order (SQL editor, or the Management API's `database/query`). The cron and chat push migrations name the project ref as `<project-ref>`: replace it before running.
- **Push cron:** `20261220000000_push_every_minute.sql` moves the `remeed-push` job to every minute (timer pushes); the push function's other notifications stay once-only through `push_log`.
- **Push function:** run `scripts/build-functions.sh`, which copies the shared `lib/` code into each function's `_shared/`. Then deploy `supabase/functions/push` with JWT verification **off**, because the function checks the caller itself: `supabase functions deploy push --no-verify-jwt`, or the Management API's `functions/deploy`.
- **Secrets:**
  - Function secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and `PUSH_CRON_SECRET`.
  - In Vault, `push_cron_secret` must equal `PUSH_CRON_SECRET`.
  - `lib/push.ts` holds the VAPID public key. Changing the key pair means every device has to turn notifications on again.
- **Sign-ups:** they stay open until the owner's account exists, then get turned off (`disable_signup`) in the auth settings.
- **CareLink function:** deploy `supabase/functions/carelink` the same way, JWT verification off. It uses `PUSH_CRON_SECRET` for its cron job (`remeed-carelink`, every 5 minutes). Its tokens live in `carelink_links`, which only the service role can read, encrypted with `SENSOR_KEY` (changing it means signing in to CareLink again).
- **Sensor function** (Dexcom, FreeStyle Libre): deploy `supabase/functions/sensor` the same way, JWT verification off, after `20261221000000_sensor.sql` (its cron job is `remeed-sensor`, every 5 minutes). Function secret `SENSOR_KEY`: 32 random bytes in base64, the key that encrypts `sensor_links.secret`. Changing it means everyone signs in to their sensor again. If LibreLinkUp answers "outdated", raise the `LLU_VERSION` secret (default 4.16.0) to the current app version.
- **Widget function:** deploy `supabase/functions/widget` the same way, JWT verification off: it checks the `x-widget-token` header against `widget_tokens` (SHA-256 only).
- **Hardening:** apply `20261222000000_hardening.sql` after deploying the carelink function that goes with it.
- **Design function** (the paid plan, see `REMEED-DESIGN.md`): apply `20261224000000_design.sql`, then deploy `supabase/functions/design` and `circle`, JWT verification off. It refuses every payment until the sale is opened.
- **Reminder-action function** ("Fait" and "Plus tard" in a notification): deploy `supabase/functions/reminder-action` the same way, JWT verification off (the service worker has no session; the signed token is the credential), together with the `push` function that signs the tokens. No migration: a used token is recorded in `push_log`. Optional function secret `PUSH_ACTION_SECRET` (32 characters or more, the same for both functions); without it the key is derived from the service role key. Changing it only voids the buttons of notifications already sent.
- **Account function:** deploy `supabase/functions/account` the same way. It deletes the signed-in user; every table cascades from `auth.users`.
- **Tutors function** (minors' accounts, closed to the public): after `20270106000000_tutors.sql`, deploy `supabase/functions/tutors` with JWT verification **off** (a child's new phone has no account yet), and again `account`, `circle` and `push`. Order and checks: `docs/TUTORS.md`.
