const express = require("express");
const Stripe = require("stripe");
const { randomUUID } = require("crypto");
const { pool } = require("../db");

const router = express.Router();
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

const LISTING_FEE_PENCE = parseInt(process.env.LISTING_FEE_PENCE || "200", 10); // 200 = £2.00
const CURRENCY = process.env.CURRENCY || "gbp";
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// POST /api/checkout/session
// Body: { listingId }
// Creates a one-time Stripe Checkout Session for the listing fee.
router.post("/session", async (req, res) => {
  const { listingId } = req.body || {};
  if (!listingId) return res.status(400).json({ error: "listingId is required" });

  try {
    const { rows } = await pool.query("SELECT * FROM listings WHERE id = $1", [listingId]);
    const listing = rows[0];
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (listing.status !== "pending_payment") {
      return res.status(400).json({ error: `Listing is already '${listing.status}'` });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment", // one-time charge, not a subscription
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: CURRENCY,
            unit_amount: LISTING_FEE_PENCE,
            product_data: {
              name: `Studio listing fee — ${listing.title}`,
              description: "One-time fee to publish this listing on Artist Studio Exchange",
            },
          },
          quantity: 1,
        },
      ],
      customer_email: listing.artist_email,
      metadata: { listingId }, // read back in the webhook to know which listing to publish
      success_url: `${FRONTEND_URL}/listing-posted?listing_id=${listingId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${FRONTEND_URL}/post-studio?cancelled=1`,
    });

    await pool.query(
      `INSERT INTO payments (id, listing_id, stripe_session_id, amount_pence, currency, status)
       VALUES ($1,$2,$3,$4,$5,'created')`,
      [randomUUID(), listingId, session.id, LISTING_FEE_PENCE, CURRENCY]
    );

    res.json({ url: session.url });
  } catch (err) {
    console.error("Stripe checkout session error:", err.message);
    res.status(500).json({ error: "Could not create checkout session" });
  }
});

module.exports = router;
