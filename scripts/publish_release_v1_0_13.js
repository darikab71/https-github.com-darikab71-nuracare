/**
 * NuraCare v1.0.13 GitHub Release Publisher
 *
 * Usage:
 *   node scripts/publish_release_v1_0_13.js <APK_URL_OR_LOCAL_PATH>
 *
 * The first argument can be:
 *   - An EAS artifact URL (https://...)  → downloads the APK first
 *   - A local file path                  → copies it to workspace root
 *   - Omitted                            → expects NuraCare-v1.0.13.apk at repo root
 *
 * Sets GITHUB_TOKEN or GH_TOKEN env var, or relies on git credential manager.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { execSync } = require('child_process');

function getGitHubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim();
  try {
    const creds = execSync('git credential fill', {
      input: 'protocol=https\nhost=github.com\n',
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore']
    });
    const match = creds.match(/password=(.+)/);
    if (match && match[1]) return match[1].trim();
  } catch (e) {}
  return '';
}

const GITHUB_TOKEN = getGitHubToken();
const REPO = 'markova-technologies/nuracare';
const RELEASE_TAG = 'v1.0.13';
const RELEASE_NAME = 'NuraCare v1.0.13 — OTA-Enabled Release';
const APK_FILENAME = 'NuraCare-v1.0.13.apk';
const GENERIC_APK_FILENAME = 'nuracare.apk';

const RELEASE_BODY = `## NuraCare v1.0.13 — Self-Updating OTA Release 🚀

### What's New
- **Over-the-Air (OTA) Updates:** NuraCare now automatically receives JavaScript bundle updates via Expo EAS Update — no need to reinstall the app when non-native changes are pushed.
- **Chapa Payment Integration:** Full challenge entry and wallet deposit payment flow powered by Chapa (Ethiopian payment gateway).
- **UI Improvements:** Fixed contrast issues in InboxHub and ChallengesHub for better readability.
- **Health Profile Updates:** Manual OTA update check from the Profile screen.
- **EAS Update Infrastructure:** Production + Preview channels configured for staged rollouts.

### Download
- **Universal Android APK (Android 7.0+):** [\`${APK_FILENAME}\`](https://github.com/${REPO}/releases/download/${RELEASE_TAG}/${APK_FILENAME})
- **Quick download (always latest):** [\`nuracare.apk\`](https://github.com/${REPO}/releases/download/${RELEASE_TAG}/${GENERIC_APK_FILENAME})

### Notes
- Requires Android 7.0 (API 24) or higher
- Once installed, future compatible updates arrive automatically via OTA
- EAS Project: \`@darikab71/nuracare\` (ID: \`c8ef278f-9fa4-426b-b682-73785a5bea8d\`)
`;

function githubRequest(options, data) {
  return new Promise((resolve, reject) => {
    const defaultHeaders = {
      'User-Agent': 'NuraCare-Publisher',
      'Authorization': `token ${GITHUB_TOKEN}`,
      'Accept': 'application/vnd.github.v3+json'
    };
    const reqOptions = {
      ...options,
      headers: { ...defaultHeaders, ...(options.headers || {}) }
    };
    const req = https.request(reqOptions, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(body ? JSON.parse(body) : null); }
          catch { resolve(body); }
        } else {
          reject(new Error(`GitHub API Error: ${res.statusCode} - ${body}`));
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(typeof data === 'string' ? data : JSON.stringify(data));
    req.end();
  });
}

function uploadReleaseAsset(uploadUrl, filePath, fileName) {
  return new Promise((resolve, reject) => {
    const stats = fs.statSync(filePath);
    const cleanUploadUrl = uploadUrl.split('{')[0];
    const urlObj = new URL(`${cleanUploadUrl}?name=${encodeURIComponent(fileName)}`);
    console.log(`\nUploading ${fileName} (${(stats.size / 1024 / 1024).toFixed(1)} MB)...`);
    const req = https.request({
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: 'POST',
      headers: {
        'User-Agent': 'NuraCare-Publisher',
        'Authorization': `token ${GITHUB_TOKEN}`,
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': stats.size
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if (res.statusCode === 201) {
          console.log(`\n✅ Upload successful: ${fileName}`);
          resolve(JSON.parse(body));
        } else {
          reject(new Error(`Asset upload failed: HTTP ${res.statusCode} - ${body}`));
        }
      });
    });
    req.on('error', reject);
    const stream = fs.createReadStream(filePath);
    let uploaded = 0;
    stream.on('data', chunk => {
      uploaded += chunk.length;
      process.stdout.write(`\rUploading: ${Math.round((uploaded / stats.size) * 100)}% (${(uploaded / 1024 / 1024).toFixed(1)} / ${(stats.size / 1024 / 1024).toFixed(1)} MB)`);
    });
    stream.pipe(req);
  });
}

function downloadApkIfRemote(sourceUrl, destPath) {
  return new Promise((resolve, reject) => {
    console.log(`Downloading APK from: ${sourceUrl}`);
    const file = fs.createWriteStream(destPath);

    function makeReq(url) {
      const lib = url.startsWith('https') ? https : http;
      lib.get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          file.close();
          const f2 = fs.createWriteStream(destPath);
          return makeReqWithFile(res.headers.location, f2);
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode} while downloading APK from ${url}`));
        }
        const total = parseInt(res.headers['content-length'] || '0', 10);
        let downloaded = 0;
        res.on('data', chunk => {
          downloaded += chunk.length;
          if (total) process.stdout.write(`\rDownloading: ${Math.round((downloaded / total) * 100)}% (${(downloaded / 1024 / 1024).toFixed(1)} / ${(total / 1024 / 1024).toFixed(1)} MB)`);
        });
        res.pipe(file);
        file.on('finish', () => {
          file.close();
          console.log('\n✅ Downloaded to:', destPath);
          resolve();
        });
      }).on('error', err => {
        fs.unlink(destPath, () => {});
        reject(err);
      });
    }

    function makeReqWithFile(url, f) {
      const lib = url.startsWith('https') ? https : http;
      lib.get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          f.close();
          const f3 = fs.createWriteStream(destPath);
          return makeReqWithFile(res.headers.location, f3);
        }
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        const total = parseInt(res.headers['content-length'] || '0', 10);
        let downloaded = 0;
        res.on('data', chunk => {
          downloaded += chunk.length;
          if (total) process.stdout.write(`\rDownloading: ${Math.round((downloaded / total) * 100)}% (${(downloaded / 1024 / 1024).toFixed(1)} MB)`);
        });
        res.pipe(f);
        f.on('finish', () => { f.close(); console.log('\n✅ Downloaded.'); resolve(); });
      }).on('error', err => { fs.unlink(destPath, () => {}); reject(err); });
    }

    makeReq(sourceUrl);
  });
}

async function deleteAssetIfExists(releaseAssets, fileName) {
  const existing = releaseAssets && releaseAssets.find(a => a.name === fileName);
  if (existing) {
    console.log(`Removing old asset "${fileName}" (ID ${existing.id})...`);
    await githubRequest({
      hostname: 'api.github.com',
      path: `/repos/${REPO}/releases/assets/${existing.id}`,
      method: 'DELETE'
    });
    console.log('Done.');
  }
}

async function publish(inputApk) {
  if (!GITHUB_TOKEN) {
    throw new Error('No GitHub token found. Set GITHUB_TOKEN env var or configure git credentials.');
  }

  const rootDir = path.resolve(__dirname, '..');
  const targetApkPath = path.join(rootDir, APK_FILENAME);

  // 1. Obtain the APK locally
  if (inputApk && inputApk.startsWith('http')) {
    await downloadApkIfRemote(inputApk, targetApkPath);
  } else if (inputApk && fs.existsSync(inputApk)) {
    console.log(`Copying local APK: ${inputApk} → ${targetApkPath}`);
    fs.copyFileSync(inputApk, targetApkPath);
  } else if (!fs.existsSync(targetApkPath)) {
    // Try apps/web/public/nuracare.apk as fallback
    const publicApk = path.join(rootDir, 'apps', 'web', 'public', 'nuracare.apk');
    if (fs.existsSync(publicApk)) {
      console.log(`Using public APK: ${publicApk}`);
      fs.copyFileSync(publicApk, targetApkPath);
    } else {
      throw new Error(
        `APK not found at ${targetApkPath}.\n` +
        `Provide: node publish_release_v1_0_13.js <EAS_URL_or_local_path>`
      );
    }
  } else {
    console.log(`Using existing APK at: ${targetApkPath}`);
  }

  // 2. Get or create the release
  console.log(`\nLooking up GitHub Release ${RELEASE_TAG}...`);
  let release;
  try {
    release = await githubRequest({
      hostname: 'api.github.com',
      path: `/repos/${REPO}/releases/tags/${RELEASE_TAG}`,
      method: 'GET'
    });
    console.log(`Found existing release: ID ${release.id}`);
  } catch {
    console.log(`Creating new release ${RELEASE_TAG}...`);
    release = await githubRequest({
      hostname: 'api.github.com',
      path: `/repos/${REPO}/releases`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, {
      tag_name: RELEASE_TAG,
      target_commitish: 'main',
      name: RELEASE_NAME,
      body: RELEASE_BODY,
      draft: false,
      prerelease: false
    });
    console.log(`Created release: ID ${release.id}`);
  }

  // 3. Remove old assets with same names
  await deleteAssetIfExists(release.assets, APK_FILENAME);
  await deleteAssetIfExists(release.assets, GENERIC_APK_FILENAME);

  // 4. Upload versioned APK
  await uploadReleaseAsset(release.upload_url, targetApkPath, APK_FILENAME);

  // 5. Upload generic nuracare.apk (for /api/download endpoint fallback)
  await uploadReleaseAsset(release.upload_url, targetApkPath, GENERIC_APK_FILENAME);

  console.log('\n======================================================');
  console.log(`✅ NuraCare v1.0.13 APK published to GitHub Releases!`);
  console.log(`📦 Versioned: https://github.com/${REPO}/releases/download/${RELEASE_TAG}/${APK_FILENAME}`);
  console.log(`📦 Generic:   https://github.com/${REPO}/releases/download/${RELEASE_TAG}/${GENERIC_APK_FILENAME}`);
  console.log(`🌐 Site DL:   https://nuracare.pro.et/api/download`);
  console.log('======================================================\n');

  // Cleanup downloaded APK to avoid committing it
  if (inputApk && inputApk.startsWith('http') && fs.existsSync(targetApkPath)) {
    fs.unlinkSync(targetApkPath);
    console.log('Cleaned up local APK copy.');
  }
}

const arg = process.argv[2];
publish(arg).catch(err => {
  console.error('\n❌ Publish error:', err.message);
  process.exit(1);
});
