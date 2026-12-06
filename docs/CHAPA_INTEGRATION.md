# Chapa Payment Gateway Integration Guide

## 1. Overview

NuraCare uses **Chapa** (`https://api.chapa.co/v1`) as the sole external payment gateway for all ETB transactions across Web (`apps/web`) and Mobile (`apps/mobile`), replacing legacy Stripe, simulated Telebirr, and mock CBE Birr endpoints. Chapa hosted checkout natively supports Telebirr, CBE Birr, local Ethiopian banks, and cards.

Serverless handler: `apps/web/api/payment.js`  
Mobile bridge: `apps/mobile/src/services/payment/paymentGateway.ts`

## 2. Supported Actions (`/api/payment?action=...`)

| Action | Method | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `challenge-checkout` | `POST` | Bearer JWT | 20/min | Creates `challenge_entry` order from DB `entry_fee` and returns Chapa `checkoutUrl`. |
| `wallet-deposit` | `POST` | Bearer JWT | 20/min | Creates `wallet_deposit` order (`10`–`100,000 ETB`) and returns `checkoutUrl`. |
| `join-from-wallet` | `POST` | Bearer JWT | 20/min | Deducts entry stake via `fn_pay_challenge_from_wallet`. |
| `chapa-checkout` | `POST` | Bearer JWT | 20/min | Subscription checkout (`plus` / `premium`) priced from `subscription_plans` table. |
| `challenge-payment-status` | `GET` | Bearer JWT (owner) | 60/min | Polls order status and settles pending orders via Chapa verify API. |
| `verify-challenge-payment` | `GET/POST` | Public callback -> Chapa verify | 60/min | Callback/redirect verification against `/v1/transaction/verify/{tx_ref}`. |
| `chapa-webhook` | `POST` | HMAC-SHA256 | 120/min | Timing-safe signature check, retry-safe event log, server verification & settlement. |
| `wallet-withdraw` | `POST` | Bearer JWT | 10/min | Reserves wallet funds (`fn_reserve_withdrawal`) and calls `POST /v1/transfers`. |
| `chapa-banks` | `GET` | Public | 60/min | Fetches supported Ethiopian payout banks via `GET /v1/banks`. |
| `capabilities` | `GET` | Public | 60/min | Exposes configured mode (`test`/`live`/`unconfigured`), compliance & transfer gates. |
| `prize-payout` / `settlement` | `POST` | `x-admin-secret` (timing-safe) | 20/min | Executes atomic `fn_settle_challenge`. |

## 3. Security Controls Enforced in `payment.js`

- **Compliance Gate (`checkComplianceGate`):** Rejects live keys (`!_TEST`) unless `CHAPA_COMPLIANCE_APPROVED=true` (returns `403`).
- **Open Redirect Protection (`sanitizeReturnUrl`):** Allows only whitelisted NuraCare HTTPS/localhost origins and mobile deep-link schemes (`nuracare://`, `exp://`).
- **Server-Authoritative Verification:** Always executes `GET /v1/transaction/verify/{tx_ref}` before crediting or activating memberships/subscriptions, checking `Math.abs(paid - order.amount) <= 0.01`, matching currency (`ETB`), and rejecting sandbox `mode === 'test'` payments when live compliance mode is enabled.
- **Webhook Replay & Retry Safety:** Verifies `x-chapa-signature` / `chapa-signature` using `crypto.timingSafeEqual`. `payment_webhook_events` only short-circuits retries when `status === 'processed'`; transient verification failures mark `'failed'` so Chapa retries can recover.
- **Transfers Feature Flag:** Outward withdrawals (`wallet-withdraw`) additionally require `CHAPA_TRANSFERS_ENABLED=true`.
