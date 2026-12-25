# remeed — build plan

> **Where it stands (21 December 2026).** Live as a PWA at https://remeed.fr (Android: the TWA `fr.remeed.app`, APK on the `android` pre-release): stock, diabetes log, CareLink (780G), Dexcom and FreeStyle Libre, reminders that insist, the calendar, lists and the pharmacy, goals, workouts, sharing and chat, web push, the Scriptable widget, the welcome tour. Section 5g is the roadmap being worked through now.
>
> **Next, in order:** the circle (alert delay and "it's done" built; then who saw what, a shared household stock, the first minute after an invitation), then remeed Wrapped.
> The sections below are the original plan; the stack changed on the way (one Expo app, records synced through a single Supabase table).

> *re* + *remed(y)* + *meed* (the old word for a reward you earned). It's a daily app built around widgets and alerts for stock, care, plans and family.

## 1. Product in one screen

**4 tabs + 1 button.** Short labels, icons first, every action reachable in at most 2 taps.

| Tab | What it shows |
|---|---|
| **Today** | What's due, what's running low, upcoming appointments, a "you're missing X" card |
| **Stock** | Inventories (personal and shared). Each item is a card with a big **−1 / +1** and a days-left ring |
| **Plan** | Calendar (day/week/month) mixing remeed events, Google and Proton. Tasks and lists live here too |
| **Talk** | Private and group threads. Any thread can be pinned to an item, an appointment or a list |
| **＋** | Quick add: item, task, appointment, list entry, note-to-self |

Desktop uses the same app with a sidebar and 2–3 panes (list | detail | thread). Mobile uses a bottom bar and sheets.

## 2. Key decisions (recommended)

| Topic | Choice | Why |
|---|---|---|
| App framework | **Expo (React Native) + react-native-web**, TypeScript, Expo Router | One codebase for iOS, Android and web/desktop. Native widgets are possible through config plugins |
| Desktop | Installable **PWA** at `remeed.fr`. Tauri wrapper later if needed | Free, no store |
| Backend | **Supabase** (Postgres, Auth, Realtime, Storage, Edge Functions, pg_cron) | Free tier. Row-level security handles sharing. Realtime handles chat and shared lists. Can be self-hosted later |
| Offline | expo-sqlite cache + outbox sync (v1). PowerSync if needed (v2) | Must work in a pharmacy with no signal |
| Notifications | Expo Push (free), local scheduled notifications, Web Push for the PWA | |
| Styling | Tamagui or NativeWind with design tokens taken from monid.ai | |
| i18n | FR + EN from day 1 | |
| Suggestions | Rule templates per condition (deterministic, editable). No LLM in v1 | Predictable and private. Not medical advice |

### Widgets, staying free
- **Android:** native home-screen widget through `react-native-android-widget` (an Expo plugin). It shows low-stock items, the next appointment and **−1 buttons**. Distributed free as an APK on GitHub Releases and later on F-Droid or Play.
- **iOS:** WidgetKit + App Intents (interactive buttons, iOS 17+), through `expo-apple-targets`. **Limit:** installing a native iOS app for free means re-signing it every 7 days with a free Apple ID (via SideStore or AltStore). TestFlight and the App Store need the $99/yr developer account.
  - **Free fallback (no developer account):** install the PWA on the home screen (web push works on iOS 16.4+) and use a **Scriptable** widget (a free third-party app) that reads a per-user signed JSON endpoint and opens deep links for −1 / restock. A ready-made script ships with remeed.
- Lock-screen and quick-tile actions (Android Quick Settings tile, iOS Shortcuts actions) come in v2.

### Calendars
- **Google Calendar:** full 2-way sync through OAuth plus incremental sync tokens and push channels.
- **Proton Calendar:** Proton has **no public API or CalDAV**. What's possible:
  1. Proton → remeed: paste Proton's *share link* (ICS), read-only, polled.
  2. remeed → Proton: remeed serves a private **ICS feed URL** that Proton subscribes to.
  
  This is a 2-way bridge but not a live edit. Revisit if Proton ships an API.

## 3. Data model (Postgres)

```
profiles        id, user_id?, name, avatar, birthdate      -- a person: me, a child, a parent (managed profiles allowed)
groups          id, name, kind(family|custom)              -- "Family", "Grandma's care"
memberships     group_id, user_id, role(owner|editor|viewer), alert_opt_in
conditions      id, profile_id, type(diabetes_t1|…|custom), since, notes
inventories     id, owner_profile_id, group_id?, name, icon
items           id, inventory_id, name, unit, qty, min_qty,
                usage_per_day, change_every_days?,          -- e.g. CGM 14 d, pump site 3 d
                last_changed_at?, expires_at?, lead_days,   -- alert N days before run-out/change
                prescription_id?, barcode?
stock_moves     id, item_id, delta, reason(use|restock|change|correct), by_user, at
prescriptions   id, profile_id, specialist_id, renews_at, items[]
specialists     id, profile_id?, group_id?, name, specialty, phone, address, url
appointments    id, profile_id, specialist_id, starts_at, ends_at, status, notes, thread_id?
care_rules      id, condition_type, specialty|item_kind, every_days, label   -- suggestion templates
lists           id, owner, group_id?, kind(todo|grocery|custom), name
list_entries    id, list_id, text, qty?, done, assignee?, due?, rrule?, item_link?
tasks           (= list_entries with due/rrule; one table)
alerts          id, target(item|appt|task|rx), rule, fire_at, channels, audience(me|group|users[]), state
threads         id, title, group_id?, members[], linked_type?, linked_id?, self_note bool
messages        id, thread_id, author, body, attachments[], at
cal_accounts    id, user_id, provider(google|ics_in), tokens/enc, sync_token, url
events          id, source(remeed|google|ics), ext_id, profile_id?, starts_at, ends_at, rrule, linked_type/id
widget_tokens   id, user_id, scope, hash           -- signed read/act tokens for widgets/Scriptable
```

RLS rule: a row is visible if you own it, or if you are a member of its `group_id`, or if you are listed in `members[]`. All sharing goes through groups and threads.

**Run-out math:** `days_left = estimated_qty / usage_per_day`, where the estimate is the last count less the daily use since then (plus restocks, never under 0; recorded uses are part of the daily use, not on top), and `next_change = last_changed_at + change_every_days`. Spares of a change cycle run out after the one in place: `next_change + qty × change_every_days` (`lib/predict.ts`). An alert is set for `min(run_out, next_change, expires_at) − lead_days`. When a prescription is linked, a "renew prescription" task is added before the stock runs out.

**Suggestions engine:** for each condition, compare `care_rules` against the last appointment of that specialty and suggest anything overdue or missing. Example for type 1 diabetes: endocrinologist every 3 months, HbA1c every 3 months, ophthalmologist yearly, dentist yearly, podiatrist yearly. Every rule is editable and labelled "reminder, not medical advice". Generic templates (dentist, GP check-up) apply to anyone.

## 4. Build steps, with model and effort

Effort = the `/effort` level to run that step at. Size: S < ½ day, M ≈ 1–2 days, L ≈ 3–5 days (agent + review).

| # | Step | Model | Effort | Size |
|---|---|---|---|---|
| 0 | Capture the monid.ai design: tokens (colors, type, radii, shadows, buttons) → `tokens.ts` + a style board | Opus 5.5 | medium | S |
| 1 | Clickable prototype of the 4 tabs + quick add + widget mockups (mobile and desktop), validated before code | Opus 5.5 | high | M |
| 2 | Monorepo scaffold: Expo app, `packages/ui` (tokens/components), `supabase/`, CI (lint, typecheck, test), EAS config | Sonnet 5.5 | medium | S |
| 3 | DB schema, migrations, **RLS policies + policy tests** | Opus 5.5 | high | M |
| 4 | Auth (email magic link + Google), profiles, groups, invites by link/QR | Sonnet 5.5 | high | M |
| 5 | UI kit: card, ring, stepper, sheet, list row, empty states, dark/light | Sonnet 5.5 | medium | M |
| 6 | Inventory: items, −1/+1, change cycles, barcode scan, history | Sonnet 5.5 | high | L |
| 7 | Run-out / change prediction + prescription linkage (pure functions, unit-tested) | Opus 5.5 | medium | S |
| 8 | Lists: TODO, groceries, shared, realtime, recurrence (RRULE), "add low stock to groceries" | Sonnet 5.5 | medium | M |
| 9 | Medical: conditions, specialists, appointments, prescriptions | Sonnet 5.5 | medium | M |
| 10 | Suggestions engine + care-rule templates (FR/EN) | Opus 5.5 | high | M |
| 11 | Alert engine: pg_cron → Edge Function → push/local/web-push, family fan-out, quiet hours, snooze, escalation if unacknowledged | Opus 5.5 | high | L |
| 12 | Today screen (combines everything) | Sonnet 5.5 | medium | S |
| 13 | Calendar view (day/week/month/agenda), drag to reschedule on desktop | Sonnet 5.5 | high | L |
| 14 | Google Calendar 2-way sync (OAuth, sync tokens, watch channels, conflict rules) | Opus 5.5 | high | L |
| 15 | Proton bridge: ICS import poller + private ICS export feed | Sonnet 5.5 | medium | S |
| 16 | Chats: threads, group/private/self-notes, link to item/appt/list, attachments, unread badges | Sonnet 5.5 | high | L |
| 17 | Offline cache + outbox sync + conflict handling | Opus 5.5 | high | M |
| 18 | Android widget (list + −1 buttons + next appointment) | Opus 5.5 | high | M |
| 19 | iOS WidgetKit + interactive App Intents (App Group shared storage) | Opus 5.5 | xhigh | L |
| 20 | Free iOS fallback: widget JSON endpoint + Scriptable script + deep links | Sonnet 5.5 | low | S |
| 21 | PWA build + deploy on remeed.fr (service worker, web push, install prompt) | Sonnet 5.5 | medium | S |
| 22 | i18n strings, fixtures, seed data, store texts | Haiku 5.5 | low | S |
| 23 | E2E tests: Playwright (web) + Maestro (mobile) for the core flows | Sonnet 5.5 | medium | M |
| 24 | Security and privacy review: RLS, tokens, encryption of calendar tokens, GDPR art. 9 health data (export/delete account, consent) | Opus 5.5 | xhigh (`/security-review` + `/code-review high`) | M |
| 25 | Release: APK on GitHub Releases (later F-Droid/Play), SideStore guide, optional TestFlight | Sonnet 5.5 | low | S |

**Rule of thumb:** use Opus for anything touching security, sync, time and date math, native widgets or health content. Use Sonnet for screens and CRUD. Use Haiku for text and data chores.

## 5. Milestones

1. **M1, "Stock" (steps 0–7, 12, 21):** usable daily on the web and phone. Stock, −1, run-out alerts.
2. **M2, "Family" (8, 9, 11, 16):** shared lists and inventories, family alerts, chats.
3. **M3, "Plan" (10, 13–15):** calendar, Google/Proton, suggestions.
4. **M4, "Widgets" (17–20, 25):** offline, Android and iOS widgets, release.
5. **M5, "Harden" (22–24):** tests, security, GDPR.

## 5b. Goals and steps (next)

A sober **Objectifs** view in Plan, next to Rappels and Listes: goals broken into steps you can tick, slide or count. It keeps the app's look: one card per goal, a thin progress bar, color only as a small accent.

- **Goal:** title, optional note, one of 6 muted accent colors, priority (none, low, normal, high), optional target date, archived once done. The list is sorted by priority, then by date.
- **Step kinds:**
  - **checkbox:** done or not;
  - **stepped slider:** 2 to 10 named stops, such as "not started, drafted, sent, answered";
  - **counter toward a target:** for example 3/8 walks;
  - **number toward a target, with a unit:** for example 4.5/10 km;
  - **timer:** a length; Start, Pause, Reprendre, Terminer (quick end), Reset. It keeps running while the app is closed (its end is stored), rings with a generated chime, and sends a push "⏱ … terminé" (push cron: every minute). It counts 0 until done, then 1.
  
  Each step can have a note, a due date, a priority and a reminder.
- **Postpone, in one tap:** tomorrow, this weekend, next week, or a date you pick. "Someday" removes the date. The step keeps how many times it was pushed back, shown quietly after 3.
- **Progress:** each step counts as a share between 0 and 1, and a goal shows the average of its steps. Steps can be reordered.
- **Chapters:** a step may sit in a chapter. The goal keeps each chapter's due day and position (`chapters`, keyed by name); chapters roll up (remembered per device, not synced), show in the time grouping and, once due, as one line in Today.
- **Sharing:** the Partager button creates a goals-scope invitation and opens the phone's share sheet. Each person picks a colour ("Ma couleur", on their profile); on shared goals every tick, stop and increment is credited to its author (`doneBy`, `stopBy`, `contrib`) and drawn in their colour; the owner keeps their colour on a tie, the others get a nearby tone.
- **Reminders:** a step with a due date and its reminder on sends a push at 9:00 on that day (the existing push job).
- **Sync and data:**
  - the records stores `goal` and `step`, private in v1, with sharing to the circle and a chat thread later;
  - the sync guard is extended so older app versions can't delete them.

## 5c. Order, repeats and workouts (shipped)

- **Numbers are stepped:** − and + everywhere an amount is typed (hold to go faster, tap the value to type it).
- **Order:** chapters and steps are numbered (1, 1.1, 1.2…) and "Réorganiser" moves them by handle or arrows; a chapter moves with its content.
- **Repeats:** a step can be added to every chapter at once, or copied to chosen ones; chapters, list entries, blocks and routines can be duplicated.
- **Workouts:** a list of kind Sport (`workout`) is a routine: blocks (with rounds) of exercises (sets × repetitions, time or distance, weight, rest). It has a catalogue and models, planned week days shown on Today (no notification), a player with rest timer and sound, and a history with records. Routines reuse the `list` and `listItem` records, so they sync and are shared (read only) like lists. The workout under way stays on the device.

## 5d. Settings and theme (shipped)

- **Réglages** is a menu that fits the screen (`lib/settingsMenu.ts`); each row says what it is set to and opens its page, `/settings/<section>`. On wide screens the menu stays beside the page.
- **Theme:** follows the phone by default; light or dark is chosen in the welcome screens or in Apparence.
- **Save** stays at the bottom of every edit sheet (`SaveBar inline` inside `Sheet`).

## 5e. Security and privacy review (done 17 December 2026)

See `docs/SECURITY.md`.

## 5f. Every condition, not only diabetes

1. **Conditions (shipped):** `lib/care.ts` lists the conditions and what each one suggests measuring; `useHasDiabetes()` decides whether the diabetes side shows. Check-ins and questionnaires are the private store `track`; the choices and the support plan are the optional record `settings/care`. To add a condition: one line in `CONDITIONS`, its name in `careText.ts`, and if useful a follow-up in `PRESETS` (`only`).
2. **Widget and Today (shipped):** Réglages → Widget picks what the widget shows, the order of its lists, its colours and a discreet mode (`lib/widgetPrefs.ts`, record `settings/widget`). The server reads the choice, so the script is copied once more and then never for a change; hidden data is not sent to the phone. A widget's own "Parameter" gives it one subject. Réglages → Page Aujourd'hui hides blocks (`lib/todayLayout.ts`, record `settings/today`); the recheck after a low and the support card always show.
3. **"remeed design" (built, not on sale):** €4.99 for one year, without automatic renewal: looks, a Today page laid out freely, a circle of several people. One switch opens the sale; what must be settled first (who sells, health-data hosting, terms, Stripe) is in `docs/REMEED-DESIGN.md`.

## 5g. Roadmap from 18 December 2026

What makes people come back, feel more in control and trust what they read. Each step ships behind a preview on dev.remeed.fr first. Never a dose: remeed describes, it doesn't prescribe.

1. **Daily and weekly loop (shipped, 18 Dec):** evening wrap-up and weekly review, a kind rhythm instead of streaks, pushes for both; what remeed learns (usual meals, times); meeds; quick logging from the chat field and phone shortcuts; "Fait" and "Plus tard" on notifications.
2. **Clean, detailed care information:**
   - shipped: prescriptions (pick-ups left, next date, one pharmacy trip for several; 19 Dec), the glucose report for the doctor (time in ranges, 24-hour curve, PDF; 19 Dec), preparing a visit (questions, what changed, notes afterwards; 19 Dec), the emergency card (large print, QR code, lock screen picture), a reminder to book the doctor before the last pick-up, and the scanner (French medicines from the official list served by remeed, pack sizes, insulin kind, expiry dates, Open Food Facts and openFDA; 21 Dec);
   - shipped 22 Dec (#83 to #88): a photo of the prescription, kept on the device only; patterns, descriptive only, with their confidence and number of days (sleep and glucose, mood and time in range, headaches and sleep or meals, energy, pain); every number explained (tap: meaning, usual goal and source: international consensus, GMI, PHQ-9, GAD-7); where data comes from and when it last synced; sick-day mode (checks every 2 to 4 hours, a checklist, the person's own plan) and trips (packing from the stock, days and a margin, reminders in both clocks, push reminders that follow the phone's time zone); costs and refunds (paid, Assurance Maladie and mutuelle expected and received, what was left to pay, late refunds, spreadsheet export).
3. **Native apps (later):** EAS builds for Apple Health, Health Connect, widgets and Live Activities; Spanish, German, Italian; FHIR and CSV export and import.
4. **The circle:** caregiver mode (built: told when a dose isn't marked within 30 min, 1 h, 1 h 30 or 2 h, then told once it is done; the ring says who is told and when), who saw what, a shared household stock (built: the host's own stock, opened from the Stock tab of whoever they share it with; changes add up, the history says who, and an item can be kept private), a better first minute after an invitation.
5. **remeed design (premium looks):**
   - built: remeed Wrapped and monthly cards, free for everyone and drawn in the chosen look. A card on Aujourd'hui from the 1st to the 7th (the month before) and from 26 December to 15 January (the year), with at least 5 days noted; `/wrapped` afterwards, from the week page and Réglages → Mes données. Full-screen pages (days noted, reminders, steadiest habit, goals, lists, meals, workouts, gentlest week, meeds), measures on a separate page added by a tap, a picture of one page with counts only. Worked out on the device from what it still holds, nothing sent. Not counted: messages with the circle (they are only on the server);
   - built: seasonal looks (four, or following the calendar), a tint of Today that follows the range (off by default, neutral after 15 minutes), a custom accent colour;
   - to do: goal covers and celebrations, designed reports, widget skins, a free Today canvas.
6. **Circles, reworked** (asked for on 23 December 2026). An easy, friendly surface over a complex app. Built in this order, each part previewed on dev.remeed.fr:
   - **6a. Clear design, nobody lost.** One home for the circle: the people as cards (who they are to me, what we share each way, last seen, what needs an answer), then one page per person. Inviting takes three short steps (who, what they see, send), each with a preview of what the other person will see; one can stop, go back and resume. Plain presets ("Aide au quotidien", "Santé", "Urgence seulement") before the detailed choices. Nobody already in a circle is dropped, loses access or has to be invited again: existing shares, roles, scopes, notifications and discussions are kept and migrated with tests.
     - built: `/circle` with one card per person, a page per person (`/circle/person`), inviting in three steps with a preview, a draft kept on the device, pending invitations, and the three presets plus "Choisir moi-même". Existing shares are read as they are: nothing is migrated or changed.
   - **6a bis. Instant connection** (built: `/connect`, see `docs/SHARING.md`), beside the invitation links, which keep working. For two people who are together or on the phone:
     1. The person to add taps **"Me rendre disponible"**: they can be found for 5:00, with the time left on screen and a stop button. It ends by itself, and at the first request.
     2. The person who shares their data (the sender) either looks **nearby** or types an **@tag**. Only people available right now are found.
     3. A request arrives on the receiver's phone: who is asking and what they want to share. Accepting shows a **short code**, which the sender types on their own phone. Only then does the connection exist; relation and presets (6b) come next.
     4. Refused, ignored or expired: the sender is told plainly, without a reason, and nothing was shared.
     - *Rules, held by the database:* one request at a time; the code works once, for 2 minutes, for this sender only, with 5 tries; limits on requests and searches; blocking someone. An unknown @tag and an unavailable one give the same answer, so nobody can find out who has an account. @tags are chosen, unique, and can be changed.
     - *Nearby:* a web app can't look for phones by Bluetooth on an iPhone. So: a rough position asked for at that moment, used only among people available, never kept past the 5 minutes and never shown to anyone; a **QR code** on the receiver's screen as the quickest way side by side, with no position at all. To be tried first; the privacy text and `CONSENT_VERSION` are reviewed with it.
     - Works with one hand and a screen reader; if the connection drops, both sides see where it stopped and can start again.
   - **6b. Relations.** Say who someone is to me while adding them or at any time after: partner, parent, child, brother or sister, grandparent, friend, carer, nurse, tutor, or one's own word. Each side sets and sees it from their own side, and the other confirms when it gives rights (tutor). A relation suggests a preset; it never opens anything by itself, a tutor's confirmed one excepted.
     - built: relations (all of the list but tutor, which is step 6's own part) or one's own word, set while inviting or later, private to who wrote it (`circle_relations`); a relation only suggests a preset.
   - **6c. Meed Tutors and Meedlings** (a Meedling is a minor's account). A Meedling can have several tutors, and a tutor several Meedlings. The Meedling can't remove a tutor or narrow what a tutor needs for their safety; a tutor can leave only if another remains, or by handing over. A **setup of their own**, apart from the ordinary circle and in a few plain steps, with pictures and one idea per screen:
     - *A new Meedling:* the tutor starts from their own app ("Ajouter un enfant": first name, birth date, what to follow), then the child's phone scans a QR code and is ready. No e-mail address needed for the child.
     - *A child who already has remeed:* both phones side by side, a code on each. The child's screen says in simple words what a tutor will see and be able to do. What they had noted stays; nothing older is shown to the tutor before the child has seen what it is.
     - *Another tutor:* invited by a tutor already in place, confirmed by them with a code; the Meedling and every tutor are told.
     - *Several Meedlings:* the tutor's app has one card per child, with what needs attention first, and never mixes two children's data.
     - Meedlings are never found by the instant connection's search, nearby or by @tag; only a tutor adds someone to their circle.
     - Under 15, consent to online storage is given with the tutor (GDPR art. 8, French law), and is recorded as such. A proof step for tutors is still to be defined (below).
     - built, closed to the public (`docs/TUTORS.md`): the four setups, the child's page (who, what, since when, where to get help), the rules held by the database, 15 and 18. It opens only with `app_config` 'tutors', after the legal review.
   - **6d. What a minor sees and shares.** Safer defaults: a simpler app, no invitations, shares or discussions with a new person without a tutor's yes, no paid plan or purchase, calmer wording around numbers, questionnaires with a way to a trusted adult. The minor always sees, in plain words, what tutors can see and do: nothing is watched in secret. A private corner grows with age, to be settled with professionals; a danger sign says where to get help (15, 112, 3114, 119).
   - **6e. Managing from the tutor's app.** From their own remeed, a tutor opens the minor's space: reminders, stock, settings, sharing, quiet hours, devices; every change is signed and visible to both. **Tutor-only notifications** where it matters (a dose missed, a low glucose, stock running out, a new person asking to join, storage or sharing changed), chosen per subject and per tutor. **Notifications on demand:** a tutor sends one now ("Pense à ton contrôle", or their own words), sees whether it arrived and was answered, with a limit against flooding.
   - **6f. Safety, communication, reliability.** A history of who changed what and when; undo; roles checked by the database, never only by the app; two tutors changing the same thing never lose one another's change; a message that failed to leave says so and is sent again; an "are you OK?" check-in; when a phone stays silent, tutors are told that alerts may not arrive.
     - built: messages and photos wait on the device and leave by themselves, once; "Tout va bien ?" (`/allwell`); a phone gone silent is told to its person, then to those who count on their reminders. To do: the history, undo, and what concerns tutors.
   - **To settle before 6c:** how a tutor's link to a minor is proven; the age from which a teenager may narrow it; what happens at 15 and at 18 (the tutor's rights end, the account and its data become theirs alone); separated parents and disagreements; a way out, with outside help, when the tutor is the danger; a written impact assessment (DPIA) and a legal review. Until then nothing for minors opens to the public. HDS applies as for the rest.
0. **Important: consent and data protection (GDPR).** Built: health data stays on the device until the person explicitly agrees to online storage; proof of each answer; the database refuses the rest; "Ne plus stocker en ligne" copies everything back, then erases it online; a file with everything held online. To do: `20261230010000_consent_required.sql`, applied by hand once people have had time to answer, and the list at the end of `docs/RGPD.md`. Consent does **not** replace certified health-data hosting (HDS).
0. **Before charging strangers:** health-data hosting (HDS), staying clear of the medical-device line, our own SMTP, private measurement, error reporting, the Play Store listing. See `docs/REMEED-DESIGN.md`.

## 6. Risks and limits to know now
- **iOS for free:** native widgets mean re-signing every 7 days. The Scriptable + PWA route is the zero-cost path.
- **Proton:** no true 2-way sync until Proton offers an API.
- **Health data in France:** fine for personal and family use. Opening it to the public commercially means health-data hosting rules (HDS certification) and a DPO/consent review.
- **Push on web/iOS** only works once the PWA is installed to the home screen.
