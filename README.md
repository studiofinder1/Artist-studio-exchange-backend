# Artist Studio Exchange — backend

A small Node/Express backend that:

1. Accepts a draft listing (title, location, size, price, timeframe, description, photo)
2. Charges a **£2 one-time listing fee** via Stripe Checkout
3. Publishes the listing to the public board **only once Stripe confirms payment** via webhook

No listing goes live without a confirmed payment — the frontend never marks a listing
as posted itself, so someone can't just close the payment tab and get a free listing.

## Stack

- **Express** — HTTP server / routing
- **Postgres** (via `pg`) — hosted database, e.g. Railway, Render, or Supabase. The schema is created automatically on startup if it doesn't exist yet.
- **Stripe** — Checkout Sessions (one-time payment mode) + webhooks

## 1. Install

```bash
cd artist-studio-exchange-backend
npm install
```

## 2. Configure

```bash
cp .env.example .env
```

Fill in `.env`:
- `DATABASE_URL` — connection string for a Postgres database. For local dev, install Postgres and create a database, or just skip straight to using your hosted Railway/Render database even while developing locally — either works.
- `STRIPE_SECRET_KEY` — from the [Stripe Dashboard](https://dashboard.stripe.com/apikeys) (use a **test** key while developing — it starts `sk_test_...`)
- `STRIPE_WEBHOOK_SECRET` — see step 4 below
- `LISTING_FEE_PENCE` — already set to `200` (£2.00)
- `FRONTEND_URL` — where your React app runs locally (e.g. `http://localhost:5173`)

## 3. Run the server

```bash
npm start
```

You should see:
```
Artist Studio Exchange backend running on http://localhost:4000
```

## 4. Forward Stripe webhooks to your machine (local dev)

Stripe needs to reach your webhook endpoint. Locally, use the [Stripe CLI](https://stripe.com/docs/stripe-cli):

```bash
stripe login
stripe listen --forward-to localhost:4000/api/webhook
```

This prints a webhook signing secret starting `whsec_...` — put that in `.env` as
`STRIPE_WEBHOOK_SECRET` and restart the server.

In production, instead add a webhook endpoint in the Stripe Dashboard pointing at
`https://your-real-domain.com/api/webhook`, listening for `checkout.session.completed`,
and use the signing secret it gives you there.

## API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/listings/draft` | Create a draft listing (status `pending_payment`) |
| `POST` | `/api/checkout/session` | Create a £2 Stripe Checkout Session for a draft listing, returns `{ url }` to redirect to |
| `GET` | `/api/listings` | Public board — only listings with status `live` |
| `GET` | `/api/listings/:id` | Single listing detail — 404 unless `live` |
| `GET` | `/api/listings/:id/status` | Poll status after redirect back from Stripe (`pending_payment` \| `live`) |
| `POST` | `/api/webhook` | Stripe calls this — not for your frontend to call directly |
| `POST` | `/api/enquiries` | A renter contacts the poster about a listing — saves it and emails the poster |

### Typical flow from the frontend

```js
// 1. Save the form as a draft listing
const { listingId } = await fetch("/api/listings/draft", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(formData),
}).then((r) => r.json());

// 2. Kick off payment
const { url } = await fetch("/api/checkout/session", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ listingId }),
}).then((r) => r.json());

// 3. Send the artist to Stripe to pay
window.location.href = url;

// 4. Stripe redirects back to FRONTEND_URL/listing-posted?listing_id=...
//    Poll /api/listings/:id/status until it flips to "live", then show success.
```

### Notifying a poster when someone wants to rent their space

```js
await fetch("/api/enquiries", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    listingId,
    renterName: "Jess Carter",
    renterEmail: "jess@example.com",
    message: "Hi — is this still available from October? I work mostly in oils.",
  }),
});
```

This saves the enquiry to the `enquiries` table and emails the poster at the
address they gave when listing, with **reply-to** set to the renter's email —
so the poster just hits reply in their normal inbox to respond. No login
needed on either side yet.

## Setting up email (Resend)

1. Create a free account at [resend.com](https://resend.com)
2. Verify a sending domain (or use their test domain while developing)
3. Copy your API key into `.env` as `RESEND_API_KEY`
4. Set `EMAIL_FROM` to an address on your verified domain

Until you've done this, enquiries are still saved to the database — the
server just logs what *would* have been emailed, so you can build and test
the rest of the flow first.

## Known limitations (MVP, by design)

- **No user accounts yet.** Listings are tied to the email address entered on the
  form, not a login. Fine for validating the idea; add auth before this handles
  real disputes or edits.
- **Images are stored as base64 directly in Postgres.** Simple and dependency-free
  for now, but bloats the database fast — move to S3/Cloudinary/similar before real traffic.
- **No listing expiry/editing/removal endpoints yet** — add these once you know
  how long a listing should stay live.
- **Enquiries only reach the poster by email** — there's no in-app inbox, so if
  their notification email bounces or lands in spam, they'd miss it with no
  fallback. Worth revisiting once accounts exist.
- **No spam protection on the enquiry form** beyond basic field validation —
  add a honeypot field or CAPTCHA before this is public, since an open contact
  form is an easy target.
