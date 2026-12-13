/**
 * NuraCare Authoritative Android Release & Version API
 * Vercel Edge Function — /api/version
 *
 * Resolves the latest non-draft, non-prerelease GitHub Release and its attached
 * `release-manifest.json` asset. Never fabricates a fallback version or points
 * a newer version to an older APK.
 */
export const config = { runtime: 'edge' };

const DEFAULT_REPO = 'darikab71/https-github.com-darikab71-nuracare';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Cache-Control',
};

const NO_CACHE_HEADERS = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: NO_CACHE_HEADERS,
    });
  }

  const repo = process.env.GITHUB_RELEASE_REPO || DEFAULT_REPO;
  const headers = {
    'User-Agent': 'NuraCare-Version-API',
    Accept: 'application/vnd.github.v3+json',
  };
  if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
    headers.Authorization = `token ${process.env.GITHUB_TOKEN || process.env.GH_TOKEN}`;
  }

  try {
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      cache: 'no-store',
    });

    if (!ghRes.ok) {
      return new Response(
        JSON.stringify({ error: 'Unable to resolve latest release from GitHub', status: ghRes.status }),
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    const release = await ghRes.json();
    if (release.draft || release.prerelease) {
      return new Response(
        JSON.stringify({ error: 'Latest GitHub release is not a stable production release' }),
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const manifestAsset = assets.find((a) => a.name === 'release-manifest.json');
    const tagName = release.tag_name || '';
    const cleanVersion = tagName.replace(/^v/i, '');

    const versionedApk = assets.find(
      (a) =>
        a.name.toLowerCase().endsWith('.apk') &&
        a.name.toLowerCase() !== 'nuracare.apk' &&
        (!cleanVersion || a.name.includes(cleanVersion))
    );
    const apkAsset = versionedApk || assets.find((a) => a.name.toLowerCase().endsWith('.apk'));

    if (!apkAsset?.browser_download_url) {
      return new Response(
        JSON.stringify({ error: 'Latest GitHub release has no attached APK asset' }),
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    if (manifestAsset?.browser_download_url) {
      const manifestRes = await fetch(manifestAsset.browser_download_url, {
        headers: { 'User-Agent': 'NuraCare-Version-API' },
        cache: 'no-store',
      });
      if (manifestRes.ok) {
        const manifest = await manifestRes.json();
        if (
          manifest &&
          typeof manifest.versionCode === 'number' &&
          manifest.versionCode > 0 &&
          manifest.appVersion === cleanVersion &&
          manifest.downloadUrl === apkAsset.browser_download_url
        ) {
          return new Response(JSON.stringify({ ...manifest, source: 'github-release-manifest' }), {
            status: 200,
            headers: NO_CACHE_HEADERS,
          });
        }
      }
    }

    // If a release predates release-manifest.json, we cannot invent a versionCode unless present in body/manifest
    return new Response(
      JSON.stringify({
        error: 'Latest GitHub release is missing a valid release-manifest.json',
        tag: tagName,
      }),
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    console.error('[Version API] Failed:', err);
    return new Response(JSON.stringify({ error: 'Version service temporarily unavailable' }), {
      status: 503,
      headers: NO_CACHE_HEADERS,
    });
  }
}
