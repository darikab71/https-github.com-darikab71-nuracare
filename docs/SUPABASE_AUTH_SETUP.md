# Supabase & Google OAuth Configuration Guide

This document details the exact dashboard configuration and environment variables required for NuraCare mobile and web authentication.

> **Security Note:** Never commit real OAuth client secrets, Supabase service role keys, or `.env` files to Git.

---

## 1. Environment Variables

### Mobile (`apps/mobile/.env`)
```env
EXPO_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
```

### Web (`apps/web/.env`)
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
```

### Server / Edge Functions (Supabase Secrets / Vercel Env)
```env
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
EXPO_ACCESS_TOKEN=<optional-expo-push-access-token>
CRON_SECRET=<random-secret-for-cron-endpoints>
```

---

## 2. Google Cloud Console (OAuth 2.0)

1. Open **Google Cloud Console -> APIs & Services -> Credentials**.
2. Create (or reuse) an **OAuth 2.0 Client ID** of type **Web application** for Supabase Auth.
3. Under **Authorized redirect URIs**, add Supabase's callback URL:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
4. Under **Authorized JavaScript origins**, add your web production and local dev origins:
   - `https://<your-production-web-domain>`
   - `http://localhost:5173`
5. Copy the **Client ID** and **Client Secret** into Supabase.

---

## 3. Supabase Dashboard -> Authentication -> Providers -> Google

1. Enable the **Google** provider.
2. Paste the **Google Web Client ID** and **Google Client Secret**.
3. Leave **Skip nonce checks** disabled unless using native Google Sign-In SDK tokens directly.

---

## 4. Supabase Dashboard -> Authentication -> URL Configuration

Set **Site URL** to your production web URL:
- `https://<your-production-web-domain>`

Add all of the following to **Redirect URLs** (allowlist):
- **Production & Dev-Client Mobile Deep Link:**
  `nuracare://auth/callback`
- **Expo Go Development Callback (wildcard for local LAN IPs):**
  `exp://**`
- **Production Web Callback:**
  `https://<your-production-web-domain>/**`
- **Local Web Development:**
  `http://localhost:5173/**`
  `http://localhost:8081/**`

---

## 5. How the Mobile PKCE Flow Works

1. `apps/mobile/src/services/supabase/client.ts` configures `flowType: 'pkce'` with MMKV persistence (`mmkvStorageAdapter`).
2. `AuthContext.signInWithGoogle()` generates `redirectUrl = Linking.createURL('auth/callback')` (which resolves to `nuracare://auth/callback` in standalone/dev-client builds).
3. `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectUrl, skipBrowserRedirect: true } })` returns the Google OAuth URL.
4. `WebBrowser.openAuthSessionAsync(data.url, redirectUrl)` opens the system browser/Custom Tab.
5. On redirect back to `nuracare://auth/callback?code=...`, `AuthContext` extracts `code` (or `error` / `error_description`), calls `supabase.auth.exchangeCodeForSession(code)`, and waits for a confirmed session before updating `AuthContext` and navigating.
