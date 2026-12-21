/**
 * Fetches Ballest Records data strictly from the app's own backend (/api/*),
 * which reads direct Steam Web API responses and collector/data/snapshot.json.
 * Zero requests are made to ballestrecords.com or public CORS proxies.
 */
export async function fetchBallestJson<T>(apiPath: string): Promise<T> {
  const res = await fetch(apiPath, {
    headers: { Accept: 'application/json' },
  });
  const ct = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (ct.includes('application/json')) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error || `HTTP ${res.status}`);
    }
    throw new Error(`HTTP ${res.status}`);
  }
  if (!ct.includes('application/json')) {
    throw new Error('Backend API did not return JSON. Ensure the Node/Express server is running.');
  }
  return (await res.json()) as T;
}
