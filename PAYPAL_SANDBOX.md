# PayPal Sandbox Acceptance Test

Payment methods are intentionally absent from the homepage. They appear only after a candidate submits an application and receives a reference.

## Configure sandbox

1. Sign in to PayPal Developer Dashboard.
2. Create a Sandbox REST app under **Apps & Credentials**.
3. In **Testing Tools → Sandbox Accounts**, keep one Business account for the merchant and one Personal account for the test buyer.
4. Add the app's sandbox Client ID and Secret to `.env` as `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`.
5. Expose `POST /api/webhooks/paypal` through an HTTPS tunnel or staging URL.
6. Add that URL under the app's **Sandbox Webhooks** and subscribe at minimum to `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.PENDING`, and `PAYMENT.CAPTURE.DENIED`. Save its Webhook ID as `PAYPAL_WEBHOOK_ID`.
7. Keep `PAYPAL_ENV=sandbox`.

## Test flow

1. Submit a candidate application and save the `APP-YYYY-XXXXXXXXXX` reference.
2. Continue to payment. Confirm payment methods were not visible before this step.
3. Choose PayPal and sign in using the Personal sandbox buyer—not a real PayPal account.
4. Approve the payment.
5. Confirm the return page says payment is confirmed or processing.
6. Use Application Status with the reference and candidate email. Confirm payment becomes `paid` and application becomes `submitted` only after server capture/provider verification.
7. Repeat the webhook event. Confirm no duplicate state transition or audit side effect.
8. Test cancellation, denied/pending capture, wrong amount/currency, unknown order, malformed reference, and replayed event ID.

PayPal's webhook simulator validates listener handling but simulated messages are not real app transactions and cannot use PayPal's postback verification endpoint. Use a real sandbox buyer checkout for final end-to-end acceptance.

## Go live gate

- Complete sandbox success, cancellation, pending, denial, replay, and reconciliation tests.
- Create separate live app credentials and live webhook ID; never reuse sandbox secrets.
- Deploy with `NODE_ENV=production`, HTTPS, `PAYPAL_ENV=live`, production origin, durable database, centralized logs, alerting, and backups.
- Perform one controlled low-value live transaction, reconcile it in PayPal and the portal, then refund if business policy requires.

Binance Pay and Payoneer remain disabled until the client's merchant accounts, supported countries/currencies, callback specifications, and production credentials are approved. Do not collect bank numbers, card numbers, Payoneer credentials, or Binance credentials directly in this portal.
