import { createHmac } from "node:crypto";
import { makePaymentListener } from "./payment-notification.js";

export function configureDelivery(env, receiver, request = fetch) {
  const url = env.ARCHIVE_FULFILLMENT_URL;
  const key = env.ARCHIVE_FULFILLMENT_SECRET;
  if (!url && !key) return null;
  if (!receiver || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)
    || !/^[A-Za-z0-9_-]{43,128}$/.test(key ?? "")) throw new Error("Incomplete edition delivery configuration");

  async function fulfill(payment) {
    const payload = JSON.stringify({ ...payment, issued: Date.now() });
    const signature = createHmac("sha256", key).update(payload).digest("base64");
    const response = await request(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(25000),
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payload, signature }),
    });
    let receipt = response;
    if ([302, 303].includes(response.status)) {
      const target = new URL(response.headers.get("location"));
      if (target.origin !== "https://script.googleusercontent.com" || target.username || target.password) {
        throw new Error("Unrecognized delivery redirect");
      }
      receipt = await request(target, { redirect: "error", signal: AbortSignal.timeout(12000) });
    }
    if (!receipt.ok) throw new Error("Delivery service unavailable");
    const outcome = await receipt.json();
    if (outcome.ok !== true || outcome.transaction !== payment.transaction) throw new Error("Delivery not acknowledged");
  }
  return makePaymentListener({ receiver, verify: request, fulfill });
}
