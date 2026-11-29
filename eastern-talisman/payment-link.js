// Use the link copied from the seller's PayPal account for this edition.
export function wellbeingPaymentLink(input) {
  if (!input) return "";
  const url = new URL(input);
  if (url.protocol === "https:" && !url.username && !url.password && !url.port && !url.search && !url.hash) {
    if (url.hostname === "www.paypal.com" && /^\/ncp\/payment\/[A-Z0-9]{8,32}$/.test(url.pathname)) {
      return url.href;
    }
    const prefix = url.hostname === "paypal.me" ? "/" : url.hostname === "www.paypal.com" ? "/paypalme/" : null;
    if (prefix && url.pathname.startsWith(prefix)) {
      const match = /^([a-z0-9]{1,20})(?:\/9\.90USD)?\/?$/i.exec(url.pathname.slice(prefix.length));
      if (match) return "https://www.paypal.com/paypalme/" + match[1] + "/9.90USD";
    }
  }
  throw new Error("Expected a verified PayPal.Me profile or hosted product payment link");
}
