# "remeed design", the paid plan

€4.99 all taxes included for one year, paid once, **not renewed by itself**. A one-off payment keeps clear of the French rules on subscriptions that renew (online cancellation in three clicks, notice before each renewal), and nobody is charged by surprise.

## What it opens, and what stays free

| | Free | With the plan |
| --- | --- | --- |
| Colours, titles, corners, background | the usual look, light and dark | 5 colour sets, 3 titles, 2 corners, 2 backgrounds (`constants/theme.ts`, `lib/look.ts`) |
| Seasons | | four seasonal looks, each with its own ground, or "Au fil des saisons" (`lib/look.ts`) |
| Accent | the usual one | one hue of one's own, over any colour set or season (`lib/accent.ts`) |
| Tint of Today | | the glow takes the colour of a glucose reading under 15 minutes old, off by default: decoration only, the figures and alerts stay free (`lib/rangeTint.ts`) |
| Meeds | | counted on the account, they open motifs, halos and shapes for good (`lib/pieces.ts`) |
| Today | hide blocks | any order, each block as a card, a tile or a line that opens in place, and four ready-made layouts, the mixed one until another is chosen (`lib/todayLayout.ts`) |
| Circle | one person | several |

Never behind the plan: anything about health or safety, reminders and notifications, sensors, the widget, export and deletion, and **people already in someone's circle** (they stay when the plan ends or the sale opens). When a plan ends, choices are kept but not drawn.

Seasons, accent and tint can be tried without the plan, and are kept and drawn only with it. Danger, warning, success and glucose colours never change, and hues close to them are refused. These choices are in their own record, `settings/look-extra`, so an older version of the app doesn't erase them.

## Meeds

Meeds are earned by looking after oneself (a reminder done, a goal step, a check-in, a closed day: `lib/meeds.ts`) and never taken back. They come with the plan and belong to the account: a new phone finds them, and two devices can't spend the same ones. They open pieces of decoration, kept for good: a shape for the meeds (30), a background motif (60), a halo (90). Each can be tried on the whole app before it is opened. Halos only use hues that mean nothing, and the glucose tint always takes their place. Meeds are never sold.

**On the server** (`supabase/migrations/20270107000000_meeds.sql`, checked by `supabase/tests/meeds.sql`): `meeds_days` (how many of each kind a day had, numbers only), `meeds_opened` (pieces), `meeds_extra` (gifts, and what colour sets cost before). No one reads or writes them directly. The app calls `meeds_sync` (sends the days the server knows less of, hears the account's count) and `meeds_open` (checks the plan, the price and the count, one at a time). The server can't know whether a reminder was really done: it takes the device's word, within what a day may bring.

- The first `meeds_sync` of an account takes in, once, its records `settings/meeds` and `settings/meeds-pieces`, where devices kept their own count before. These records go on: they remember what was already counted, and the look back at the year reads them.
- Someone who keeps their data on the device sends no day: the count stays there, and only gifts and opened pieces are on the account.
- Without the plan, nothing is shown or can be spent. What gets done is still remembered in the person's own data, and counts once the plan starts. When a plan ends, meeds and pieces are kept, not drawn. Colour sets opened for 30 days before meeds came with the plan run to their end.

Give meeds to someone, from the SQL editor (below zero takes some back): `select public.meeds_give('someone@example.com', 100);`

## How it works

- `public.plans` holds one end date per account (no date: a gift); `public.payments` one row per payment, without card, name or email. Only the service role writes them.
- `public.app_config` → `design.selling` is the switch. While it is false nobody can pay and **the circle has no limit**.
- The database refuses a new person in a full circle (trigger `shares_before_insert`), whatever the app does. Looks and layout are checked in the app only: they are cosmetic.
- `supabase/functions/design` opens Stripe's payment page and takes its webhook (signature checked, an event counts once, a full refund takes the year back). It answers "closed" until the switch and both secrets are set.

Give the plan to someone: `insert into public.plans (user_id, until, source) values ('<user id>', null, 'gift');`

- **Changing one's mind:** the law gives 14 days; we give 20, which also covers weekends and holidays. "Renoncer au contrat ici", then "Confirmer la rétractation", on the plan's page: Stripe refunds in full, the year is removed, and a confirmation with date and time can be saved.
- **Legal texts:** `lib/legalText.ts`, shown on `/legal` (linked from the plan's page and from Réglages → Données). Who sells is in `lib/seller.ts`: while one field is empty, the order button stays hidden, whatever the switch says.
- **Test mode:** before the sale, the accounts listed in `app_config.design.testers` can order with Stripe's test cards. A test key never works during the sale, and a live key never before it (`canOrder` in `lib/stripe.ts`).

## Its name and its mark

In the app, "design" is always drawn in the metallic accent (`components/DesignName.tsx`): electric blue, or the colours of the look drawn (`metal` in `constants/theme.ts`, readable as text in every look). Its mark is the app's, with the broken-off piece in the same metal (`<BrandMark design />`). The app's own logo in the sidebar takes that colour too once the plan runs; the icon on the home screen doesn't change.

## Opening the sale

Not planned for now (December 2026): a later update, once everything below is settled.

**Where it stands (December 2026):** Stripe is connected in test mode, and an order, its payment, a withdrawal and its refund were tried for real on dev.remeed.fr. The owner sells in their own name and has no SIRET yet.

**Needs the owner**
1. **SIRET:** register a micro-entreprise on formalites.entreprises.gouv.fr. It is free; count about two weeks. The legal page needs a postal address that will be public: a business address service avoids publishing one's home.
2. **Health-data hosting (HDS), before any stranger uses sync.** See below.
3. **Mediator:** join a consumer mediator from the official list (economie.gouv.fr/mediation-conso). Mandatory even for a one-person business.
4. **Terms:** `lib/legalText.ts` is a draft written from the official pages, not by a lawyer. Have it read. Two points to ask about: whether a file to save is enough as the "durable" confirmation of an order and of a withdrawal (no e-mail is sent, apart from Stripe's receipts), and Hostinger's exact legal details.
5. **Stripe:** finish activating the account with the SIRET, and turn on e-mail receipts for payments and refunds.

**Then, technical**
1. Fill what is left in `lib/seller.ts`: address, SIRET, phone, mediator (name and e-mail are there).
2. Stripe, live mode: a webhook to `https://<project>.supabase.co/functions/v1/design` with `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`. Put the live values in the function secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.
3. `update public.app_config set value = '{"selling": true}' where key = 'design';`
4. Buy one year for real, then withdraw.

## Health-data hosting (HDS)

- The law (code de la santé publique, L. 1111-8) asks for a **certified host** when health data gathered in prevention, diagnosis or care is hosted for someone else. The health agency's own texts say this includes hosting "pour le compte du patient lui-même" ([doctrine, security](https://esante.gouv.fr/doctrine/securite)).
- Supabase lists SOC 2, ISO 27001 and HIPAA on its [security page](https://supabase.com/security), **not HDS**.
- So: take it that a synced remeed for the public **needs** a certified host, unless the CNIL, the Agence du numérique en santé or a lawyer says otherwise in writing. The plan's price changes nothing to it: what counts is storing other people's health data.
- Without an account, nothing leaves the phone: that use is not hosting.

Ways out, from lightest to heaviest: keep accounts to the owner and their circle while asking; offer the public a version without sync; move the database to an HDS-certified host, whose cost a €4.99 plan is unlikely to cover.

**Question to send** (contact forms of cnil.fr and esante.gouv.fr):

> Bonjour, j'édite seul une application web, remeed : un carnet personnel où chacun note lui-même ses médicaments, rappels, mesures (glycémie, ressentis) et objectifs. Aucun professionnel de santé n'y a accès ; l'utilisateur peut imprimer un résumé pour son médecin et partager certaines rubriques avec un proche. Sans compte, les données restent sur l'appareil. Avec un compte, elles sont synchronisées sur une base hébergée en Allemagne par un prestataire non certifié HDS. 1) Cette synchronisation relève-t-elle de l'article L. 1111-8 du code de la santé publique, et impose-t-elle un hébergeur certifié ? 2) La réponse change-t-elle si l'application relie un capteur de glycémie au compte de l'utilisateur ? 3) Une version sans compte, où rien ne quitte l'appareil, est-elle hors du champ ? Merci.

**A native app later**: Apple requires its own in-app purchase for this kind of unlock inside an App Store app, and takes a share. The web app is not concerned. The plan is tied to the account, so a year bought on the web would work there too.

**What it brings in**: after Stripe's fees (1.5 % + €0.25 for a standard European card), about €4.66 a year each, before social contributions and tax: some 20 people pay Apple's US$99.
