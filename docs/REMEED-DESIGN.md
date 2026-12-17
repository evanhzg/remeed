# "remeed design", the paid plan

US$4.99 for one year, paid once, **not renewed by itself**. A one-off payment keeps clear of the French rules on subscriptions that renew (online cancellation in three clicks, notice before each renewal), and nobody is charged by surprise.

## What it opens, and what stays free

| | Free | With the plan |
| --- | --- | --- |
| Colours, titles, corners, background | the usual look, light and dark | 5 colour sets, 3 titles, 2 corners, 2 backgrounds (`constants/theme.ts`, `lib/look.ts`) |
| Today | hide blocks | any order, blocks as tiles (`lib/todayLayout.ts`) |
| Circle | one person | several |

Never behind the plan: anything about health or safety, reminders and notifications, sensors, the widget, export and deletion, and **people already in someone's circle** (they stay when the plan ends or the sale opens). When a plan ends, choices are kept but not drawn.

## How it works

- `public.plans` holds one end date per account (no date: a gift); `public.payments` one row per payment, without card, name or email. Only the service role writes them.
- `public.app_config` → `design.selling` is the switch. While it is false nobody can pay and **the circle has no limit**.
- The database refuses a new person in a full circle (trigger `shares_before_insert`), whatever the app does. Looks and layout are checked in the app only: they are cosmetic.
- `supabase/functions/design` opens Stripe's payment page and takes its webhook (signature checked, an event counts once, a full refund takes the year back). It answers "closed" until the switch and both secrets are set.

Give the plan to someone: `insert into public.plans (user_id, until, source) values ('<user id>', null, 'gift');`

## Opening the sale

**Needs the owner**
1. A legal form to sell under (in France, a micro-entreprise is enough to start) and its SIRET.
2. Health-data hosting. In France, hosting health data for others calls for an HDS-certified host, and Supabase's standard plans are not a place to assume it. Whether remeed falls under it is a question for a lawyer or the CNIL **before** taking money from strangers.
3. Terms of sale, legal notice, privacy policy: who sells, price with taxes, 14-day withdrawal, how to get a refund, a consumer mediator, a contact address.
4. A Stripe account in that name.

**Then, technical**
1. Stripe → Developers → Webhooks: endpoint `https://<project>.supabase.co/functions/v1/design`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`.
2. Function secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Try everything with Stripe's test keys first: pay with 4242 4242 4242 4242, check the year, refund, check it is gone.
3. Link the terms from `app/design.tsx`.
4. `update public.app_config set value = '{"selling": true}' where key = 'design';`

**A native app later**: Apple requires its own in-app purchase for this kind of unlock inside an App Store app, and takes a share. The web app is not concerned. The plan is tied to the account, so a year bought on the web would work there too.

**What it brings in**: after Stripe's fees (1.5 % + €0.25 for a standard European card, up to 2 % more for currency conversion), about US$4.60 a year each before tax: some 22 people pay Apple's US$99.
