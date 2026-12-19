import {
  fetchAllMaps,
  fetchCampaignDetail,
  fetchCampaigns,
  fetchCircuitBoard,
  fetchCreators,
  fetchDaily,
  fetchDailyStandings,
  fetchMapDetail,
  fetchOverview,
  fetchPlayerDetail,
  fetchPlayersIndex,
  fetchPrefabs,
  setHtmlFetcher,
} from '../server/ballestScraper';

const BALLEST_ORIGIN = 'https://ballestrecords.com';

const PUBLIC_CORS_PROXIES: Array<(targetUrl: string) => string> = [
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
];

let jsonBackendState: 'unknown' | 'available' | 'unavailable' = 'unknown';
let netlifyProxyState: 'unknown' | 'available' | 'unavailable' = 'unknown';

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml,*/*' },
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function isValidBallestHtml(text: string): boolean {
  return text.includes('__next_f') || text.includes('ballestrecords') || text.includes('<!DOCTYPE html');
}

async function fetchBallestHtmlInBrowser(path: string, fullUrl: string): Promise<string> {
  const targetUrl = fullUrl.startsWith('https://') ? fullUrl : `${BALLEST_ORIGIN}${path}`;

  // 1. Try direct fetch to https://ballestrecords.com first
  try {
    const direct = await fetchWithTimeout(targetUrl, 6000);
    if (direct.ok) {
      const text = await direct.text();
      if (isValidBallestHtml(text)) {
        return text;
      }
    }
  } catch {
    // Expected when browser CORS blocks direct access
  }

  // 2. Try same-origin Netlify Function proxy (reliable server-side fetch when deployed on Netlify)
  if (netlifyProxyState !== 'unavailable') {
    try {
      const fnUrl = `/.netlify/functions/proxy?path=${encodeURIComponent(path)}`;
      const res = await fetchWithTimeout(fnUrl, 12000);
      const ct = res.headers.get('content-type') || '';
      if (res.ok && !ct.includes('application/json')) {
        const text = await res.text();
        if (text.includes('__next_f')) {
          netlifyProxyState = 'available';
          return text;
        }
      }
      if (res.status === 404 || ct.includes('text/html')) {
        // Likely SPA fallback without Netlify Functions enabled
        netlifyProxyState = 'unavailable';
      }
    } catch {
      netlifyProxyState = 'unavailable';
    }
  }

  // 3. Fallback through public CORS proxies using full https://ballestrecords.com URL
  let lastError: unknown = null;
  for (const buildProxyUrl of PUBLIC_CORS_PROXIES) {
    try {
      const proxyUrl = buildProxyUrl(targetUrl);
      const res = await fetchWithTimeout(proxyUrl, 12000);
      if (!res.ok) {
        lastError = new Error(`Proxy HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      if (text.includes('__next_f')) {
        return text;
      }
      lastError = new Error('Proxy returned unexpected response');
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(
    `Unable to reach ${targetUrl} (${lastError instanceof Error ? lastError.message : 'CORS blocked'}).`
  );
}

setHtmlFetcher(fetchBallestHtmlInBrowser);

function parseRefresh(params: URLSearchParams): boolean {
  const v = params.get('refresh');
  return v === '1' || v === 'true';
}

async function resolveClientRoute(apiPath: string): Promise<unknown> {
  const url = new URL(apiPath, 'https://local.invalid');
  const pathname = url.pathname;
  const params = url.searchParams;
  const refresh = parseRefresh(params);

  if (pathname === '/api/overview') {
    return fetchOverview(refresh);
  }

  if (pathname === '/api/maps') {
    const all = await fetchAllMaps(refresh);
    const q = String(params.get('q') || '').trim().toLowerCase();
    const filter = String(params.get('filter') || 'all');
    const sort = String(params.get('sort') || 'plays');
    const limit = Math.min(200, Math.max(1, Number(params.get('limit') || 60)));
    const offset = Math.max(0, Number(params.get('offset') || 0));

    let items = all;
    if (q) {
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.creator.toLowerCase().includes(q) ||
          m.pfid.includes(q)
      );
    }

    if (filter === 'unbeaten') {
      items = items.filter((m) => m.authorBeaten === 0 && m.entryCount > 0);
    } else if (filter === 'tight') {
      items = items.filter((m) => m.gap13 !== null && m.gap13 > 0 && m.entryCount >= 5);
    } else if (filter === 'quiet') {
      items = items.filter((m) => m.entryCount > 0 && m.entryCount <= 10);
    }

    const sorted = [...items].sort((a, b) => {
      switch (sort) {
        case 'runs':
          return b.entryCount - a.entryCount;
        case 'newest':
          return b.created - a.created;
        case 'tight':
          return (a.gap13 ?? Number.MAX_SAFE_INTEGER) - (b.gap13 ?? Number.MAX_SAFE_INTEGER);
        case 'crowd':
          return (b.crowd ?? 0) - (a.crowd ?? 0);
        case 'plays':
        default:
          return b.sessions - a.sessions;
      }
    });

    return {
      total: sorted.length,
      totalCatalog: all.length,
      items: sorted.slice(offset, offset + limit),
    };
  }

  if (pathname.startsWith('/api/map/')) {
    const pfid = decodeURIComponent(pathname.slice('/api/map/'.length));
    return fetchMapDetail(pfid, refresh);
  }

  if (pathname === '/api/circuit') {
    const boardId = String(params.get('board') || 'OverallLeaderboard_EASeason2');
    return fetchCircuitBoard(boardId, refresh);
  }

  if (pathname === '/api/daily') {
    const date = params.get('date') || undefined;
    return fetchDaily(date, refresh);
  }

  if (pathname === '/api/daily/standings') {
    const data = await fetchDailyStandings(refresh);
    return { total: data.length, players: data };
  }

  if (pathname === '/api/players') {
    const data = await fetchPlayersIndex(refresh);
    const q = String(params.get('q') || '').trim().toLowerCase();
    const sort = String(params.get('sort') || 'wrAll');
    const limit = Math.min(200, Math.max(1, Number(params.get('limit') || 100)));
    const offset = Math.max(0, Number(params.get('offset') || 0));

    let list = data.players;
    if (q) {
      list = list.filter(
        (p) => p.persona.toLowerCase().includes(q) || p.steamId.includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      switch (sort) {
        case 'wrCircuit':
          return b.wrCircuit - a.wrCircuit || b.podiumCircuit - a.podiumCircuit;
        case 'wrWorkshop':
          return b.wrWorkshop - a.wrWorkshop || b.podiumWorkshop - a.podiumWorkshop;
        case 'podiumAll':
          return b.podiumAll - a.podiumAll || b.wrAll - a.wrAll;
        case 'top5All':
          return b.top5All - a.top5All || b.podiumAll - a.podiumAll;
        case 'mapsFinished':
          return b.mapsFinished - a.mapsFinished || b.wrAll - a.wrAll;
        case 'wrAll':
        default:
          return b.wrAll - a.wrAll || b.podiumAll - a.podiumAll;
      }
    });

    return {
      tracks: data.tracks,
      maps: data.maps,
      totalPlayers: data.totalPlayers,
      filteredTotal: sorted.length,
      players: sorted.slice(offset, offset + limit),
    };
  }

  if (pathname.startsWith('/api/player/')) {
    const steamId = decodeURIComponent(pathname.slice('/api/player/'.length));
    return fetchPlayerDetail(steamId, refresh);
  }

  if (pathname === '/api/campaigns') {
    const list = await fetchCampaigns(refresh);
    return { total: list.length, campaigns: list };
  }

  if (pathname.startsWith('/api/campaign/')) {
    const slug = decodeURIComponent(pathname.slice('/api/campaign/'.length));
    return fetchCampaignDetail(slug, refresh);
  }

  if (pathname === '/api/prefabs') {
    const items = await fetchPrefabs(refresh);
    return { total: items.length, items };
  }

  if (pathname === '/api/creators') {
    const all = await fetchCreators(refresh);
    const q = String(params.get('q') || '').trim().toLowerCase();
    const sort = String(params.get('sort') || 'maps');
    const limit = Math.min(200, Math.max(1, Number(params.get('limit') || 100)));

    let list = all;
    if (q) {
      list = list.filter(
        (c) => c.persona.toLowerCase().includes(q) || c.steamId.includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      switch (sort) {
        case 'plays':
          return b.totalPlays - a.totalPlays || b.mapsCount - a.mapsCount;
        case 'runs':
          return b.totalRuns - a.totalRuns || b.mapsCount - a.mapsCount;
        case 'newest':
          return b.newestCreated - a.newestCreated;
        case 'maps':
        default:
          return b.mapsCount - a.mapsCount || b.totalPlays - a.totalPlays;
      }
    });

    return {
      totalCreators: all.length,
      filteredTotal: sorted.length,
      creators: sorted.slice(0, limit),
    };
  }

  if (pathname === '/api/search') {
    const q = String(params.get('q') || '').trim().toLowerCase();
    if (!q || q.length < 2) {
      return { maps: [], players: [] };
    }
    const [maps, playersData] = await Promise.all([
      fetchAllMaps(false),
      fetchPlayersIndex(false),
    ]);
    const matchedMaps = maps
      .filter((m) => m.title.toLowerCase().includes(q) || m.creator.toLowerCase().includes(q) || m.pfid.includes(q))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 6);
    const matchedPlayers = playersData.players
      .filter((p) => p.persona.toLowerCase().includes(q) || p.steamId.includes(q))
      .sort((a, b) => b.wrAll - a.wrAll || b.mapsFinished - a.mapsFinished)
      .slice(0, 6);
    return { maps: matchedMaps, players: matchedPlayers };
  }

  throw new Error(`Unsupported endpoint: ${pathname}`);
}

/**
 * Fetches Ballest Records data:
 * - Uses same-origin /api/* JSON endpoint when backed by the Node/Express server (AI Studio preview & hosted server).
 * - Automatically falls back on static hosts (e.g. Netlify) to full https://ballestrecords.com URLs
 *   (direct fetch -> Netlify Function proxy -> public CORS proxies).
 */
export async function fetchBallestJson<T>(apiPath: string): Promise<T> {
  if (jsonBackendState !== 'unavailable') {
    try {
      const res = await fetch(apiPath);
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        jsonBackendState = 'available';
        return (await res.json()) as T;
      }
      if (res.status === 404 || ct.includes('text/html')) {
        // Static SPA host (e.g. Netlify /* /index.html 200) — switch cleanly to direct https://ballestrecords.com fetching
        jsonBackendState = 'unavailable';
      } else if (ct.includes('application/json')) {
        jsonBackendState = 'available';
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `HTTP ${res.status}`);
      } else if (jsonBackendState === 'available') {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      if (jsonBackendState === 'available') {
        throw err;
      }
      jsonBackendState = 'unavailable';
    }
  }

  return (await resolveClientRoute(apiPath)) as T;
}
