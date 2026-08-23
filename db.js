// Hosted Postgres (e.g. Railway, Render, or Supabase) — replaces the local
// SQLite file, which would get wiped every time most platforms redeploy.
const { Pool } = require("pg");

const isLocal = (process.env.DATABASE_URL || "").includes("localhost");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false },
});

async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist_name TEXT,
      artist_email TEXT NOT NULL,
      location TEXT NOT NULL,
      size_value TEXT NOT NULL,
      size_unit TEXT NOT NULL,
      price_value TEXT NOT NULL,
      price_period TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      description TEXT,
      image_data TEXT,
      status TEXT NOT NULL DEFAULT 'pending_payment', -- pending_payment | live | expired
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      paid_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id),
      stripe_session_id TEXT,
      stripe_payment_intent TEXT,
      amount_pence INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'created', -- created | paid | failed
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id),
      renter_name TEXT NOT NULL,
      renter_email TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);
    CREATE INDEX IF NOT EXISTS idx_payments_session ON payments(stripe_session_id);
    CREATE INDEX IF NOT EXISTS idx_enquiries_listing ON enquiries(listing_id);
  `);
  console.log("✅ Database schema ready.");
}

module.exports = { pool, initSchema };
