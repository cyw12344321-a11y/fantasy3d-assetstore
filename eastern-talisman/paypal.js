export function connectPayPal({ mode, clientId, secret, fetchPayment = fetch }) {
  const sandbox = mode === "sandbox";
  const apiHost = sandbox ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  const checkoutHost = sandbox ? "https://www.sandbox.paypal.com" : "https://www.paypal.com";
  let token;
  let expires = 0;

  async function accessToken() {
    if (token && expires > Date.now()) return token;
    const response = await fetchPayment(apiHost + "/v1/oauth2/token", {
      method: "POST",
      headers: {
        authorization: "Basic " + Buffer.from(clientId + ":" + secret).toString("base64"),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("PayPal authentication failed");
    const result = await response.json();
    token = result.access_token;
    expires = Date.now() + Math.max(0, result.expires_in - 60) * 1000;
    return token;
  }

  async function call(path, { body, requestId } = {}) {
    const headers = { authorization: "Bearer " + await accessToken() };
    if (requestId) headers["PayPal-Request-Id"] = requestId;
    if (body) {
      headers["content-type"] = "application/json";
      headers.prefer = "return=representation";
    }
    const response = await fetchPayment(apiHost + "/v2" + path, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("PayPal transaction request failed");
    return response.json();
  }

  return {
    async create({ id, nameEn, amount, customId, requestId, origin }) {
      const order = await call("/checkout/orders", {
        requestId,
        body: {
          intent: "CAPTURE",
          purchase_units: [{
            reference_id: id,
            description: nameEn,
            custom_id: customId,
            amount,
          }],
          payment_source: {
            paypal: {
              experience_context: {
                shipping_preference: "NO_SHIPPING",
                user_action: "CONTINUE",
                return_url: origin + "/order",
                cancel_url: origin + "/collection-preview.html",
              },
            },
          },
        },
      });
      const approval = order?.links?.find(link => link.rel === "payer-action" || link.rel === "approve");
      const url = new URL(approval?.href);
      if (url.origin !== checkoutHost || url.username || url.password) {
        throw new Error("Unexpected PayPal checkout destination");
      }
      return { orderId: order.id, approvalUrl: url.href };
    },
    getOrder: orderId => call("/checkout/orders/" + orderId),
    getCapture: captureId => call("/payments/captures/" + captureId),
    capture: orderId => call("/checkout/orders/" + orderId + "/capture", {
      body: {},
      requestId: "capture-" + orderId,
    }),
  };
}
