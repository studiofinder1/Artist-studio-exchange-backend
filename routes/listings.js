const express = require("express");
const { randomUUID } = require("crypto");
const { pool } = require("../db");

const router = express.Router();

const REQUIRED_FIELDS = [
  "title",
  "artistEmail",
  "location",
  "sizeValue",
  "sizeUnit",
  "priceValue",
  "pricePeriod",
  "timeframe",
];

const PUBLIC_COLUMNS = `
  id, title, artist_name AS "artistName", location,
  size_value AS "sizeValue", size_unit AS "sizeUnit",
  price_value AS "priceValue", price_period AS "pricePeriod",
  timeframe, description, image_data AS "imageData", paid_at AS "paidAt"
`;

// POST /api/listings/draft
// Creates a listing in "pending_payment" state. It is NOT shown on the public
// board until the £2 fee is paid and the Stripe webhook confirms it.
router.post("/draft", async (req, res) => {
  const body = req.body || {};
  const missing = REQUIRED_FIELDS.filter((f) => !body[f] || !String(body[f]).trim());
  if (missing.length) {
    return res.status(400).json({ error: `Missing required fields: ${missing.join(", ")}` });
  }

  const id = randomUUID();

  try {
    await pool.query(
      `INSERT INTO listings
        (id, title, artist_name, artist_email, location, size_value, size_unit,
         price_value, price_period, timeframe, description, image_data, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending_payment')`,
      [
        id,
        String(body.title).trim(),
        body.artistName ? String(body.artistName).trim() : null,
        String(body.artistEmail).trim(),
        String(body.location).trim(),
        String(body.sizeValue).trim(),
        String(body.sizeUnit).trim(),
        String(body.priceValue).trim(),
        String(body.pricePeriod).trim(),
        String(body.timeframe).trim(),
        body.description ? String(body.description).trim() : null,
        // NOTE: storing the image as a base64 data URL keeps the MVP simple
        // with zero extra infrastructure. Move this to S3/Cloudinary/etc
        // before real traffic — base64-in-Postgres does not scale well.
        body.imageData || null,
      ]
    );
    res.status(201).json({ listingId: id });
  } catch (err) {
    console.error("Failed to create draft listing:", err.message);
    res.status(500).json({ error: "Could not save listing" });
  }
});

// GET /api/listings — public board, only listings that have actually been paid for
router.get("/", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${PUBLIC_COLUMNS} FROM listings WHERE status = 'live' ORDER BY paid_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error("Failed to fetch listings:", err.message);
    res.status(500).json({ error: "Could not load listings" });
  }
});

// GET /api/listings/:id — single listing detail (only once live)
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${PUBLIC_COLUMNS}, status FROM listings WHERE id = $1`,
      [req.params.id]
    );
    const row = rows[0];
    if (!row || row.status !== "live") {
      return res.status(404).json({ error: "Listing not found" });
    }
    res.json(row);
  } catch (err) {
    console.error("Failed to fetch listing:", err.message);
    res.status(500).json({ error: "Could not load listing" });
  }
});

// GET /api/listings/:id/status — lets the frontend poll after Checkout redirect
// to find out whether the webhook has confirmed payment yet.
router.get("/:id/status", async (req, res) => {
  try {
    const { rows } = await pool.query(`SELECT status FROM listings WHERE id = $1`, [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: "Listing not found" });
    res.json({ status: rows[0].status });
  } catch (err) {
    console.error("Failed to fetch listing status:", err.message);
    res.status(500).json({ error: "Could not load listing status" });
  }
});

module.exports = router;
