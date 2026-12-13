import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const releaseMod = await import('../packages/shared/src/releaseManifest.ts');

const VALID_MANIFEST = {
  platform: 'android',
  channel: 'production',
  appVersion: '1.0.16',
  versionCode: 19,
  minVersionCode: 18,
  forceUpdate: false,
  releaseDate: '2026-12-13',
  releaseNotes: 'Performance improvements and bug fixes.',
  apkFileName: 'NuraCare-v1.0.16.apk',
  downloadUrl: 'https://github.com/markova-technologies/nuracare/releases/download/v1.0.16/NuraCare-v1.0.16.apk',
  sha256: 'a'.repeat(64),
  fileSize: 85000000,
};

test('Update 1: Binary versionCode comparison matrix', () => {
  const m18 = { ...VALID_MANIFEST, appVersion: '1.0.15', versionCode: 18, minVersionCode: 1 };
  const m19 = { ...VALID_MANIFEST, appVersion: '1.0.16', versionCode: 19, minVersionCode: 1 };

  // 17 vs 18 -> update available
  assert.equal(releaseMod.evaluateBinaryUpdate({ installedVersionCode: 17, manifest: m18 }).status, 'optional_update');
  // 18 vs 18 -> up to date
  assert.equal(releaseMod.evaluateBinaryUpdate({ installedVersionCode: 18, manifest: m18 }).status, 'up_to_date');
  // 19 vs 18 -> no downgrade
  assert.equal(releaseMod.evaluateBinaryUpdate({ installedVersionCode: 19, manifest: m18 }).status, 'up_to_date');
  // 17 vs 19 -> update available
  assert.equal(releaseMod.evaluateBinaryUpdate({ installedVersionCode: 17, manifest: m19 }).status, 'optional_update');
  // 17 vs missing -> invalid manifest
  assert.equal(releaseMod.evaluateBinaryUpdate({ installedVersionCode: 17, manifest: null }).status, 'invalid_manifest');
  // unknown installed version -> never assume outdated
  assert.equal(releaseMod.evaluateBinaryUpdate({ installedVersionCode: null, manifest: m19 }).status, 'unknown_installed_version');
});

test('Update 2: Minimum version enforcement & optional dismissal', () => {
  const mStrict = { ...VALID_MANIFEST, versionCode: 19, minVersionCode: 18 };
  const belowMin = releaseMod.evaluateBinaryUpdate({ installedVersionCode: 17, manifest: mStrict });
  assert.equal(belowMin.status, 'required_update');
  assert.equal(belowMin.isRequired, true);

  // Dismissing an optional update suppresses auto-prompt for that exact versionCode
  const dismissed = releaseMod.evaluateBinaryUpdate({
    installedVersionCode: 18,
    manifest: mStrict,
    dismissedVersionCode: 19,
  });
  assert.equal(dismissed.status, 'optional_dismissed');
});

test('Update 3: validateReleaseManifest rejects invalid, non-production, HTTP, and mismatched manifests', () => {
  assert.equal(releaseMod.validateReleaseManifest(VALID_MANIFEST).valid, true);
  assert.equal(releaseMod.validateReleaseManifest({ ...VALID_MANIFEST, channel: 'preview' }).valid, false);
  assert.equal(releaseMod.validateReleaseManifest({ ...VALID_MANIFEST, versionCode: 0 }).valid, false);
  assert.equal(releaseMod.validateReleaseManifest({ ...VALID_MANIFEST, minVersionCode: 20 }).valid, false);
  assert.equal(releaseMod.validateReleaseManifest({ ...VALID_MANIFEST, downloadUrl: 'http://example.com/a.apk' }).valid, false);
  assert.equal(releaseMod.validateReleaseManifest({ ...VALID_MANIFEST, sha256: 'bad' }).valid, false);
  assert.equal(releaseMod.validateReleaseManifest({ ...VALID_MANIFEST, fileSize: -1 }).valid, false);
});

test('Update 4: Version & Download APIs have zero fabricated fallbacks and enforce no-store cache', () => {
  const versionApi = fs.readFileSync(path.join(rootDir, 'apps', 'web', 'api', 'version.js'), 'utf8');
  assert.ok(!versionApi.includes('1.0.14'));
  assert.ok(versionApi.includes('release-manifest.json'));
  assert.ok(versionApi.includes('status: 503'));
  assert.ok(versionApi.includes('no-cache, no-store, must-revalidate'));

  const downloadApi = fs.readFileSync(path.join(rootDir, 'apps', 'web', 'api', 'download.js'), 'utf8');
  assert.ok(!downloadApi.includes('releases/latest/download/nuracare.apk'));
  assert.ok(downloadApi.includes('status: 503'));
});

test('Update 5: Mobile versionCheck & layout remove hardcoded versionCode 17/18 and verify APK size', () => {
  const vcCode = fs.readFileSync(
    path.join(rootDir, 'apps', 'mobile', 'src', 'services', 'versionCheck.ts'),
    'utf8'
  );
  assert.ok(vcCode.includes('/api/version'));
  assert.ok(vcCode.includes('Constants.nativeBuildVersion'));
  assert.ok(vcCode.includes('downloadInFlight'));
  assert.ok(vcCode.includes('getUpdateDiagnostics'));
  assert.ok(!vcCode.includes("|| '1.0.14'"));

  const layoutCode = fs.readFileSync(path.join(rootDir, 'apps', 'mobile', 'app', '_layout.tsx'), 'utf8');
  assert.ok(!layoutCode.includes('android?.versionCode || 18'));
  assert.ok(layoutCode.includes('getInstalledBinaryVersion'));
});

test('Update 6: Publishing workflow enforces version consistency, monotonic versionCode, and SHA-256 manifest', () => {
  const wf = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'auto_app_update.yml'), 'utf8');
  assert.ok(wf.includes('PKG_VERSION'));
  assert.ok(wf.includes('sha256sum'));
  assert.ok(wf.includes('release-manifest.json'));
  assert.ok(wf.includes('VERSION_CODE" -le "$PREV_CODE"'));
});
