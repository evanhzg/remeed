# Meed Tutors and Meedlings

A **Meedling** is a minor's account. Its **Meed Tutors** are the adults responsible for the child. A Meedling can have several tutors, and a tutor several Meedlings.

**Closed to the public.** This is children's health data: nothing opens on remeed.fr before a legal review and a data-protection impact assessment. This page says what the code does and what it does not settle. It is not legal advice, and it does not say that remeed is compliant.

## The gate

`public.tutors_open()` is true on the dev database, or when `app_config` holds `('tutors', '{"open": true}')`. No migration adds that row. While it is closed:

- every function answers `{"error": "closed"}`, and the `tutors` edge function does nothing;
- the triggers let everything through as before, and `is_minor()` is false for everyone;
- the app shows no trace: no entry in **Mon cercle** or Réglages, no "J'ai un code" on the sign-in form, and `/tutors` is a 404. A server that doesn't have the migration yet looks the same.

Closing it again after it was open leaves the accounts in place: a tutor's share then gives nothing, and the protections of minors stop with it. Children's accounts must be dealt with first.

## Model

| Table | What it holds |
|---|---|
| `minors` | The child's account: birth date, whether a tutor made it (`new`) or it existed (`linked`), a deletion that was asked |
| `guardianships` | One line per child and tutor: since when, who confirmed it |
| `shares` (existing) | A tutor's access is an ordinary row: the child owns, the tutor is an editor of every scope. New column `ends_at`, the 18th birthday |
| `tutor_statements` | Who declared or agreed to what, when, and which text was on the screen (`TUTOR_TEXT_VERSION`). Only added to |
| `consents` (existing) | New columns `given_by` and `given_text`: the tutor who answered for a child under 15, and the text they read |
| `tutor_codes`, `tutor_tries` | Codes (SHA-256 only) and wrong attempts |
| `tutor_news` | What happened, one line per person told, for 400 days |

Because the access is a share, every existing screen, notification and rule works for a tutor. Nobody reads or writes the new tables directly: only the functions of `supabase/migrations/20270106000000_tutors.sql` do.

What a tutor sees is what a member of the circle with every scope sees (`docs/SHARING.md`). **Never shared, with a tutor either:** daily tracking (mood and the like), questionnaires, the support plan. The child's page says so.

## Rules, and where each is enforced

"DB" means a trigger, a policy or a function of the migration, checked by `supabase/tests/tutors.sql` whatever the app does.

| Rule | Where |
|---|---|
| Ages come from the birth date and the server's date in France, never the phone's | DB: `today_fr`, `age_on`, `age_band` |
| Born on 29 February: the birthday is 1 March in other years, so that no protection ends a day early | DB: `birthday_at` |
| A Meedling can't remove a tutor or narrow what they see; nobody removes another tutor | DB: `shares_tutor_guard`. The circle's page for that person has no such button |
| A minor always has a tutor. A tutor leaves, or deletes their account, only if another remains | DB: `guardianships_before_delete`, with a lock per child, so two tutors leaving at the same moment can't both succeed (`tutors_race.sh`). `account` answers `last_tutor`, and the app says to hand over first |
| At most 6 tutors per child, 10 children per tutor | DB |
| A minor invites nobody and joins nobody, except the circle of one of their own tutors | DB: `invites_minor_check`, `shares_minor_check`, whichever way the share is made. Error `minor` |
| A minor is not found by the instant connection | DB: `connect_open_to` is wrapped, and `is_minor(uuid)` is there for any later search |
| Under 15, a tutor answers for online storage, not the child; from 15, the person does, and nobody for them | DB: `consents_minor`, whoever writes the line |
| Turning 15 with a tutor's yes: it holds until they answer, so that no reminder stops on a birthday. They are asked on their page | DB: `minor_own_yes`; screen: `own-due` |
| At 18 the tutors' access ends by itself, to the second, with no job to run | DB: `share_open(ends_at)`, asked at every read (`member_can`, a restrictive policy on `shares`) and by the push function (`ended_shares`) |
| After 18, a former tutor stays only if the person says so, as an ordinary member | DB: `adult_answer` |
| A child's account is deleted only when a tutor asks, then confirms with the first name typed. With other tutors, not before 3 days; any of them can stop it. The child can't delete it alone | DB: `minor_delete_*`, `minors_before_delete`, which holds for any way of deleting the account |
| Everyone is told: the child and every tutor see the same history, and get a push for what someone else did | DB: `tutor_tell`; push: `scanTutors`. The words carry no health detail (`lib/tutorPush.ts`) |
| The child always sees who their tutors are, since when, what they see and do, and where to get help, also offline | `app/tutors/index.tsx`, `lib/tutorStore.ts` |
| Nothing of a minor's safety depends on the paid plan | DB: `shares_before_insert` never makes a tutor wait for a plan |
| Test accounts of the dev database never appear | DB: `hidden_accounts()` |

## Codes and sessions

- **A code** is 10 characters (50 bits), valid 10 minutes and once. Only its SHA-256 is stored, it is never logged, and a new one for the same thing replaces the old one. Leaving the screen that shows it cancels it.
- **In a QR code** it comes after the `#` of the link (`/meedling#…`): a browser never sends that part to a server, so it is in no access log. The page takes it out of the address at once.
- **Looking at a code does nothing.** It says who made it and for what; a tap on the phone is needed to go on.
- **Linking two people needs both phones.** After the yes, the second phone shows 6 digits that the first one types: 5 tries, 10 minutes. A photo of the QR code is not enough.
- **Limits:** 10 wrong codes an hour per account; signed out, the same limit per address as for invitations.
- **A new Meedling's account** has the address `<random>@meedling.invalid`, which nobody can receive mail at, and no password. The `tutors` function makes it, and turns a phone's code into a session through a one-time token of the sign-in server.
- **A lost phone:** a tutor makes a new code and can end every session of the child's account. Any other way of signing in that was added since goes too. Only for an account a tutor made: a child who had their own account keeps their own sign-in, and no tutor can open it.

## The four setups

1. **A new Meedling:** first name, birth date, what to follow (under 15 only: from 15 the person chooses), the declaration, storage consent under 15, then the code. The child's phone opens straight on "who sees what".
2. **A child who already has remeed:** the tutor starts, the child reads what it means in simple words and says yes or no, with the same weight for both. Nothing is open before the digits. What they had noted stays theirs.
3. **Another tutor:** invited by one in place, who types their digits. "Hand over" is the same, and the first one leaves when the other is there.
4. **Several Meedlings:** one card per child, one page per child. Nothing is ever added up across children.

## Limits known today

- **The declaration is not a proof.** Anyone can say they hold parental authority, and a false birth date is believed. The screen says a proof may be asked for later; nothing does yet.
- **A wrong birth date** can only be corrected by hand, in the database.
- **Ending sessions is not instant.** An access token already given works for up to an hour.
- **A tutor can open the child's account itself** with a phone code (an account they made), and then see what is never shared. The child and the other tutors are told each time a phone is opened. It can't be prevented without giving the child a secret of their own.
- **A child who knows how** could add a sign-in of their own to such an account through the sign-in server's API. A tutor's "lost phone" code removes it.
- **After 18,** the former tutors' rows stay, giving nothing, until the person answers.
- **Tutors who disagree** each have the same rights: one can say yes to storage and the other no, and the last answer counts. Everyone sees it.

## What a lawyer and the impact assessment must settle

Open questions, with no answer assumed here. Until then, closed.

1. **Proof of parental authority or guardianship.** Is a declaration enough, and for what? If a proof is needed: which one, who looks at it, how long it is kept, and what happens while waiting.
2. **Separated parents.** Must both agree to the account, to online storage, to another tutor? What if a judge limited one parent's rights? How is a disagreement handled, and who may ask remeed to act?
3. **A tutor who is the danger.** Today a child can't remove a tutor, and is told where to call (119). What else is needed: a way for a professional or a service to have access cut, who may ask, how it is checked, what is kept as evidence, and what the tutor is told? Can a history that everyone sees put a child at risk?
4. **The age from which a teenager may narrow access.** Today never before 18. Should some subjects be the teenager's alone, from which age, and what does the law on minors' care and confidentiality say?
5. **At 15.** French law puts the age of consent to online services at 15. Does a tutor's earlier yes hold until the teenager answers, as here, or must storage stop that day? Does it also hold for health data?
6. **Under 15.** The law speaks of consent given jointly by the child and the holder of parental authority. Here the tutor's yes is recorded, the child is told in simple words, but the child's own agreement is not recorded for an account a tutor makes. Is that enough?
7. **At 18.** Access ends by itself. Must former tutors be told beforehand? How long may a consent given by a tutor hold after that day?
8. **Deleting a child's account.** Who may ask, the 3 days, the only tutor's case, and whether the child's own opinion must count from some age.
9. **Someone who is not a parent** (grandparent, foster family, care home, school nurse): may they be a tutor, with which rights?
10. **Durations:** declarations are kept as long as the child's account, the history for 400 days.
11. **Hosting of health data (HDS)** and everything else in `docs/RGPD.md`, which applies here with more weight.
12. **An adult passed off as a minor.** With a false birth date and pressure to say yes on their own phone, an adult could give someone lasting access that they can't end. Before opening: a way for the person themselves to contest being a minor, what it stops at once, and what proof either side gives.

Before opening, also: the texts reviewed (`lib/tutorText.ts`), "Vos données" completed (it does not mention this while it is closed), the simplified app for minors (PLAN 6d), and a contact address that answers.

## For what comes next

- **6d, a minor's app:** `useTutors()` gives `state.me.band` (`child`, `teen`, `adult`). The database already refuses invitations; the screens still offer them and explain the refusal.
- **6e, managing from the tutor's app:** `app/tutors/child.tsx` is the page of one child. Tutor-only notifications have their place next to `scanTutors` in the push function.
- **Any new read of `shares` in the push function** must leave ended shares out (`open()`, `ended_shares()`): it reads without the policies.
- **Any new way of finding or adding people** must ask `public.is_minor(uuid)`.
- **Other wording** in `agreedFr` or `agreedEn` with another meaning needs another `TUTOR_TEXT_VERSION`; a test holds the fingerprint. When `CONSENT_VERSION` changes, read these texts again.

## Deploying (by hand, in this order)

1. Apply `supabase/migrations/20270106000000_tutors.sql` **after** `20270103` to `20270105`: it wraps some of their functions. `supabase/tests/tutors.sql` must end with `ALL_OK`, and `supabase/tests/tutors_race.sh` too. The app already online keeps working.
2. `scripts/build-functions.sh`, then deploy `tutors` (new), `account`, `circle` and `push`, all with JWT verification **off**: they check the caller themselves.
3. The web app, before or after.

On the dev database it is open as soon as the migration is there. Try "Téléphone perdu" there first: it deletes from the sign-in server's own tables.
