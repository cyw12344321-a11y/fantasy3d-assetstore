import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import http from "node:http";
import test from "node:test";
import { configureCommerce, createCommerce } from "./commerce.js";
import { connectPayPal } from "./paypal.js";

const orderId = "5O190127TN364715T";
const captureId = "7TK53561YB803214S";
const merchantId = "TESTMERCHANT1";
const pdf = Buffer.from("%PDF-1.4\nMock delivery fixture.\n%%EOF\n");
const digest = createHash("sha256").update(pdf).digest("base64url");
const approved = {
  approved: true,
  id: "ET-001",
  nameEn: "Edition & Sample",
  nameZh: "测试商品",
  descriptionEn: "A sample <edition> for testing",
  descriptionZh: "用于测试商品页",
  currency: "USD",
  price: "9.50",
  pdfSha256: digest,
  sources: [{ volume: 1, pdfPage: 4, folio: "2b" }],
};
const unverified = { ...approved, id: "ET-026", approved: false };

async function serve(t, makeHandler) {
  let handler;
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res, new URL(req.url, "http://localhost"))).then(handled => {
      if (!handled) res.writeHead(404).end();
    }).catch(error => {
      res.writeHead(500).end(error.message);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { port } = server.address();
  const origin = "http://127.0.0.1:" + port;
  handler = makeHandler(origin);
  return { origin, request: (path, options) => fetch(origin + path, { redirect: "manual", ...options }) };
}

test("closed site lists no editions and rejects checkout", async t => {
  const { request } = await serve(t, () => createCommerce());
  assert.deepEqual(await (await request("/api/available-editions")).json(), { items: [] });
  assert.equal((await request("/api/checkout", { method: "POST" })).status, 503);
  assert.equal((await request("/editions/ET-001")).status, 404);
  assert.equal((await request("/download?token=" + orderId)).status, 404);
  await assert.rejects(configureCommerce({ ARCHIVE_SALES_ENABLED: "1" }));
  assert.throws(() => createCommerce({ entries: [{ ...approved, sources: [] }] }));
});

test("Wellbeing and ET-002 are distinct editions with the same price", async t => {
  const entries = [
    { ...approved, id: "T-002", nameEn: "Wellbeing Talisman", currency: "EUR" },
    { ...approved, id: "ET-002", nameEn: "Historical ET-002" },
  ];
  const { request } = await serve(t, origin => createCommerce({ origin, entries, enabled: true }));
  const expected = entries.map(({ id }) => ({ id, currency: "USD", price: "9.90" }));
  assert.deepEqual((await (await request("/api/available-editions")).json()).items, expected);
  for (const entry of entries) {
    const page = await (await request("/editions/" + entry.id)).text();
    assert.ok(page.includes("<h1>" + entry.nameEn + "</h1>"));
    assert.ok(page.includes('name="id" value="' + entry.id + '"'));
  }
});

test("manual T-002 orders use email delivery even with automatic checkout closed", async t => {
  const manual = await configureCommerce({}, { manualWellbeing: true });
  const { request } = await serve(t, () => manual);
  const response = await (await request("/api/available-editions")).json();
  assert.deepEqual(response.items, [{ id: "T-002", price: "9.90", currency: "USD", delivery: "manual-email" }]);
  const edition = await request("/editions/T-002");
  assert.equal(edition.status, 303);
  assert.equal(edition.headers.get("location"), "/designs/T-002#manual-order");
  assert.equal((await request("/editions/ET-002")).status, 404);
  assert.equal((await request("/api/checkout", { method: "POST" })).status, 503);
  assert.match(await (await request("/orders")).text(), /Manual order details/);
  assert.equal((await request("/download?token=" + orderId)).status, 404);
});

test("approved-only PayPal checkout, capture, and owner-only PDF", async t => {
  let order;
  let capture;
  let createCalls = 0;
  let captureCalls = 0;
  let captureTimeout = false;
  let availablePdf = pdf;
  let observedCreateId;
  let enabled = true;
  const provider = connectPayPal({
    mode: "sandbox", clientId: "test-app", secret: "test-secret",
    async fetchPayment(address, options) {
      const url = new URL(address);
      assert.equal(url.origin, "https://api-m.sandbox.paypal.com");
      if (url.pathname === "/v1/oauth2/token") {
        assert.equal(options.headers.authorization, "Basic " + Buffer.from("test-app:test-secret").toString("base64"));
        return Response.json({ access_token: "test-access-token", expires_in: 3600 });
      }
      assert.equal(options.headers.authorization, "Bearer test-access-token");
      if (url.pathname === "/v2/checkout/orders") {
        createCalls++;
        assert.equal(options.method, "POST");
        const requestId = options.headers["PayPal-Request-Id"];
        observedCreateId ??= requestId;
        assert.equal(requestId, observedCreateId);
        const payload = JSON.parse(options.body);
        assert.equal(payload.intent, "CAPTURE");
        assert.equal(payload.payment_source.paypal.experience_context.return_url, origin + "/order");
        assert.equal(payload.payment_source.paypal.experience_context.shipping_preference, "NO_SHIPPING");
        assert.deepEqual(payload.purchase_units[0].amount, { value: "9.90", currency_code: "USD" });
        order ??= {
          id: orderId,
          intent: "CAPTURE",
          status: "PAYER_ACTION_REQUIRED",
          purchase_units: [{ ...payload.purchase_units[0], payee: { merchant_id: merchantId } }],
        };
        return Response.json({
          id: orderId,
          links: [{ rel: "payer-action", href: "https://www.sandbox.paypal.com/checkoutnow?token=" + orderId }],
        });
      }
      if (url.pathname === "/v2/checkout/orders/" + orderId) return Response.json(order);
      if (url.pathname === "/v2/checkout/orders/" + orderId + "/capture") {
        captureCalls++;
        assert.equal(order.status, "APPROVED");
        assert.equal(options.headers["PayPal-Request-Id"], "capture-" + orderId);
        order.status = "COMPLETED";
        capture = { id: captureId, status: "COMPLETED", final_capture: true, amount: order.purchase_units[0].amount };
        order.purchase_units[0].payments = { captures: [structuredClone(capture)] };
        if (captureTimeout) throw new Error("Response lost after funds were captured");
        return Response.json(order);
      }
      if (url.pathname === "/v2/payments/captures/" + captureId) return Response.json(capture);
      throw new Error("Unexpected PayPal request");
    },
  });

  const { origin, request } = await serve(t, origin => {
    const settings = {
      origin, entries: [approved, unverified], provider, merchantId, orderSecret: "test-order-secret",
      async readPdf(key) {
        assert.equal(key, "editions/ET-001/" + digest + ".pdf");
        return availablePdf;
      },
    };
    const open = createCommerce({ ...settings, enabled: true });
    const closed = createCommerce(settings);
    return (req, res, url) => (enabled ? open : closed)(req, res, url);
  });

  assert.deepEqual(await (await request("/api/available-editions")).json(), {
    items: [{ id: "ET-001", currency: "USD", price: "9.90" }],
  });
  assert.equal((await request("/editions/ET-026")).status, 404);
  const listing = await (await request("/editions/ET-001")).text();
  assert.match(listing, /A sample &lt;edition&gt; for testing/);
  assert.match(listing, /USD 9\.90/);
  const attempt = /name="attempt" value="([A-Za-z0-9_-]{43})"/.exec(listing)[1];
  const create = (id, headers = { origin }) => request("/api/checkout", {
    method: "POST",
    headers,
    body: new URLSearchParams({ id, attempt, price: "0.01" }),
  });
  assert.equal((await create("ET-026")).status, 400);
  assert.equal((await create("ET-001", { origin: "https://other.example" })).status, 400);
  availablePdf = Buffer.from("%PDF-1.4\nWrong edition bytes.");
  assert.equal((await create("ET-001")).status, 503);
  assert.equal(createCalls, 0);
  availablePdf = pdf;

  const first = await create("ET-001");
  assert.equal(first.status, 303);
  assert.equal(first.headers.get("location"), "https://www.sandbox.paypal.com/checkoutnow?token=" + orderId);
  const setCookie = first.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly; SameSite=Lax/);
  assert.equal((await create("ET-001")).headers.get("set-cookie"), setCookie);
  const cookie = setCookie.split(";")[0];
  const orderPath = "/order?token=" + orderId;
  const downloadPath = "/download?token=" + orderId;
  const get = path => request(path, { headers: { cookie } });
  const confirm = requestOrigin => request(orderPath, { method: "POST", headers: { origin: requestOrigin, cookie } });
  assert.equal((await get(downloadPath)).status, 403);
  assert.equal((await get("/" + digest + ".pdf")).status, 404);
  assert.equal((await request(orderPath)).status, 404);
  order.status = "APPROVED";
  assert.match(await (await get(orderPath)).text(), /Confirm payment/);
  assert.equal((await confirm("https://other.example")).status, 403);
  assert.equal(captureCalls, 0);

  enabled = false;
  assert.equal((await create("ET-001")).status, 503);
  assert.deepEqual(await (await request("/api/available-editions")).json(), { items: [] });
  captureTimeout = true;
  assert.equal((await confirm(origin)).status, 303);
  assert.equal((await confirm(origin)).status, 303);
  assert.equal(captureCalls, 1);
  assert.match(await (await get(orderPath)).text(), /Download A4 PDF/);
  assert.match(await (await get("/orders")).text(), /PayPal order 5O190127TN364715T/);

  capture.status = "PENDING";
  assert.equal((await get(downloadPath)).status, 403);
  capture.status = "COMPLETED";
  capture.amount = { value: "1.00", currency_code: "USD" };
  assert.equal((await get(downloadPath)).status, 403);
  capture.amount = order.purchase_units[0].amount;
  assert.equal((await request(downloadPath)).status, 404);
  const downloaded = await get(downloadPath);
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("cache-control"), "no-store");
  assert.equal(downloaded.headers.get("content-disposition"), 'attachment; filename="ET-001.pdf"');
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), pdf);
  capture.status = "REFUNDED";
  assert.equal((await get(downloadPath)).status, 403);
});
