// An owner-deployed Apps Script web app. Only signed, verified purchase events arrive here.
const EDITION_SHA256 = "4442a0144a8dec5f147279c87a98bdf010a5b26d410b34c72b40b959264b2524";

function doPost(e) {
  const reply = result => ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  try {
    const { payload, signature } = JSON.parse(e.postData.contents);
    const config = PropertiesService.getScriptProperties();
    const key = config.getProperty("FULFILLMENT_SECRET");
    if (!key || typeof payload !== "string" || payload.length > 1600 || typeof signature !== "string") return reply({ ok: false });
    const signed = Utilities.base64Encode(Utilities.computeHmacSha256Signature(payload, key, Utilities.Charset.UTF_8));
    if (signed.length !== signature.length) return reply({ ok: false });
    let diff = 0;
    for (let i = 0; i < signed.length; i++) diff |= signed.charCodeAt(i) ^ signature.charCodeAt(i);
    if (diff !== 0) return reply({ ok: false });
    const order = JSON.parse(payload);
    if (!Number.isSafeInteger(order.issued) || Math.abs(Date.now() - order.issued) > 300000
      || !/^[A-Z0-9]{12,24}$/.test(order.transaction)) return reply({ ok: false });
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      processOrder(order, config);
    } finally {
      lock.releaseLock();
    }
    return reply({ ok: true, transaction: order.transaction });
  } catch {
    return reply({ ok: false });
  }
}

function processOrder(order, config) {
  const id = "txn." + order.transaction;
  const state = config.getProperty(id);
  if (order.action === "revoke") {
    config.setProperty(id, "revoked");
    return;
  }
  if (order.action !== "deliver" || order.sku !== "T-002" || order.currency !== "USD" || order.price !== "9.90"
    || typeof order.payer !== "string" || order.payer.length > 254
    || !/^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(order.payer)) throw new Error("Invalid order");
  if (state === "sent" || state === "revoked") return;
  if (state) throw new Error("Delivery needs reconciliation");
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error("Daily sending limit reached");
  const pdf = DriveApp.getFileById(config.getProperty("T002_PDF_ID")).getBlob();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pdf.getBytes())
    .map(byte => (byte & 255).toString(16).padStart(2, "0")).join("");
  if (digest !== EDITION_SHA256) throw new Error("Edition file mismatch");
  const message = {
    to: order.payer, name: "Eastern Talisman Archive",
    subject: "Your Wellbeing Talisman PDF · T-002 · " + order.transaction,
    body: "Thank you for your purchase. Your Wellbeing Talisman and printing guide are attached as one A4 PDF.\n\nEdition T-002 · USD 9.90\nPayPal transaction " + order.transaction + "\n\nEastern Talisman Archive",
    attachments: [pdf.setContentType("application/pdf").setName("T-002-Wellbeing-with-Guide.pdf")],
  };
  // A timeout after the send may mean the email was accepted. An operator can
  // reconcile the transaction in Sent before clearing an ambiguous claim.
  config.setProperty(id, "sending");
  MailApp.sendEmail(message);
  config.setProperty(id, "sent");
}
