import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { connectPayPal } from "./paypal.js";

const catalogue = "/collection-preview.html";
const itemPattern = /^(?:ET-(?:00[1-9]|0[12][0-9]|030)|T-002)$/;
const orderPattern = /^[A-Z0-9]{17}$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const assetLimit = 16 * 1024 * 1024;
const sha256 = value => createHash("sha256").update(value).digest("base64url");
const editionPrice = "9.90";
const editionCurrency = "USD";
const noCache = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
})[char]);

function send(res, status, content, type, headers) {
  res.writeHead(status, { ...noCache, "content-type": type, ...headers });
  res.end(content);
  return true;
}

function json(res, status, data) {
  return send(res, status, JSON.stringify(data), "application/json; charset=utf-8");
}

function page(res, status, title, content) {
  return send(res, status, `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | Eastern Talisman Archive</title>
<link rel="stylesheet" href="/style.css"><style>button.cta{background:#24372d;color:#fffdf8;border:1px solid #9eaaa0;border-radius:5px;padding:12px 18px;cursor:pointer}a:focus-visible,button:focus-visible{outline:2px solid #e0bf88;outline-offset:4px}</style></head><body><main class="detail"><a href="${catalogue}">← Back to the archive</a>
<h1>${title}</h1>${content}</main></body></html>`, "text/html; charset=utf-8");
}

function redirect(res, location, cookie) {
  const headers = { location };
  if (cookie) headers["set-cookie"] = cookie;
  return send(res, 303, "", "text/plain; charset=utf-8", headers);
}

async function readForm(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 2048) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString());
}

function normalizeEntries(entries) {
  if (!Array.isArray(entries)) throw new Error("Missing sales catalogue");
  const approved = new Map();
  for (const entry of entries) {
    if (entry.approved !== true) continue;
    const texts = ["nameEn", "nameZh", "descriptionEn", "descriptionZh"];
    const validSources = Array.isArray(entry.sources) && entry.sources.length > 0
      && entry.sources.every(source => Number.isInteger(source.volume) && source.volume >= 1
        && source.volume <= 5 && Number.isInteger(source.pdfPage) && source.pdfPage > 0
        && typeof source.folio === "string" && source.folio.trim());
    if (!itemPattern.test(entry.id) || approved.has(entry.id) || !validSources
      || texts.some(key => typeof entry[key] !== "string" || !entry[key].trim())
      || entry.nameEn.length > 110 || typeof entry.pdfSha256 !== "string" || !tokenPattern.test(entry.pdfSha256)) {
      throw new Error("Invalid approved edition in sales catalogue");
    }
    approved.set(entry.id, {
      ...entry, price: editionPrice, currency: editionCurrency,
      amount: { value: editionPrice, currency_code: editionCurrency },
    });
  }
  return approved;
}

function matchingCapture(capture, amount) {
  return capture?.status === "COMPLETED" && capture.final_capture === true
    && capture.amount?.value === amount.value
    && capture.amount?.currency_code === amount.currency_code;
}

async function validCapture(provider, order, unit) {
  const captures = unit.payments?.captures;
  if (order.status !== "COMPLETED" || captures?.length !== 1) return false;
  const capture = captures[0];
  if (!orderPattern.test(capture.id) || !matchingCapture(capture, unit.amount)) return false;
  const current = await provider.getCapture(capture.id);
  return current?.id === capture.id && matchingCapture(current, unit.amount);
}

export function createCommerce({ origin, enabled = false, entries = [], provider, readPdf, orderSecret, merchantId, manualWellbeing = false } = {}) {
  const approved = normalizeEntries(entries);
  if (manualWellbeing) approved.delete("T-002");
  const secure = origin?.startsWith("https:");
  const cookiePrefix = secure ? "__Host-eta-" : "eta-";
  const getOrderCookie = (req, orderId) => {
    const key = cookiePrefix + orderId + "=";
    return req.headers.cookie?.split(";").map(cookie => cookie.trim())
      .find(cookie => cookie.startsWith(key))?.slice(key.length);
  };
  const makeProof = fields => createHmac("sha256", orderSecret).update(fields.join(":")).digest("base64url");

  async function loadPdf(id, digest) {
    const pdf = await readPdf(`editions/${id}/${digest}.pdf`);
    if (!pdf || pdf.length > assetLimit || pdf.subarray(0, 5).toString() !== "%PDF-" || sha256(pdf) !== digest) {
      return null;
    }
    return pdf;
  }

  async function ownedOrder(req, orderId) {
    if (!provider || !orderPattern.test(orderId)) return null;
    const owner = getOrderCookie(req, orderId);
    if (!tokenPattern.test(owner ?? "")) return null;
    const order = await provider.getOrder(orderId);
    if (order?.id !== orderId || order.intent !== "CAPTURE" || order.purchase_units?.length !== 1) return null;
    const unit = order.purchase_units[0];
    const [tag, id, digest, proof] = (unit.custom_id ?? "").split(".");
    if (tag !== "ETA1" || !itemPattern.test(id) || unit.reference_id !== id || !tokenPattern.test(digest)
      || (merchantId && merchantId !== unit.payee?.merchant_id)
      || proof !== makeProof([owner, id, digest, unit.amount?.value, unit.amount?.currency_code])) return null;
    return { order, unit, id, digest };
  }

  return async (req, res, url) => {
    const path = url.pathname;
    if (path === "/api/available-editions" && req.method === "GET") {
      const items = enabled ? Array.from(approved.values(), ({ id, price, currency }) => ({ id, price, currency })) : [];
      if (manualWellbeing) items.push({ id: "T-002", price: editionPrice, currency: editionCurrency, delivery: "manual-email" });
      return json(res, 200, { items });
    }
    if (path.startsWith("/editions/") && req.method === "GET") {
      if (manualWellbeing && path === "/editions/T-002") return redirect(res, "/designs/T-002#manual-order");
      const entry = enabled && approved.get(path.slice("/editions/".length));
      if (!entry) return page(res, 404, "Edition unavailable", "<p>This edition is not open for ordering.</p>");
      const sources = entry.sources.map(source => `<li>Volume ${source.volume} · PDF page ${source.pdfPage} · Folio ${escapeHtml(source.folio)}</li>`).join("");
      return page(res, 200, escapeHtml(entry.nameEn), `
<p>${escapeHtml(entry.nameZh)}</p><p>${escapeHtml(entry.descriptionEn)}</p><p lang="zh">${escapeHtml(entry.descriptionZh)}</p>
<h2>Archival sources</h2><ul>${sources}</ul>
<p>A4 printable PDF · digital download.</p><p>${escapeHtml(entry.currency + " " + entry.price)}</p>
<form method="post" action="/api/checkout"><input type="hidden" name="id" value="${entry.id}">
<input type="hidden" name="attempt" value="${randomBytes(32).toString("base64url")}">
<button class="cta">Continue to PayPal</button></form>`);
    }
    if (path === "/api/checkout" && req.method === "POST") {
      if (!enabled) return json(res, 503, { error: "Checkout is not open yet." });
      const form = req.headers.origin === origin ? await readForm(req) : null;
      const attempt = form?.get("attempt");
      const entry = approved.get(form?.get("id"));
      if (!entry || !tokenPattern.test(attempt ?? "")) {
        return page(res, 400, "Order unavailable", "<p>Please choose an available edition from the archive.</p>");
      }
      if (!await loadPdf(entry.id, entry.pdfSha256)) {
        return page(res, 503, "Edition temporarily unavailable", "<p>No payment was started. Please try again later.</p>");
      }
      const owner = makeProof([attempt, entry.id]);
      const proof = makeProof([owner, entry.id, entry.pdfSha256, entry.price, entry.currency]);
      const result = await provider.create({
        ...entry, origin,
        customId: ["ETA1", entry.id, entry.pdfSha256, proof].join("."),
        requestId: sha256(owner).slice(0, 36),
      });
      if (!orderPattern.test(result.orderId)) throw new Error("Invalid PayPal order");
      const cookie = `${cookiePrefix}${result.orderId}=${owner}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
      return redirect(res, result.approvalUrl, cookie);
    }

    if (path === "/orders" && req.method === "GET") {
      const orders = (req.headers.cookie ?? "").split(";").map(cookie => cookie.trim().split("=")[0])
        .filter(key => key.startsWith(cookiePrefix)).map(key => key.slice(cookiePrefix.length))
        .filter(orderId => orderPattern.test(orderId));
      const links = orders.map(orderId => `<li><a href="/order?token=${orderId}">PayPal order ${orderId}</a></li>`).join("");
      const browserOrders = links ? `<ul>${links}</ul>` : "<p>There are no recent automatic checkout orders in this browser.</p>";
      const manualHelp = manualWellbeing
        ? '<p>For a Wellbeing Talisman paid for manually, check your delivery email. For help, contact the seller with your PayPal transaction ID. <a href="/designs/T-002#manual-order">Manual order details</a></p>'
        : "";
      return page(res, 200, "Your orders", browserOrders + manualHelp);
    }
    if ((path !== "/order" && path !== "/download") || !["GET", "POST"].includes(req.method)
      || (path === "/download" && req.method !== "GET")) return false;

    if (req.method === "POST" && req.headers.origin !== origin) {
      return page(res, 403, "Order unavailable", "<p>Please open your order from this browser.</p>");
    }
    const orderId = url.searchParams.get("token") ?? "";
    const owned = await ownedOrder(req, orderId);
    if (!owned) return page(res, 404, "Order unavailable", '<p>Open the order in the browser used for checkout.</p><a href="/orders">Your orders</a>');
    const { order, unit, id, digest } = owned;
    if (path === "/download") {
      if (!await validCapture(provider, order, unit)) return page(res, 403, "Download unavailable", "<p>Payment has not cleared for this order.</p>");
      const pdf = await loadPdf(id, digest);
      if (!pdf) return page(res, 503, "Download temporarily unavailable", "<p>Please retry from your order page.</p>");
      return send(res, 200, pdf, "application/pdf", { "content-disposition": `attachment; filename="${id}.pdf"` });
    }

    if (req.method === "POST") {
      if (order.status === "APPROVED") {
        if (!await loadPdf(id, digest)) {
          return page(res, 503, "Edition temporarily unavailable", "<p>No payment was captured. Please try again later.</p>");
        }
        try {
          await provider.capture(orderId);
        } catch {
          const current = await ownedOrder(req, orderId);
          if (current?.order.status !== "COMPLETED") throw new Error("PayPal capture unavailable");
        }
      }
      return redirect(res, "/order?token=" + orderId);
    }
    if (await validCapture(provider, order, unit)) {
      return page(res, 200, "Your download is ready", `<p>Order ${orderId} · ${id}</p>
<a class="cta" href="/download?token=${orderId}">Download A4 PDF</a>`);
    }
    if (order.status === "APPROVED") {
      const price = escapeHtml(unit.amount.currency_code + " " + unit.amount.value);
      return page(res, 200, "Complete your order", `<p>${id} · ${price}</p>
<p>Confirm the PayPal payment to get your PDF.</p>
<form method="post" action="/order?token=${orderId}"><button class="cta">Confirm payment</button></form>`);
    }
    return page(res, 200, "Order status", `<p>Payment is not complete for order ${orderId}.</p>
<a href="/order?token=${orderId}">Check status</a>`);
  };
}

export async function configureCommerce(env, { manualWellbeing = false } = {}) {
  const mode = env.ARCHIVE_PAYPAL_MODE;
  if (!mode && env.ARCHIVE_SALES_ENABLED !== "1") return createCommerce({ manualWellbeing });
  const origin = new URL(env.ARCHIVE_PUBLIC_ORIGIN);
  const secureOrigin = origin.protocol === "https:";
  const localSandbox = mode === "sandbox" && ["localhost", "127.0.0.1"].includes(origin.hostname);
  const required = [
    "ARCHIVE_SALES_CONFIG", "ARCHIVE_PAYPAL_CLIENT_ID", "ARCHIVE_PAYPAL_SECRET", "ARCHIVE_PAYPAL_MERCHANT_ID",
    "ARCHIVE_ORDER_SECRET", "ARCHIVE_BUCKET", "ARCHIVE_S3_ENDPOINT", "ARCHIVE_S3_KEY", "ARCHIVE_S3_SECRET",
  ];
  if (!["sandbox", "live"].includes(mode) || (mode === "live" && !secureOrigin)
    || (mode === "sandbox" && !localSandbox) || origin.href !== origin.origin + "/"
    || origin.username || origin.password || required.some(key => !env[key])
    || !tokenPattern.test(env.ARCHIVE_ORDER_SECRET)
    || new URL(env.ARCHIVE_S3_ENDPOINT).protocol !== "https:") throw new Error("Invalid archive payment configuration");

  const entries = JSON.parse(await readFile(env.ARCHIVE_SALES_CONFIG, "utf8"));
  const s3 = new S3Client({
    region: env.ARCHIVE_S3_REGION || "auto",
    endpoint: env.ARCHIVE_S3_ENDPOINT,
    credentials: { accessKeyId: env.ARCHIVE_S3_KEY, secretAccessKey: env.ARCHIVE_S3_SECRET },
    forcePathStyle: true,
    maxAttempts: 2,
  });

  async function readPdf(key) {
    try {
      const file = await s3.send(new GetObjectCommand({ Bucket: env.ARCHIVE_BUCKET, Key: key }), {
        abortSignal: AbortSignal.timeout(12000),
      });
      if (file.ContentLength > assetLimit) {
        file.Body.destroy();
        return null;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of file.Body) {
        size += chunk.length;
        if (size > assetLimit) return null;
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      if (error.$metadata?.httpStatusCode === 404) return null;
      throw new Error("Private PDF delivery temporarily unavailable");
    }
  }

  return createCommerce({
    origin: origin.origin, enabled: env.ARCHIVE_SALES_ENABLED === "1", entries, readPdf, manualWellbeing,
    provider: connectPayPal({ mode, clientId: env.ARCHIVE_PAYPAL_CLIENT_ID, secret: env.ARCHIVE_PAYPAL_SECRET }),
    orderSecret: env.ARCHIVE_ORDER_SECRET, merchantId: env.ARCHIVE_PAYPAL_MERCHANT_ID,
  });
}
