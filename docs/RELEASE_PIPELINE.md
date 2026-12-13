# NuraCare Release & Migration Pipeline

## 1. Supabase Migration Order
Apply migrations in strict timestamp order:
1. `supabase/schema.sql` (base tables)
2. `supabase/migrations/202612130001_community_media_and_realtime.sql` (community posts media columns, likes/comments triggers, groups, direct messages, `community-media` bucket)
3. `supabase/migrations/202612130002_challenges_verification_and_ledger.sql` (challenges, sessions, evidence, events, wallet & financial ledger, `challenge-evidence` private bucket, server-authoritative RPCs)
4. `supabase/migrations/202612130003_notifications_and_push_tokens.sql` (push tokens, preferences, notifications, deliveries, `mark_all_notifications_read` RPC)

Deploy Edge Function:
```bash
supabase functions deploy send-push-notification
```

## 2. Native Build vs. OTA Update Classification
- **Requires New Native Build (`eas-native.yml`):**
  - Adding/updating `expo-notifications`, `expo-image-picker`, `expo-video`, `expo-location`, `expo-haptics`
  - Changing `apps/mobile/app.json` plugins, permissions, `scheme`, or `runtimeVersion`
  - Changing `apps/mobile/eas.json` or Expo SDK version
- **Eligible for OTA Update (`eas-ota.yml`):**
  - TypeScript/React Native UI and business logic under `apps/mobile/app/**`, `apps/mobile/src/**`, `packages/shared/**`
  - Compatible image/font assets

## 3. Rollback Procedure
To roll back an OTA update on a channel:
```bash
cd apps/mobile
npx eas-cli update:republish --group <previous-good-group-id> --channel preview
```
