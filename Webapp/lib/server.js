/*
 * Reads from the DeepWork API while a page renders on the server. API_URL can point at a private address
 * (the API on the same network); it falls back to the public NEXT_PUBLIC_API_URL.
 */
const BASE = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

/**
 * GET /api/public/<path>, cached for `revalidate` seconds. Resolves with null when the API cannot be reached, so a
 * page still renders (with the design's wording) while the API is down.
 */
export async function getPublic(path, revalidate = 30) {
  try {
    const res = await fetch(BASE + '/api/public' + path, {
      headers: { Accept: 'application/json' },
      next: { revalidate },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
