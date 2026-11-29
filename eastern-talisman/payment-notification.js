// The destination is PayPal's live IPN verification service. Only a completed
// commercial payment for this edition can be handed to the delivery service.
const verificationUrl = "https://ipnpb.paypal.com/cgi-bin/webscr";
const commercialTypes = new Set(["web_accept", "express_checkout"]);
const transactionId = /^[A-Z0-9]{12,24}$/;
const mailbox = /^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export async function verifiedEditionPayment(raw, receiver, verify = fetch) {
  const fields = new URLSearchParams(raw.toString("utf8"));
  if (fields.has("test_ipn") || fields.has("cmd")) return null;
  for (const key of new Set(fields.keys())) {
    if (fields.getAll(key).length !== 1) return null;
  }
  if (fields.get("receiver_email")?.toLowerCase() !== receiver.toLowerCase()) return null;
  const status = fields.get("payment_status");
  const txn = fields.get("txn_id");
  if (!transactionId.test(txn ?? "")) return null;
  const parent = fields.get("parent_txn_id");
  const reversal = ["Refunded", "Reversed"].includes(status) && transactionId.test(parent ?? "");
  const payer = fields.get("payer_email") ?? "";
  const purchase = status === "Completed" && commercialTypes.has(fields.get("txn_type"))
    && fields.get("item_number") === "T-002" && fields.get("mc_currency") === "USD"
    && fields.get("mc_gross") === "9.90" && (!fields.has("quantity") || fields.get("quantity") === "1")
    && !parent && payer.length <= 254 && mailbox.test(payer);
  if (!purchase && !reversal) return null;

  const proof = await verify(verificationUrl, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Eastern-Talisman-Archive/IPN" },
    body: Buffer.concat([Buffer.from("cmd=_notify-validate&"), raw]),
  });
  if (!proof.ok) throw new Error("PayPal verification temporarily unavailable");
  const verdict = (await proof.text()).trim();
  if (verdict === "INVALID") return null;
  if (verdict !== "VERIFIED") throw new Error("Unrecognized PayPal verification response");
  return reversal ? { action: "revoke", transaction: parent }
    : { action: "deliver", transaction: txn, sku: "T-002", currency: "USD", price: "9.90", payer };
}

export function makePaymentListener({ receiver, fulfill, verify }) {
  return async (req, res) => {
    const reply = status => res.writeHead(status, { "cache-control": "no-store" }).end();
    if (req.method !== "POST") return reply(405);
    if (req.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") return reply(415);
    let size = 0;
    const chunks = [];
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 64 * 1024) { req.resume(); return reply(413); }
      chunks.push(chunk);
    }
    try {
      const payment = await verifiedEditionPayment(Buffer.concat(chunks), receiver, verify);
      if (payment) await fulfill(payment);
      return reply(200);
    } catch {
      // A non-success response requests a PayPal retry. Do not log buyer data.
      return reply(503);
    }
  };
}
