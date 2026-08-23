require("dotenv").config();
const express = require("express");
const cors = require("cors");
const Stripe = require("stripe");
const { pool, initSchema } = require("./db");

const app = express();
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

app.use(cors());

// --- Stripe webhook -----------------------------------------------------
// IMPORTANT: this route must come BEFORE app.use(express.json()) below.
// Stripe signs the *raw* request body, so if the JSON parser runs first it
// rewrites/reserialises the body and signature verification will fail.
app.post(
  "/api/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"],
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("⚠️  Webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    try {
      if (event.type === "checkout.session.completed") {
        const session = event.data.object;
        const listingId = session.metadata && session.metadata.listingId;

        if (listingId) {
          // Only publish if it's still pending — makes this handler safe to
          // run more than once (Stripe retries webhooks it doesn't get a 200 for).
          const { rows } = await pool.query("SELECT status FROM listings WHERE id = $1", [listingId]);
          if (rows[0] && rows[0].status === "pending_payment") {
            await pool.query(`UPDATE listings SET status = 'live', paid_at = now() WHERE id = $1`, [listingId]);
            console.log(`✅ Listing ${listingId} paid and published.`);
          }

          await pool.query(
            `UPDATE payments SET status = 'paid', stripe_payment_intent = $1 WHERE stripe_session_id = $2`,
            [session.payment_intent, session.id]
          );
        }
      }

      // Always acknowledge receipt so Stripe stops retrying, even for event
      // types we don't act on.
      res.json({ received: true });
    } catch (err) {
      console.error("Error handling webhook event:", err.message);
      // Return 500 so Stripe retries — this was a real processing failure,
      // not an invalid event.
      res.status(500).json({ error: "Webhook handler failed" });
    }
  }
);

// --- Normal JSON routes --------------------------------------------------
// 8mb limit to comfortably fit a base64-encoded listing photo.
app.use(express.json({ limit: "8mb" }));

app.use("/api/listings", require("./routes/listings"));
app.use("/api/checkout", require("./routes/checkout"));
app.use("/api/enquiries", require("./routes/enquiries"));

app.get("/health", (_req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 4000;

initSchema()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Artist Studio Exchange backend running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("❌ Failed to initialise database schema:", err.message);
    process.exit(1);
  });

module.exports = app;
