/**
 * NuraCare Dynamic APK Download Redirector
 * Vercel Edge Function — /api/download
 *
 * Resolves the latest published APK from GitHub Releases, falling back to
 * the hosted /nuracare.apk file on the site if GitHub Releases is unavailable.
 */
export const config = { runtime: 'edge' };

const REPO = 'markova-technologies/nuracare';

export default async function handler(req) {
  const directLatestFallback = `https://github.com/${REPO}/releases/latest/download/nuracare.apk`;

  try {
    const headers = {
      'User-Agent': 'NuraCare-APK-Downloader',
      'Accept': 'application/vnd.github.v3+json',
    };
    if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
      headers['Authorization'] = `token ${process.env.GITHUB_TOKEN || process.env.GH_TOKEN}`;
    }

    const ghRes = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers,
    });

    if (ghRes.ok) {
      const release = await ghRes.json();
      const assets = release.assets || [];
      const versionedAsset = assets.find(
        (a) => a.name.toLowerCase().endsWith('.apk') && a.name.toLowerCase() !== 'nuracare.apk'
      );
      const apkAsset = versionedAsset || assets.find((a) => a.name.toLowerCase().endsWith('.apk'));
      if (apkAsset?.browser_download_url) {
        return Response.redirect(apkAsset.browser_download_url, 302);
      }
    }
  } catch (err) {
    console.error('[Download API] GitHub release lookup failed, using direct latest release fallback:', err);
  }

  return Response.redirect(directLatestFallback, 302);
}
