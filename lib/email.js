// Sends the "someone wants to rent your space" email via Resend
// (https://resend.com — simple REST API, no bulky SDK needed).
//
// In development, if RESEND_API_KEY isn't set, this logs to the console
// instead of failing, so you can build/test the rest of the flow before
// wiring up a real email account.

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM || "Artist Studio Exchange <notifications@yourdomain.com>";

async function sendEnquiryEmail({ to, replyTo, listingTitle, renterName, renterEmail, message }) {
  if (!RESEND_API_KEY) {
    console.warn(
      "RESEND_API_KEY not set — skipping real email send (the enquiry was still saved to the database)."
    );
    console.log(
      `[DEV EMAIL] Would notify ${to} — ${renterName} <${renterEmail}> is interested in "${listingTitle}":\n${message}`
    );
    return { skipped: true };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to,
      reply_to: replyTo,
      subject: `New enquiry about "${listingTitle}"`,
      html: `
        <p><strong>${escapeHtml(renterName)}</strong> (${escapeHtml(renterEmail)}) is interested in your
        studio listing "<strong>${escapeHtml(listingTitle)}</strong>" on Artist Studio Exchange.</p>
        <p style="white-space:pre-wrap;border-left:3px solid #ccc;padding-left:12px;margin:16px 0;color:#333;">${escapeHtml(
          message
        )}</p>
        <p>Just hit reply on this email to respond directly to them.</p>
      `,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend API error (${res.status}): ${body}`);
  }

  return res.json();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

module.exports = { sendEnquiryEmail };
