import assert from "node:assert/strict";
import { createHmac, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import test from "node:test";
import vm from "node:vm";
import { configureDelivery } from "./fulfillment.js";
import { wellbeingPaymentLink } from "./payment-link.js";
import { verifiedEditionPayment } from "./payment-notification.js";

const seller = "seller@example.com";
const payer = "buyer@example.org";
const txn = "8PK1234567890ABCD";
const form = { receiver_email: seller, payer_email: payer, txn_type: "web_accept", txn_id: txn,
  item_number: "T-002", quantity: "1", mc_gross: "9.90", mc_currency: "USD", payment_status: "Completed" };
const raw = (changes = {}) => Buffer.from(new URLSearchParams({ ...form, ...changes }).toString());

test("official seller links preserve fixed-price hosted links and append USD to PayPal.Me", () => {
  assert.equal(wellbeingPaymentLink(""), "");
  const hosted = "https://www.paypal.com/ncp/payment/DEMOABC123";
  assert.equal(wellbeingPaymentLink(hosted), hosted);
  assert.equal(wellbeingPaymentLink("https://paypal.me/DemoShop"), "https://www.paypal.com/paypalme/DemoShop/9.90USD");
  for (const bad of ["https://www.paypal.com/myaccount/transfer/homepage", "https://example.org/pay",
    "https://paypal.me/DemoShop/12GBP", "https://paypal.me/DemoShop?utm=a"]) {
    assert.throws(() => wellbeingPaymentLink(bad));
  }
});

test("only verified, completed commercial payments matching the edition, receiver and amount deliver", async () => {
  for (const fields of [{ payment_status: "Pending" }, { receiver_email: "other@example.com" }, { txn_type: "send_money" },
    { mc_gross: "1.00" }, { mc_currency: "AUD" }, { quantity: "2" }, { item_number: "ET-002" },
    { test_ipn: "1" }, { payer_email: "two@example.org,another@example.org" }]) {
    assert.equal(await verifiedEditionPayment(raw(fields), seller, () => assert.fail("Unexpected callback")), null);
  }
  const sample = raw({ memo: "café & art" });
  assert.equal(await verifiedEditionPayment(sample, seller, async () => new Response("INVALID")), null);
  await assert.rejects(verifiedEditionPayment(sample, seller, async () => new Response("", { status: 500 })));
  assert.equal((await verifiedEditionPayment(sample, seller, async (url, options) => {
    assert.equal(url, "https://ipnpb.paypal.com/cgi-bin/webscr");
    assert.deepEqual(options.body, Buffer.concat([Buffer.from("cmd=_notify-validate&"), sample]));
    return new Response("VERIFIED");
  })).payer, payer);
});

test("verified IPN reaches the signed mail service once, repeats and prior refunds suppress delivery", async () => {
  const key = "A".repeat(43);
  const props = new Map([["FULFILLMENT_SECRET", key], ["T002_PDF_ID", "fixture"]]);
  const sent = [];
  let quota = 1;
  const pdf = Buffer.from("%PDF-1.4 test");
  const digest = createHash("sha256").update(pdf).digest("hex");
  const file = { getBytes: () => pdf, setName() { return this; }, setContentType() { return this; } };
  const script = readFileSync(new URL("./delivery/Code.gs", import.meta.url), "utf8")
    .replace(/const EDITION_SHA256 = "[a-f0-9]{64}"/, "const EDITION_SHA256 = " + JSON.stringify(digest));
  const google = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: id => props.get(id), setProperty: (id, val) => props.set(id, val) }) },
    Utilities: { Charset: { UTF_8: "UTF-8" }, DigestAlgorithm: { SHA_256: "SHA256" },
      computeHmacSha256Signature: (data, secret) => createHmac("sha256", secret).update(data).digest(),
      base64Encode: bytes => bytes.toString("base64"), computeDigest: (_, bytes) => [...createHash("sha256").update(bytes).digest()] },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    MailApp: { getRemainingDailyQuota: () => quota, sendEmail: m => sent.push(m) },
    DriveApp: { getFileById: () => ({ getBlob: () => file }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: content => ({ setMimeType: () => content }) },
  });
  vm.runInContext(script, google);
  const url = "https://script.google.com/macros/s/demo/exec";
  let receipt;
  const endpoint = configureDelivery({ ARCHIVE_FULFILLMENT_URL: url, ARCHIVE_FULFILLMENT_SECRET: key }, seller,
    async (address, options) => {
      if (String(address).includes("ipnpb.paypal.com")) return new Response("VERIFIED");
      if (address === url) {
        assert.equal(options.redirect, "manual");
        receipt = google.doPost({ postData: { contents: options.body } });
        return new Response(null, { status: 302, headers: { location: "https://script.googleusercontent.com/macros/echo" } });
      }
      assert.equal(String(address), "https://script.googleusercontent.com/macros/echo");
      assert.equal(options.body, undefined);
      return Response.json(JSON.parse(receipt));
    });
  async function notify(fields = {}) {
    const req = Readable.from([raw(fields)]);
    Object.assign(req, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" } });
    const res = { writeHead(status) { this.status = status; return this; }, end() {} };
    await endpoint(req, res);
    return res.status;
  }
  assert.equal(JSON.parse(google.doPost({ postData: { contents: '{"payload":"{}","signature":"fake"}' } })).ok, false);
  quota = 0;
  assert.equal(await notify(), 503);
  assert.equal(sent.length, 0);
  quota = 1;
  assert.equal(await notify(), 200);
  assert.equal(await notify(), 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, payer);
  assert.equal(sent[0].attachments[0], file);
  const second = "A0000000000000002";
  assert.equal(await notify({ payment_status: "Refunded", txn_id: "R0000000000000001", parent_txn_id: second, mc_gross: "-9.90" }), 200);
  assert.equal(await notify({ txn_id: second }), 200);
  assert.equal(sent.length, 1);
});
