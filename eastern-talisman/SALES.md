# Digital edition checkout

For manual sales of the contemporary T-002 PDF, set `ARCHIVE_MANUAL_PAYPAL_EMAIL` to the seller's public PayPal email. This enables manual payment instructions and email delivery for that edition. Remove the variable to pause manual ordering. Verify a completed goods-and-services payment of USD 9.90 in the seller's PayPal activity, match the transaction to the edition and delivery email, then email the private PDF. Record the transaction ID and delivery so follow-up messages can be matched to the same order.

Automatic checkout requires `ARCHIVE_SALES_ENABLED=1` and a valid private sales catalogue. Keep historical editions in preview while reconciling their product records and verifying permission to sell each prepared edition.

For a seller-confirmed public PayPal.Me profile, set `ARCHIVE_T002_PAYMENT_LINK` to the profile URL. Both the recipient email and payment button will open the USD 9.90 link. A PayPal-hosted fixed-price product link is also supported. Confirm the recipient, commercial payment option and displayed price in PayPal before enabling a link.

The optional email listener at `/api/paypal/ipn` accepts live PayPal IPN for a completed commercial payment with item number `T-002`, quantity one, USD 9.90 and the configured PayPal recipient. PayPal.Me transfers without a product number stay on manual fulfillment. Configure PayPal to send these notifications only after confirming the merchant checkout supplies the required fields.

For delivery via Gmail, deploy `delivery/Code.gs` as an owner-run Apps Script web app accessible to PayPal's relay on this server. Keep the final PDF private in the seller's Drive. Set script properties `T002_PDF_ID` and `FULFILLMENT_SECRET` (a random 32-byte base64url secret). Configure `ARCHIVE_FULFILLMENT_URL` and the matching `ARCHIVE_FULFILLMENT_SECRET` in Render. Only the purchase email reported by PayPal receives a file. The mail service checks the file digest and keeps a durable per-transaction dispatch record. If a send result is ambiguous (`txn.<id>` remains `sending`), check the sending account for the transaction ID before setting `sent` or clearing the claim to retry. Quota failures before sending can retry safely. Keep buyer-facing manual delivery wording until a merchant notification and real mailbox delivery are confirmed.

## Deployment configuration

Set these only in the service's environment and secret files.

| Variable | Value |
| --- | --- |
| `ARCHIVE_PAYPAL_MODE` | `live` for the public site. `sandbox` is supported on localhost. |
| `ARCHIVE_PAYPAL_CLIENT_ID`, `ARCHIVE_PAYPAL_SECRET`, `ARCHIVE_PAYPAL_MERCHANT_ID` | Credentials and merchant ID from the matching PayPal environment. |
| `ARCHIVE_PUBLIC_ORIGIN` | The public HTTPS origin, without a path. Use the local origin for sandbox. |
| `ARCHIVE_ORDER_SECRET` | A permanent 32-byte random secret encoded as base64url. Preserve it across releases for access to existing orders. |
| `ARCHIVE_SALES_CONFIG` | Absolute path to the private JSON catalogue. |
| `ARCHIVE_BUCKET`, `ARCHIVE_S3_ENDPOINT`, `ARCHIVE_S3_KEY`, `ARCHIVE_S3_SECRET` | Private S3-compatible bucket, HTTPS endpoint, and read-only keys limited to `editions/`. |
| `ARCHIVE_S3_REGION` | Bucket region, or omit for Cloudflare R2 (`auto`). |

The catalogue is a JSON array. Each approved entry needs the original `id`, verified `nameEn`, `nameZh`, `descriptionEn` and `descriptionZh`, and a `sources` array of `{ volume, pdfPage, folio }` records. All new purchases are USD 9.90 per PDF. The server applies this price to every approved edition, including older records with per-item prices. Existing orders retain the amount recorded by PayPal. The contemporary Wellbeing Talisman uses `T-002` and its own private PDF. The historical entry `ET-002` has a separate sales record. Set `approved: true` after the edition clears review. Compute `pdfSha256` from the final file and store it in the bucket at `editions/<id>/<pdfSha256>.pdf`.

```sh
node -e 'const fs = require("node:fs"); console.log(require("node:crypto").createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("base64url"));' ET-001.pdf
node --test eastern-talisman/commerce.test.js
```

The automated tests simulate PayPal replies. Before accepting live orders, complete checkout with an actual PayPal sandbox buyer and verify the resulting PDF on the matching sandbox merchant. Buyers can reopen purchases through **Your orders** in the browser they used to pay. That browser's order cookies are valid for 30 days. Pausing new orders leaves existing orders accessible if the merchant configuration and purchased PDF versions remain available.
