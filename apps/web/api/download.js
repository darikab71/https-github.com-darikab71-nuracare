/**
 * NuraCare Version-Exact APK Download Redirector
 * Vercel Edge Function — /api/download
 *
 * Resolves the exact versioned APK asset from GitHub Releases (optionally by ?tag=vX.Y.Z).
 * Never silently falls back to an unrelated APK when a specific tag is requested or GitHub fails.
 */
export const config = { runtime: 'edge' };

const DEFAULT_REPO = 'darikab71/https-github.com-darikab71-nuracare';

export default async function handler(req) {
  const repo = process.env.GITHUB_RELEASE_REPO || DEFAULT_REPO;
  const url = new URL(req.url);
  const requestedTag = url.searchParams.get('tag');

  const headers = {
    'User-Agent': 'NuraCare-APK-Downloader',
    Accept: 'application/vnd.github.v3+json',
  };
  if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
    headers.Authorization = `token ${process.env.GITHUB_TOKEN || process.env.GH_TOKEN}`;
  }

  const endpoint = requestedTag
    ? `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(requestedTag)}`
    : `https://api.github.com/repos/${repo}/releases/latest`;

  try {
    const ghRes = await fetch(endpoint, { headers, cache: 'no-store' });
    if (!ghRes.ok) {
      return new Response(
        JSON.stringify({ error: 'Requested release APK could not be resolved' }),
        { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
      );
    }

    const release = await ghRes.json();
    if (release.draft || release.prerelease) {
      return new Response(
        JSON.stringify({ error: 'Release is not a stable production release' }),
        { status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
      );
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const versionedAsset = assets.find(
      (a) => a.name.toLowerCase().endsWith('.apk') && a.name.toLowerCase() !== 'nuracare.apk'
    );
    const apkAsset = versionedAsset || assets.find((a) => a.name.toLowerCase().endsWith('.apk'));

    if (!apkAsset?.browser_download_url) {
      return new Response(
        JSON.stringify({ error: 'No APK asset attached to this release' }),
        { status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
      );
    }

    return Response.redirect(apkAsset.browser_download_url, 302);
  } catch (err) {
    console.error('[Download API] GitHub release lookup failed:', err);
    return new Response(
      JSON.stringify({ error: 'APK download service temporarily unavailable' }),
      { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
    );
  }
}
