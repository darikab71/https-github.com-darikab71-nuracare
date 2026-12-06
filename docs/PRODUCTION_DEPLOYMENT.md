# NuraCare Production Deployment Checklist

## 1. Required Database Migrations (Supabase)

Apply all SQL migrations in order (`supabase/schema.sql` plus `supabase/migrations/001` through `008_financial_ledger_and_security.sql`):

```bash
supabase db push
```

Verify post-migration:
- `public.financial_ledger` exists with `trg_prevent_ledger_mutation` trigger active.
- `public.subscription_plans` is seeded (`basic`, `plus`, `premium`).
- `wallet_accounts.nura_points` column default is `0`.
- `REVOKE ALL` / `GRANT EXECUTE ... TO service_role` applied to all `fn_*` financial procedures.

## 2. Environment Variables

### Vercel (`apps/web` Serverless API & Frontend)
```env
# Supabase
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>

# Chapa Payment Gateway
CHAPA_SECRET_KEY=<CHASECK_TEST-... or live key>
CHAPA_WEBHOOK_SECRET=<chapa-webhook-hmac-secret>
CHAPA_API_URL=https://api.chapa.co/v1
CHAPA_COMPLIANCE_APPROVED=false        # Set 'true' only after Chapa merchant approval
CHAPA_TRANSFERS_ENABLED=false          # Set 'true' only when Chapa outward transfers are enabled

# Security & Operations
NURACARE_ADMIN_SECRET=<strong-random-secret>
CRON_SECRET=<vercel-cron-secret>

# AI & Wearables (as configured)
GROQ_API_KEY=<groq-key>
FITBIT_CLIENT_ID=<google-oauth-client-id>
FITBIT_CLIENT_SECRET=<google-oauth-secret>
OURA_CLIENT_ID=<oura-client-id>
OURA_CLIENT_SECRET=<oura-secret>
```

### Mobile (`apps/mobile` / EAS Secrets)
```env
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
EXPO_PUBLIC_API_URL=https://nuracare.pro.et
```

## 3. Chapa Webhook Configuration

In the Chapa Merchant Dashboard:
- **Webhook URL:** `https://nuracare.pro.et/api/payment?action=chapa-webhook`
- **Webhook Secret:** Match `CHAPA_WEBHOOK_SECRET` configured in Vercel.
- Ensure `x-chapa-signature` / `chapa-signature` signing is enabled.

## 4. Build & Release Verification Steps

1. Run automated test suite from repository root:
   ```bash
   node --test tests/audit_verification.test.mjs tests/challenge_payment_system.test.mjs tests/financial_security_ledger.test.mjs
   ```
2. Build web application (`apps/web`):
   ```bash
   npm run build
   ```
3. Type-check and export mobile bundle (`apps/mobile`):
   ```bash
   npx tsc -p apps/mobile/tsconfig.json --noEmit
   npx expo export --platform android --output-dir .expo-export-check
   ```
4. Deploy web & serverless functions to Vercel (`apps/web/vercel.json` includes daily `/api/cron-sync` cron).
5. Trigger EAS Update (`publish-mobile-ota.yml`) or EAS production APK build (`eas.json` `production-apk` profile).
