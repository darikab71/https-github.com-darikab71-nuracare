import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const identityMod = await import('../packages/shared/src/identityValidation.ts');

test('Identity 1: validatePersonalInfo enforces required name and optional field formats', () => {
  const valid = identityMod.validatePersonalInfo({
    name: 'Abebe Bikila',
    username: 'abebe_01',
    phoneNumber: '+251 911 123456',
    dateOfBirth: '1992-08-07',
    country: 'Ethiopia',
    city: 'Addis Ababa',
  });
  assert.equal(valid.valid, true);

  const optionalEmpty = identityMod.validatePersonalInfo({
    name: 'Sara T.',
    username: '',
    phoneNumber: '',
    dateOfBirth: '',
    country: '',
    city: '',
  });
  assert.equal(optionalEmpty.valid, true);

  const badUsername = identityMod.validatePersonalInfo({
    name: 'Sara T.',
    username: 'a!',
  });
  assert.equal(badUsername.valid, false);
  assert.ok(badUsername.errors.username);

  const futureDob = identityMod.validatePersonalInfo({
    name: 'Sara T.',
    dateOfBirth: '2099-01-01',
  });
  assert.equal(futureDob.valid, false);
  assert.ok(futureDob.errors.dateOfBirth);
});

test('Identity 2: validateEmailAddress & validatePasswordChange enforce rules', () => {
  assert.equal(identityMod.validateEmailAddress('user@nuracare.pro.et'), null);
  assert.ok(identityMod.validateEmailAddress('not-an-email'));

  assert.equal(identityMod.validatePasswordChange('StrongPass1', 'StrongPass1'), null);
  assert.ok(identityMod.validatePasswordChange('short', 'short'));
  assert.ok(identityMod.validatePasswordChange('StrongPass1', 'Different1'));
});

test('Identity 3: getAuthAccountSummary distinguishes guest, unverified, verified, and Google OAuth', () => {
  const guest = identityMod.getAuthAccountSummary({ id: 'guest_123', name: 'Guest' });
  assert.equal(guest.isGuest, true);
  assert.equal(guest.emailVerified, false);
  assert.equal(guest.canChangePassword, false);

  const unverified = identityMod.getAuthAccountSummary({
    id: 'uuid-1',
    email: 'a@example.com',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { full_name: 'Alem' },
  });
  assert.equal(unverified.isGuest, false);
  assert.equal(unverified.emailVerified, false);
  assert.equal(unverified.canChangePassword, true);
  assert.equal(unverified.fallbackName, 'Alem');

  const googleUser = identityMod.getAuthAccountSummary({
    id: 'uuid-2',
    email: 'g@example.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'google', providers: ['google'] },
    user_metadata: { name: 'Bikila' },
  });
  assert.equal(googleUser.emailVerified, true);
  assert.equal(googleUser.provider, 'google');
  assert.equal(googleUser.canChangePassword, false);
  assert.equal(googleUser.canChangeEmail, true);
});

test('Identity 4: SQL migration adds identity columns without duplicate email and enforces CI unique username + RLS', () => {
  const sql = fs.readFileSync(
    path.join(rootDir, 'supabase', 'migrations', '202612130004_user_identity_and_avatars.sql'),
    'utf8'
  );
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS username TEXT'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS phone_number TEXT'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS date_of_birth DATE'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS avatar_url TEXT'));
  assert.ok(!sql.includes('ADD COLUMN IF NOT EXISTS email'));
  assert.ok(sql.includes('idx_profiles_username_ci'));
  assert.ok(sql.includes('LOWER(username)'));
  assert.ok(sql.includes('is_username_available'));
  assert.ok(sql.includes('SET search_path = public'));
  assert.ok(sql.includes('profile-avatars'));
});

test('Identity 5: Mobile & Web profiles remove fabricated defaults, hardcoded Verified badge, and silent save failures', () => {
  const mobileProfile = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'app', 'profile.tsx'),
    'utf8'
  );
  assert.ok(!mobileProfile.includes('Hypertension Prevention'));
  assert.ok(!mobileProfile.includes('Magnesium Glycinate 400mg'));
  assert.ok(mobileProfile.includes('accountSummary.emailVerified'));

  const mobileStorage = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'src', 'storage', 'profileStorage.ts'),
    'utf8'
  );
  assert.ok(mobileStorage.includes('user_profile_${userId}'));

  const mobileCtx = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'src', 'context', 'ProfileContext.tsx'),
    'utf8'
  );
  assert.ok(mobileCtx.includes('23505'));
  assert.ok(mobileCtx.includes('throw new Error(msg)'));

  const webHook = fs.readFileSync(
    path.join(rootDir, 'apps', 'web', 'src', 'hooks', 'useSupabase.js'),
    'utf8'
  );
  assert.ok(webHook.includes('23505'));
  assert.ok(webHook.includes('throw new Error(msg)'));
});
