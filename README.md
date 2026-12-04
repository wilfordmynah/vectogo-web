# Vectogo website

The new vectogo.com: the flowing marketing site, the order form, customer accounts, Stripe payments and the admin order queue, all in one Next.js app.

- **Code:** this GitHub repo. You edit locally in VS Code and push.
- **Hosting:** Cloudflare Workers, built with [OpenNext](https://opennext.js.org/cloudflare). Every push to `main` deploys the live site; every other branch gets its own preview link.
- **Accounts, database and files:** Supabase.
- **Payments:** Stripe Checkout. **Email:** Resend.

## Your everyday workflow

1. In VS Code, pull the latest (`git pull`).
2. To try a branch Claude pushed: `git fetch` then `git checkout branch-name` (for example `git checkout phase-2-ordering`).
3. `npm install` (only when `package.json` changed), then `npm run dev` and open http://localhost:3000.
4. Commit and push. Cloudflare builds it: pushes to `main` go live, other branches get a preview link on the pull request.

`npm run preview` runs the site on the real Cloudflare runtime locally (port 8787), if you ever want to double-check before pushing.

## First-time setup

### 1. On your computer

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. In VS Code: View → Command Palette → "Git: Clone" → `https://github.com/wilfordmynah/vectogo-web`.
3. Open the terminal (View → Terminal) and run `npm install`.
4. Copy `.env.example` to a new file called `.env.local` and fill in the values from the steps below. This file stays on your computer and is never pushed.

The homepage works without any keys. The order form, accounts and admin need Supabase; checkout needs Stripe.

### 2. Supabase (accounts, database, files)

1. At [supabase.com](https://supabase.com), create a project called `vectogo`.
2. **SQL Editor** → New query → paste all of `supabase/migrations/0001_orders.sql` → Run. This creates the tables, the security rules and the three private file buckets.
   Then do the same with `supabase/migrations/0002_grants.sql`, which lets the site use those tables (newer Supabase projects need this), and `0003_message_files.sql`, which lets customers attach files to messages.
3. **Project Settings → API**: copy the Project URL, the `anon` key and the `service_role` key into `.env.local`. Keep the service role key secret.
4. **Authentication → URL Configuration**: set Site URL to `https://vectogo.com` and add these Redirect URLs:
   `http://localhost:3000/**`, `https://vectogo.com/**`, `https://*.workers.dev/**`
5. **Authentication → Emails → Magic Link** template: change the link to
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next={{ .RedirectTo }}`
   so sign-in links work even when opened on a different device. (Optional, but recommended.)

**Check your setup:** with `npm run dev` running, open http://localhost:3000/setup-check. It lists any missing or mistyped settings and checks the Supabase tables, file storage and Stripe key, without ever showing the keys. (Only works on your computer, not on the live site.)

Your keys go in `.env.local` in the main project folder, next to `package.json`. The site doesn't read keys from `.dev.vars`. After changing `.env.local`, stop `npm run dev` with Ctrl+C and start it again.

### 3. Stripe (payments)

**For testing (on your computer):**

1. In your Stripe dashboard, switch to **Test mode** (or a **Sandbox**, from the account menu at the top left).
2. **Developers → API keys**: copy the **Secret key** (`sk_test_…`) into `STRIPE_SECRET_KEY`.
3. `STRIPE_WEBHOOK_SECRET` can be any placeholder while testing locally, for example `whsec_local`. Payments still show up straight away: when the customer comes back from Stripe, the site asks Stripe directly whether they paid. Refunds pressed in Admin are recorded straight away too.
4. Test card: `4242 4242 4242 4242`, any future date, any CVC, any ZIP.

(Optional) To try the webhook itself locally, install the [Stripe CLI](https://docs.stripe.com/stripe-cli), run `stripe login` once, then
`stripe listen --forward-to localhost:3000/api/stripe/webhook`. It prints a `whsec_…` secret: put it in `STRIPE_WEBHOOK_SECRET`.

**For the live site (once it's on Cloudflare):**

1. **Settings → Business → Customer emails**: turn on **Successful payments** (and **Refunds**), so customers get Stripe's receipt.
2. **Settings → Branding**: add the Vectogo icon and purple (`#6f07e5`) so the checkout page looks like Vectogo.
3. Switch **off** Test mode. Finish **Activate payments** (business details and bank account) if Stripe asks.
4. **Developers → Webhooks → Add destination** (Stripe may call it **Create an event destination**): choose **Your account**, pick these events, then **Continue → Webhook endpoint**, with the URL `https://vectogo.com/api/stripe/webhook`:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`.
5. Open the new destination and click **Reveal** under **Signing secret**. On Cloudflare, set `STRIPE_WEBHOOK_SECRET` to that `whsec_…` value and `STRIPE_SECRET_KEY` to the **live** secret key (`sk_live_…`, from **Developers → API keys** with Test mode off).
6. Place a real order with your own card, check it shows as Paid in Admin and that the destination's **Event deliveries** tab shows it delivered, then refund it from Admin.

No products need creating in Stripe: prices come from `src/lib/config.ts`. Invoice PDFs are off (Stripe charges per invoice); see `src/lib/stripe.ts` to turn them on. Prices are in USD, and Stripe Tax is off (Alaska has no state sales tax).

### 4. Cloudflare (hosting)

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository** → pick GitHub → `vectogo-web`.
2. Build settings:
   - Build command: `npx opennextjs-cloudflare build`
   - Deploy command: `npx opennextjs-cloudflare deploy`
   - Non-production branch deploy command: `npx opennextjs-cloudflare upload` (this is what gives pull requests a preview link)
   - Production branch: `main`
3. **Settings → Variables and Secrets**: add every name from `.env.example` with its real value (mark the keys as Secret). Set `NEXT_PUBLIC_SITE_URL` to `https://vectogo.com`.
   Because `NEXT_PUBLIC_…` values are baked in at build time, also add those three under **Settings → Build → Variables and secrets**.
4. When the domain is on Cloudflare: **Settings → Domains & Routes → Add → Custom domain** → `vectogo.com` (and `www.vectogo.com`).

### 5. Resend (emails)

Optional until launch: without a key, emails are printed in the terminal instead.

**Now (test mode):** make a Resend account, create an API key and put it in `RESEND_API_KEY`. Set `EMAIL_FROM=Vectogo <onboarding@resend.dev>`. In test mode Resend only delivers to the address you signed up with, so use that address in `ADMIN_EMAILS` and when placing test orders. The **Send me a test email** button on http://localhost:3000/setup-check checks it all.

**At the Cloudflare move:** in Resend → **Domains → Add domain**, add `vectogo.com` and copy its DNS records into Cloudflare (Resend uses a `send.vectogo.com` subdomain, so it doesn't clash with Zoho Mail). Once it says **Verified**, set `EMAIL_FROM=Vectogo <hello@vectogo.com>` (locally and in Cloudflare's variables), and emails go to every customer.

**Sign-in emails through Resend too.** Supabase's built-in email only sends a few sign-in links an hour, so set this up before launch. Once your domain shows as verified in Resend, go to Supabase → **Authentication → Emails → SMTP Settings**, turn on **Enable custom SMTP**, and enter:
- Sender email: `hello@vectogo.com`, sender name: `Vectogo`
- Host `smtp.resend.com`, port `465`, username `resend`, password: your Resend API key

Then in **Authentication → Rate Limits**, raise "emails sent per hour" (for example to 100).

**Testing on your computer without email:** if a sign-in email can't be sent while you're running `npm run dev`, the sign-in box shows a **Sign in as this email** button that skips the email. It never appears on the live site.

### 6. Admin access

Put your email in `ADMIN_EMAILS`. Sign in with it and an **Admin** link appears: that's the order queue.

## How ordering works

The rules follow the "Vectogo ordering flow" doc:

1. Customer picks a package, uploads their logo, fills the brief, gets a sign-in link by email (that creates their account) and pays with Stripe Checkout.
2. Stripe's webhook marks the order **Paid**. You get an email; the customer gets a receipt and the promise of a reply within 24 hours.
3. In **Admin**, you start work and upload proofs. The customer approves or asks for changes; each change request uses one round (Just the basics 1, Oh yeah! 2, I want it all! unlimited).
4. Out of rounds, the customer can upgrade for the price difference or buy **One More Thing!** ($29: one more round, then final). One More Thing! is also offered after delivery for alterations.
5. Once approved, you upload the final files and press **Deliver**. The customer downloads them (one by one or as a zip) any time.
6. Full refunds are available through the first round (until a second proof is sent). The customer can request one; you press **Full refund** in the order workspace and Stripe does the rest.

## Where things live

| What | Where |
| --- | --- |
| Packages, prices, One More Thing! | `src/lib/config.ts` |
| Ordering rules (rounds, refunds, upgrades) | `src/lib/rules.ts` |
| Brand colors | `src/app/globals.css` |
| Fonts | `src/app/layout.tsx` |
| Homepage | `src/app/page.tsx` |
| Order form | `src/components/OrderWizard.tsx` |
| Customer account | `src/app/account/` |
| Admin area | `src/app/admin/` |
| Stripe webhook and payment handling | `src/app/api/stripe/webhook/route.ts`, `src/lib/payments.ts` |
| Emails | `src/lib/email.ts` and the actions that call it |
| Database tables and security rules | `supabase/migrations/0001_orders.sql` |
| Redirects from old Squarespace pages | `next.config.ts` |
| Cloudflare settings | `wrangler.jsonc`, `open-next.config.ts` |
