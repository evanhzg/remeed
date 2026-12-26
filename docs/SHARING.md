# Sharing circle and chat

The owner of a remeed account can let a few people close to them (family, partner, carer) see parts of their space, get some of its notifications, and, if allowed, add things to it. Anyone in the circle can talk about an element (a reminder or appointment, a stock item, a list).

The data is health data (GDPR art. 9). Every rule below is enforced by the database (row-level security), not by the app, and is tested in `supabase/tests/circle.sql`.

## Model

| Table | What it holds | Who can do what |
|---|---|---|
| `profiles` | `user_id`, `name` | Everyone reads and edits their own. People in the same circle (owner and members, or two members of one owner) read each other's name. |
| `shares` | `owner_id`, `member_id`, `role` (`viewer` or `editor`), `scopes`, `notify` | The owner reads it, changes `role` and `scopes`, and deletes it (revoke). The member reads it, changes only `notify`, and deletes it (leave). No one else sees it. Nobody creates one directly: accepting an invite does. |
| `share_views` | `owner_id`, `member_id`, `scope`, `seen_at`: the last time a member opened each shared part | The owner and that member read it. Nobody writes it directly: the member's app calls `mark_seen(owner, scopes)`. Rows go with the share, or with the scope. |
| `invites` | SHA-256 of the code, `owner_id`, `role`, `scopes`, `expires_at` (7 days), `used_by`, `used_at`, and the inviter's `relation`, `label`, `nickname` | The owner creates, lists and deletes their own, and may change only the last three while it waits. The code itself is never stored. |
| `circle_relations` | `user_id`, `other_id`, `relation`, `label` (one's own word, 30 characters), `nickname`: what someone is to me | Its author only reads and writes it, about someone who shares at least one link with them. Gone when the last link between the two goes. Tested in `supabase/tests/circle_relations.sql`. |
| `checkins` | "Tout va bien ?": `person_id` (whose wellbeing), `other_id`, `kind` (`ask`, `tell`), `state` (`ok`, `help` or none yet), `note` (≤ 200), when asked, arrived, answered | Only the two of them read it, for 7 days, then it is deleted. Nobody writes it directly: `checkin_ask`, `checkin_answer`, `checkin_tell`, `checkin_arrived`. Goes with the last share between the two. |
| `checkin_mutes`, `checkin_helpers` | whose questions don't notify me; who else hears that I need help (among my members) | Each person reads, adds and removes their own. |
| `push_silence` | `user_id`, `since`: no device of theirs can be notified | Nobody reads it: `circle_silent()` answers with account ids only. |
| `invite_attempts` | salted hash of the caller's IP, time | Only the `circle` function. Used to refuse a caller after 5 bad codes in an hour. |
| `messages` | `owner_id`, `thread` (`reminder:<id>`, `item:<id>`, `list:<id>`), `author_id`, `body` (≤ 2000), `remind_at` | Read and written by the owner and by members whose scopes cover the thread. Only the author can set or clear `remind_at` and delete the message. The text can't be edited. |
| `thread_follows` | `user_id`, `owner_id`, `thread` | Each person manages their own, only for threads they can see. |

`notify` is always within `scopes`: when the owner narrows the scopes, the member's choices shrink with them, and the owner can't choose the member's notifications.

## What a member sees and does, per scope

| Scope | Sees (owner's records) | An editor can also | Notifications they can choose |
|---|---|---|---|
| `diabetes` | log entries, CGM readings, foods and meals, diabetes settings, CareLink status | nothing: the diabetes log is never written by a member | basal not logged, glucose check, low glucose |
| `reminders` | reminders and appointments, and their discussions | add and edit reminders | appointments, dated and routine reminders, change of a sensor or pump site |
| `stock` | stock items (except those kept private), their history and discussions | −1 / +1, restock by box, correct a count, change the threshold, add items (also by scanning), send one to the owner's list if `lists` is shared; never delete | running low, prescription ending, open insulin to discard |
| `lists` | lists and their entries, and their discussions; who added and who took each entry | tick and add entries | (none yet) |

**Telling a relative:** the owner picks people on one reminder that insists. After 30 min, 1 h, 1 h 30 (the default) or 2 h without an answer they get one notification with the owner's name, the reminder's title and its time. The push function sends it only to someone still in the circle with that category shared (diabetes for a dose or a glucose check, reminders otherwise), whatever their other notification choices. Once the reminder is marked done (up to 12 hours after its time), those who were told, and only they, get one more: "it's done". The check-in can't be used for this. "Not this time" tells nobody, but shows on the reminder to those it is shared with.

**Who saw what:** on each person's card and page in **Mon cercle**, the owner sees when they last opened the shared space, and each part on tap; otherwise "Pas encore ouvert". Both sides know: the member's page of the space says "… voit quand vous ouvrez son espace." Only the last time, per member and per scope, is kept: no history, no count, nothing per element. `mark_seen` takes the member from the session and the time from the server, counts only scopes shared with the caller, and writes at most once every 5 minutes per scope. The app calls it when the sections are loaded and on screen, once per visit, not on reloads out of sight. The stock opened from the Stock tab counts as well, and says so too. Without the migration, neither side shows anything.

Never shared: other settings (quiet hours, bolus calculator, dismissed suggestions, stock packs: the `settings` record `packs`). Members see an item's box size with the item, never the packs. A member never deletes a row; a deletion would be a tombstone.

**Who did what on a list.** An entry keeps `addedBy` (who added it) and `doneBy` (who ticked it, cleared when it is put back), both account ids written by the app, like a goal step's `doneBy`: members are trusted, and no migration is needed. On a list someone else sees, each entry says "ajouté par Manon" while it is to get and "pris par Lucas · 18:02" once taken, in that person's colour (the same as on shared goals); one's own actions show no name. The owner sees "Partagée avec Manon" under the list's title. On a list nobody else sees, and signed out, nothing changes (`lib/listPeople.ts`).

**Chores.** On task and custom lists, the owner can give an entry to someone (`assignee`: an account id among the people who see the list; or `assigneeName`: a first name, typed or from the people looked after, for someone without the app), make the list start over every day or every week on a chosen day (`repeat`), and have the chores take turns (`rota`). All of it is worked out from the date on each phone when the list is read (`lib/chores.ts`): a task ticked before the current period shows as to do again, and with turns each chore moves to the next person at each new period; nothing is written at midnight, so two phones can't disagree, and boundaries are each viewer's own local midnight. These are new optional fields in the list and entry JSON that members may already write: no migration. A member sees who does what but can't change it, the repeat or the turns. An older app keeps the fields when it edits an entry; it doesn't know the repeat, so a chore ticked there stays ticked until a current app reads it.

A member's write is stamped with the server's clock, so it always lands and can't push the owner's later edits out with a future date. The owner's phone picks it up at its next sync.

The member's phone shows the owner's space online only (`app/circle/[owner].tsx`, direct queries and Realtime). The owner's records never enter the member's own stores: `lib/sync.ts` pulls only rows whose `user_id` is the signed-in account (a test in `lib/circle.test.ts` keeps it that way).

**Lists shared with me.** One exception to "online only": with `lists` shared, the owner's lists also show in the member's own Plan → Lists, under "Partagées avec moi", and open on the same list screen as the member's own (`app/lists/[id].tsx?owner=…`, `components/ListSource.tsx`). The phone keeps the last copy it read so the list opens in a shop with no network: `lib/sharedLists.ts`, a separate store (`remeed-shared-lists`) that is never synced, never in the backup file, erased at sign-out and when another account signs in, and dropped for an owner at the first online load after they stop sharing. It is still not the member's own data: the sentence above stays true, and `lib/sharedLists.test.ts` checks that loading it leaves the member's lists untouched. An editor ticks, puts back, marks at home, notes what was taken instead, edits an entry's text and amount, adds entries and puts all back; never renames or deletes the list, changes its categories, or deletes an entry. A viewer gets the same screen read only. Offline, an editor still ticks, adds and edits: each change is kept in the same store (`lib/sharedQueue.ts`, the chat outbox's pattern: the whole entry written by its id, so sent twice it lands once; one waiting per entry; growing waits; another account never sends it) and goes when the network answers. A change the database refuses (the owner stopped sharing, or made me a viewer) shows as "Not sent: you no longer have access to this list" with Delete, on the list or under "Shared with me" once the list is gone. Signing out warns first when changes still wait, then erases them with the copy. Workouts stay on the owner's page. Quick add opens the member's own groceries list, or the shared one when none of theirs is in use and exactly one is shared to edit.

## A shared household stock

There is no separate household: the shared stock **is** the stock of the person who shares it (the host), and nothing is copied. Whoever has `stock` in someone's circle gets a choice at the top of their own Stock tab, "Le mien / Chez Ana", remembered on the device (`components/SharedStock.tsx`, `lib/householdApi.ts`). The host's side is read online: with no network it says so and shows no quantity. Leaving or being removed closes it at once, and each person keeps their own stock.

**Two people at once.** A member never writes a quantity. They ask for a change (`stock_change`: "+1", "−2", "+50, one box"), and the database locks the item, applies it (never under 0), and writes the item and its move together. `stock_edit` does the same for the threshold and the expiry date.

The host's phone works offline, so it sends its items with the version each one was made from (`stock_push`). If the item changed since, nothing is written: the phone reads it again and merges (`mergeItem` in `lib/syncCore.ts`), then sends the result.

- The quantity is counted: from 10, −3 at home while Ana adds a box of 20 gives 27, in whatever order they arrive.
- Any other field: the host's change if they made one, else the member's.
- The host's deletion wins.
- An absolute count ("Corriger le stock") is a difference too, from the quantity shown when it was typed.
- "Fait" in a notification goes through `stock_change` as well.
- Limits: an older app still open on the host's side replaces the whole item, as before. And if a push arrives but its answer is lost, and someone else changes the same item before the next sync, the host's change can count twice.

**Who did what.** A member's move carries `by` (their account) and the server's time, both set by `records_before_write`; nobody can send their own, and a member can't change or remove a move. The history reads "Ana, +1 boîte, hier".

**Garder pour moi.** `private: true` on an item hides it from every member: the item, its moves, its discussion (messages, photos, follows), and its notifications. This holds once it is deleted. Everything is visible by default, as before. What stays visible under its own scope: the reminders linked to the item, and its name if the host puts it on a shared list. The item's page says so.

## Mon cercle

- `/circle`: one card per person, even when sharing goes both ways: their name and colour, who they are to me, what they see of mine, what I see of theirs, when they last opened it, and what waits (new for 14 days, unread messages). "Unread" is kept per device. Then "Ajouter quelqu'un" and the pending invitations. Réglages → Partage is a short way there.
- `/circle/person?id=…`: what they see of mine, changed with a plain preview and saved on a tap; what I see of theirs; my notifications about them; who they are to me; removing or leaving, with the consequence said first. `/circle/<owner id>` stays the shared space itself, so old links and notifications keep working.
- **Presets** (`lib/circlePresets.ts`) only fill the usual role and scopes; they are not access rules and are not stored. Aide au quotidien: editor, reminders, stock, lists. Santé: viewer, diabetes, reminders. Urgence seulement: viewer, reminders. Anything else shows as "Personnalisé" and is left alone unless changed.
- **Relations** open nothing. Each side writes its own word and sees only its own.
- What was last loaded is kept on the device for when there is no connection, and said as such.

## "Tout va bien ?"

- Anyone linked by a share, either way, asks the other in one tap: from their page, their space or `/allwell`. One open question per pair (asked again after an hour without an answer), 6 an hour at most. A question says nothing about anyone's health, so it needs no consent.
- Two answers, from the notification or the app: "Oui, tout va bien", "J'ai besoin d'aide", with an optional sentence. An answer rests on the consent of the person who gives it: without it, the app offers to agree or to call. "OK" can still become "help"; help is never taken back, one says "Ça va mieux" instead.
- The asker sees "Envoyée", "Arrivée sur son téléphone" only when that phone or the open app said so, the answer and its time, and after 15 minutes "Pas encore de réponse" with a way to call. Phone numbers are typed on the device and stay there, or come from the emergency card and the support plan (same name only).
- A call for help goes to the asker and to the people chosen beforehand, at any hour, even muted, and stays on screen. If no device took it, it is tried again every minute for an hour; once one did, never again. The page puts the calls first, says who it was sent to (never that it was seen), and who has no device that can be notified (`checkin_unreached()`: only to the person who called, about those they called). From the notification, the app opens on the numbers at once and says so when it doesn't know whether the call left. 15 and 112 are always beside it: remeed never replaces the emergency services.
- Quiet hours hold questions and good news; the answer to one's own question comes at any hour within the hour after asking.

**A phone gone silent.** When no device of someone can receive notifications (none left, or refused by the push service), they are told at once in their own app, if someone would be. After 2 hours, members with the `reminders` scope and people told of their unanswered reminders see it in that person's space. Never which device, nor why.

**Messages that wait** (`lib/outbox.ts`). A message is shown at once and kept on the device until the server has it: resent when the network is back, at opening, and with growing delays, in order, under an id the device made, so it is posted once. A real refusal shows "Pas envoyé", why, "Réessayer" and "Supprimer". It belongs to the account that wrote it; another one on the same device never sends it, and signing out erases it after a warning.

## Invitations

1. **Mon cercle** → **Ajouter quelqu'un**, three steps: who (a name to remember them by and a relation, both private), what they see, then a link `https://remeed.fr/join?code=…` (valid once, for 7 days) to share, copy or show as a QR code. Each step shows what the other person will read. The draft stays on the device until it is finished. A pending invitation can be sent again (from the device that made it; elsewhere a new link replaces it) or cancelled.
2. The person opens it. The page shows who invites them and what will be shared. They sign in, or create an account there (public sign-ups stay off; the `circle` function creates the account only for a valid, unused code, with the email already confirmed).
3. The page then says, per shared scope, what they can do, and they choose their notifications among them (none by default), here or later on the person's page in **Mon cercle**, turning them on for the device in the same place (on an iPhone browser: how to install the app first). Then the owner's space, with a hint on what can be tapped (put away per owner, on that device).
4. Someone who only helps is not asked about their own health: a first start through an invitation skips the welcome tour, and while they have nothing of their own, Today shows the way to the circle. For two weeks the owner sees who joined as new, and their page offers to have them told of an unanswered reminder.

A failed sign-up gives the same answer whatever went wrong, so the page never tells whether an email already has an account.

## Instant connection

Beside the links, for two people side by side or on the phone (`app/connect.tsx`, `/connect`; `components/ConnectEntry.tsx` is the way in). The **sender** shares their data (`owner_id`); the **receiver** will see it (`member_id`).

1. The receiver taps "Me rendre disponible": findable for 5 minutes, or until the first request, or until they stop.
2. The sender picks the role and the scopes, then finds them: the QR code on their screen (`/connect?with=<token>`), their @tag, or "Autour de moi".
3. The receiver sees who asks and what they would share. Accepting shows a 6-digit code, which the sender types. Only then is the share inserted, with the same triggers as an invitation (`shares_before_insert`, `shares_no_dev`).
4. Refused, blocked, ignored, too late or cancelled: the sender reads "Ça n'a pas abouti", never why.

| Table | What it holds |
|---|---|
| `connect_tags`, `connect_tags_freed` | the @tags, and those given up, held for 30 days for anyone but the person who had them |
| `connect_available` | who is available now, the token of the QR code, a rounded position if asked for |
| `connect_requests` | the request under way, its code (hashed), its tries; gone 10 minutes after it ends |
| `connect_blocks` | who can't reach whom this way |
| `connect_hits` | when an account searched, asked or changed its @tag, for the limits; never what for |

No one reads or writes them: `20270103000000_connect.sql` gives functions that take the person from `auth.uid()` and the time from the server. Realtime follows the read rules of a table, and these have none, so the page asks `connect_state` every 2 seconds while something is under way.

- One open request per sender and per receiver (unique indexes). 2 minutes to answer, then 2 minutes for the code: that sender only, once, 5 tries.
- An unknown @tag, someone not available, someone who blocked the sender and a dev account go through the same query and give the same answer.
- Limits per account: 20 searches in 10 minutes, 10 requests an hour, 10 tries at choosing a @tag an hour, 4 choices in 30 days.
- The sender needs consent to online storage, checked when asking and again with the code; the receiver doesn't.
- Someone already in the circle: it is said, and their share isn't touched.
- Nearby means within about 300 m, both positions being rounded to 0.001 degree. Whoever searches can make a position up: they would learn the display names of those who let themselves be found there in those minutes, nothing else.
- `public.connect_open_to(sender, receiver)` is the one place that says whether someone may be found at all.

## Notifications

Every 5 minutes the `push` function, besides each account's own notifications (unchanged):

- plans the owner's notifications again in each member's time zone and language, without the stock items the owner keeps private, keeps those whose category is both shared and chosen, titles them "Owner's name · …", and opens the owner's space (or the stock item, on the shared side of the Stock tab);
- sends each new message to the people following its thread, except its author;
- sends a note whose `remind_at` has come to its author and the thread's followers.

Each goes out once per person (`push_log`), and only to people who still have access at that moment. Posting a message follows the thread; the bell in the discussion turns it on or off.

## Revoking and leaving

- The owner: **Mon cercle** → the person → **Retirer … de chez moi**. Access stops at once (records, messages, names, notifications). Their own messages stay in the threads until they delete them or their account.
- A member: **Mon cercle** → the person → **Quitter l'espace de …**.
- A minor's tutor (closed to the public, `docs/TUTORS.md`) is an ordinary share that neither side ends here: it has its own rules, and gives nothing after the 18th birthday (`shares.ends_at`).
- When no link remains either way, both people's `circle_relations` rows about each other are deleted.
- Deleting an account removes its profile, shares (both ways), invites, messages and follows.
- **Ne plus stocker en ligne** (`docs/RGPD.md`) removes the shares the person gave, their invites, their space's discussions and the messages they wrote elsewhere. They stay in the circles of others, and their devices keep being told of those.

## Consent

Sharing one's space needs one's own agreement to online storage: without it, creating an invitation, writing in one's own discussions and following them are refused, by the app and by the database. Joining someone, reading their space, writing there and turning notifications on for it need nothing: what is seen is stored under the owner's consent, and the address of a device is not health data. Someone who only helps is never asked.

## Privacy notes

- Share only what helps: scopes are per person and can be narrowed at any time.
- Notifications show on the member's lock screen; that's why they are off until the member turns them on.
- Messages are stored as plain text in the database, like the rest of the synced data; they are not end-to-end encrypted.
- Invite codes are stored hashed, and IPs only as salted hashes for an hour.
- Members are trusted people: an editor can add or change reminders, stock and lists in the owner's space, and the owner's app shows what they wrote.

## Deploying (by hand, in this order)

1. Apply `supabase/migrations/20261217000000_circle.sql`, then run `supabase/tests/circle.sql`: it must end with `ALL_OK 75 checks`.
2. `scripts/build-functions.sh`, then deploy `supabase/functions/circle` with JWT verification **off** (it checks the caller itself, and the sign-up from an invite has no account yet).
3. Redeploy `supabase/functions/push`, also with JWT verification off.
4. Who saw what: apply `supabase/migrations/20261231000000_share_views.sql`, then run `supabase/tests/share_views.sql`: it must end with `ALL_OK 29 checks`. The web app may be published before or after.

Instant connection: apply `20270103000000_connect.sql` (`supabase/tests/connect.sql` must end with `ALL_OK 139 checks`), before or after the web app, which hides the entry until then. No function to deploy. "Autour de moi" also needs `geolocation=(self)` in the server's `Permissions-Policy` (`deploy/nginx-remeed.conf`, `deploy/nginx-dev.conf`); until then the browser refuses and the QR code and the @tag remain.

Names and relations: apply `supabase/migrations/20270104000000_circle_relations.sql`, then run `supabase/tests/circle_relations.sql`: it must end with `ALL_OK 35 checks`. No function to deploy. The web app may be published before or after: without the migration, relations are hidden and invitations go out without them. A later migration that redefines `export_stored()` must keep `circle_relations` in it.

The household stock, later: `20270101000000_household_stock.sql` first (`supabase/tests/household_stock.sql` must end with `ALL_OK`), then the web app, then `push` and `reminder-action` (after `scripts/build-functions.sh`; both without JWT verification).

Messages that wait, "Tout va bien ?" and silent phones: apply `supabase/migrations/20270105000000_circle_reliable.sql`, then run `supabase/tests/circle_reliable.sql`: it must end with `ALL_OK 95 checks`. Then `scripts/build-functions.sh`, and deploy `push` and `reminder-action`, both without JWT verification. The web app may be published before or after: without the migration, messages still wait and leave, and the rest is hidden.
