const express = require("express");
const { randomUUID } = require("crypto");
const { pool } = require("../db");
const { sendEnquiryEmail } = require("../lib/email");

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /api/enquiries
// Body: { listingId, renterName, renterEmail, message }
// Saves the enquiry and emails the poster, with reply-to set to the renter's
// address so the poster can just hit "reply" in their normal inbox.
router.post("/", async (req, res) => {
  const body = req.body || {};
  const listingId = String(body.listingId || "").trim();
  const renterName = String(body.renterName || "").trim();
  const renterEmail = String(body.renterEmail || "").trim();
  const message = String(body.message || "").trim();

  if (!listingId) return res.status(400).json({ error: "listingId is required" });
  if (!renterName) return res.status(400).json({ error: "Your name is required" });
  if (!EMAIL_RE.test(renterEmail)) return res.status(400).json({ error: "A valid email is required" });
  if (message.length < 5) return res.status(400).json({ error: "Please add a short message" });
  if (message.length > 2000) return res.status(400).json({ error: "Message is too long" });

  try {
    const { rows } = await pool.query("SELECT * FROM listings WHERE id = $1", [listingId]);
    const listing = rows[0];
    if (!listing || listing.status !== "live") {
      return res.status(404).json({ error: "Listing not found" });
    }

    await pool.query(
      `INSERT INTO enquiries (id, listing_id, renter_name, renter_email, message)
       VALUES ($1,$2,$3,$4,$5)`,
      [randomUUID(), listingId, renterName, renterEmail, message]
    );

    try {
      await sendEnquiryEmail({
        to: listing.artist_email,
        replyTo: renterEmail,
        listingTitle: listing.title,
        renterName,
        renterEmail,
        message,
      });
    } catch (emailErr) {
      // The enquiry is already saved even if the email fails to send — log
      // it loudly so you notice, but don't fail the request back to the
      // renter, since their message was successfully recorded either way.
      console.error("Failed to send enquiry email:", emailErr.message);
    }

    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Failed to save enquiry:", err.message);
    res.status(500).json({ error: "Could not send enquiry" });
  }
});

module.exports = router;
