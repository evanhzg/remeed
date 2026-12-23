# Security and privacy

Review of 17 December 2026: database rules, server functions, stored secrets, the web page, the deploy, and what happens to data on sign-out, export and deletion.

## How it holds

- **Consent first:** nothing a person notes is stored online before they explicitly agree. The app asks the server before each sync, and triggers refuse new rows of an account without consent whoever writes them, service role included (`supabase/tests/consent.sql`). Every write the app makes is listed in `lib/consent.test.ts`: a new one fails there until someone says how it is gated. See `docs/RGPD.md`.
- **Access:** every table has row-level security and nothing is readable signed out. Members of a circle read only the scopes ticked for them, and only goals marked as shared. `supabase/tests/*.sql` checks the allowed and refused cases (run them after any change to a rule; each ends with the error `ALL_OK`).
- **Check-ins, questionnaires and the support plan** (store `track`, `settings/care`) have no scope at all: no circle member can read them, whatever is ticked (`supabase/tests/care.sql`). The evening reminder's title says nothing of what is followed, and settings show how many measures, not which.
- **Server functions** check the caller themselves: a session, the cron secret, or a widget token of which only the SHA-256 is stored.
- **Sensor accounts:** Dexcom, LibreLinkUp and CareLink keys are encrypted (AES-GCM, `SENSOR_KEY`, bound to their account) in tables only the service role can read.
- **The paid plan** (`plans`, `payments`, `app_config`): no signed-in user can read or write these tables; the app only gets its own state from `design_state()`. A plan is written by the `design` function alone, after checking the payment provider's signature. No card, name or email is stored. Test cards only work for listed testers and never during the sale; a withdrawal only reaches the caller's own last order.
- **The preview** (dev.remeed.fr) is behind a password checked by nginx before any file is sent. Its database is its own, on the same server and behind the same password, with the same rules; sign-up is open there. A build that holds the wrong database is refused (`scripts/stamp-sw.js`). An account is only copied there by hand, without its sensor links, notification addresses or the other people of its circle (`docs/DEPLOY.md`).
- **The page** runs only its own files and talks only to its Supabase project, and to Open Food Facts (with its sister sites for cosmetics, household and pet products) and openFDA (US medicine boxes only) for one thing: naming a scanned barcode, where only the code is sent, without cookies or referrer (Content-Security-Policy written by `scripts/stamp-sw.js`). A French medicine's code is sent to none of them: it is looked up in the official list (BDPM), served by remeed from `public/medicines` and refreshed with `npm run medicines`. The barcode reader for browsers without one is WebAssembly served from our own files (`zxing_reader.wasm`), hence `'wasm-unsafe-eval'`; no JavaScript is ever run from strings. The camera picture never leaves the phone.
- **Photos in chats** are made small and re-drawn as a plain JPEG on the device, so their place, time and camera details never leave it. They are kept in the database (`message_photos`), readable by exactly who reads their message, removed with it, and at most 600 in one person's space (`supabase/tests/chat_photos.sql`). A notification only says “📷 Photo”.
- **One device, one person:** a device that holds data synced with one account never syncs it with another (`lib/localData.ts`). Signing out stops its notifications and offers to erase it.
- **Retention:** nightly clean-up of used invitations, invitation attempts, and cron and notification logs. Deleted records keep no content. Sensor readings are kept until the person stops storing online or deletes the account.

## Found and fixed

| Severity | Problem | Fix |
|---|---|---|
| High | Signing in with a second account on the same device copied the first person's health data into it | Sync refuses until the person chooses |
| High | After signing out, a device kept receiving that account's health notifications | Sign-out removes the subscription |
| Medium | CareLink tokens were stored unencrypted | Encrypted like the other sensors |
| Medium | Medtronic's whole answer was stored (name, pump serial number) | Column dropped, errors no longer quote the answer |
| Medium | No Content-Security-Policy, while the session lives in browser storage | Strict policy |
| Medium | No way to change a password, or to sign out a lost phone | Both in Réglages → Compte |
| Low | Signing out left the data on the device without saying so; "erase" left it signed in | Choice at sign-out; erasing signs out |
| Low | The push function would post to any address a signed-in user registered | Browser push services only |
| Low | Error details returned to the caller | Generic errors |
| Low | The app said only you could read your data, which sharing made untrue | Text corrected, Confidentialité card added |

## Accepted or open

- **Address:** the app has its own domain, so no other site shares its browser storage. nginx forbids framing and forces HTTPS (`deploy/nginx-remeed.conf`). Until everyone has moved, the old address (`tools.evanhz.fr/remeed`) still shares storage with the other tools there.
- **No end-to-end encryption:** whoever runs the Supabase project can technically read the data.
- **Forgotten password:** no reset by e-mail, since no mail server is set up.
- **Leaked-password check** needs a paid Supabase plan.
- **The iPhone and Android app** (being made, [`NATIVE.md`](NATIVE.md)) takes its updates from Expo: whoever holds that Expo account can change what the app does. What is noted stays in the app's private folder, unencrypted beyond the phone's own lock, and out of Google's backup.
- **Children's accounts** (Meed Tutors) are written and closed by a gate in the database, `public.tutors_open()`. Known limits and what must be settled first: `docs/TUTORS.md`.
- **npm audit:** 6 moderate reports, in build tools and in an SVG feature the app does not use.
- **Opening remeed to the public** most likely needs certified health-data hosting (HDS) in France, which Supabase does not claim, and a data-protection review. Consent does not replace it. See `docs/RGPD.md` and `docs/REMEED-DESIGN.md`.
