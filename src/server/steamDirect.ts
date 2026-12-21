import type { WorkshopMapItem } from '../types/ballest.ts';

export const BALLEST_APP_ID = 3339810;
const STEAM_API_BASE = 'https://api.steampowered.com';
const WEEK_DAYS = 7;

// Tiered Steam cache policy: keep new-track discovery fresh (15m) and cap
// everything else at 2 hours so the server never floods Steam.
export const TTL_NEW_TRACKS_MS = 15 * 60 * 1000;
export const TTL_GENERAL_MS = 2 * 60 * 60 * 1000;
const COOLDOWN_NEW_TRACKS_MS = 5 * 60 * 1000;
const COOLDOWN_GENERAL_MS = 15 * 60 * 1000;

interface CacheEntry<T> {
  fetchedAt: number;
  expiresAt: number;
  data: T;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function getCached<T>(
  key: string,
  bypass = false,
  minCooldownMs = COOLDOWN_GENERAL_MS
): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  const now = Date.now();
  if (!bypass && hit.expiresAt > now) {
    return hit.data as T;
  }
  // Enforce a hard cooldown even when ?refresh=1 is requested.
  if (bypass && now - hit.fetchedAt < minCooldownMs) {
    return hit.data as T;
  }
  return null;
}

function getStale<T>(key: string): T | null {
  const hit = cache.get(key);
  return hit ? (hit.data as T) : null;
}

function setCached<T>(key: string, data: T, ttlMs = TTL_GENERAL_MS): T {
  const now = Date.now();
  cache.set(key, { fetchedAt: now, expiresAt: now + ttlMs, data });
  return data;
}

async function singleFlight<T>(
  key: string,
  loader: () => Promise<T>,
  fallbackToStale = true
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = loader()
    .catch((err) => {
      if (fallbackToStale) {
        const stale = getStale<T>(key);
        if (stale !== null) return stale;
      }
      throw err;
    })
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, promise);
  return promise;
}

function getSteamApiKey(): string | null {
  const key = process.env['STEAM_API_KEY']?.trim();
  return key || null;
}

export function hasSteamApiKey(): boolean {
  return Boolean(getSteamApiKey());
}

export interface SteamWorkshopCatalogueEntry extends WorkshopMapItem {
  medals: number[];
  board: string;
  subs: number;
  voteScore: number;
  version: string;
  fileSize: number;
}

export interface SteamPlayerSummary {
  steamId: string;
  persona: string;
  avatar: string | null;
  profileUrl: string;
  source: 'steam-web-api' | 'steam-xml';
}

interface QueryFilesItem {
  publishedfileid?: string;
  title?: string;
  metadata?: string;
  time_created?: number;
  creator?: string;
  preview_url?: string;
  lifetime_playtime_sessions?: number;
  lifetime_subscriptions?: number;
  playtime_stats?: { num_sessions?: number };
  vote_data?: { votes_up?: number; votes_down?: number; score?: number };
  hcontent_file?: string;
  file_size?: number;
}

function parseCatalogueMap(it: QueryFilesItem): SteamWorkshopCatalogueEntry | null {
  const pfid = it.publishedfileid;
  if (!pfid) return null;

  try {
    const parsed = JSON.parse(it.metadata || '{}') as {
      ballest?: {
        leaderboard_name_current?: string;
        medal_times_by_index?: Array<number | string>;
        level_display_name?: string;
        creator_name?: string;
      };
    };
    const b = parsed.ballest;
    if (!b?.leaderboard_name_current || !Array.isArray(b.medal_times_by_index)) {
      return null;
    }
    const medals = b.medal_times_by_index.map((t) => Number(t)).filter((n) => Number.isFinite(n));
    const votes = it.vote_data || {};
    return {
      pfid: String(pfid),
      title: it.title || b.level_display_name || String(pfid),
      creator: b.creator_name || '',
      cid: String(it.creator || ''),
      preview: it.preview_url || '',
      created: Number(it.time_created || 0),
      author: medals.length >= 4 ? medals[3] : medals.length > 0 ? medals[0] : null,
      entryCount: 0,
      sessions: Number(it.lifetime_playtime_sessions || 0),
      top3: [],
      gap13: null,
      crowd: null,
      authorBeaten: null,
      weekPlays: Number(it.playtime_stats?.num_sessions || 0),
      votesUp: Number(votes.votes_up || 0),
      votesDown: Number(votes.votes_down || 0),
      medals,
      board: b.leaderboard_name_current,
      subs: Number(it.lifetime_subscriptions || 0),
      voteScore: Number(votes.score || 0),
      version: String(it.hcontent_file || ''),
      fileSize: Number(it.file_size || 0),
    };
  } catch {
    return null;
  }
}

async function queryFilesPage(apiKey: string, cursor: string) {
  const params = new URLSearchParams({
    key: apiKey,
    appid: String(BALLEST_APP_ID),
    query_type: '1',
    numperpage: '100',
    cursor,
    return_metadata: '1',
    return_playtime_stats: String(WEEK_DAYS),
    return_vote_data: '1',
  });
  const res = await fetch(`${STEAM_API_BASE}/IPublishedFileService/QueryFiles/v1/?${params.toString()}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`Steam QueryFiles HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    response?: {
      total?: number;
      next_cursor?: string;
      publishedfiledetails?: QueryFilesItem[];
    };
  };
  return data.response || {};
}

/**
 * Recreates tools/campaign_common.py::workshop_catalogue directly against
 * Steam's IPublishedFileService/QueryFiles/v1/ Web API (requires STEAM_API_KEY).
 */
export async function fetchSteamWorkshopCatalogue(
  bypass = false,
): Promise<SteamWorkshopCatalogueEntry[]> {
  const cacheKey = 'steam:workshop';
  const cached = getCached<SteamWorkshopCatalogueEntry[]>(
    cacheKey,
    bypass,
    COOLDOWN_GENERAL_MS
  );
  if (cached) return cached;

  const apiKey = getSteamApiKey();
  if (!apiKey) {
    throw new Error('STEAM_API_KEY is not configured on the server.');
  }

  return singleFlight(cacheKey, async () => {
    const maps: SteamWorkshopCatalogueEntry[] = [];
    const seen = new Set<string>();
    let cursor = '*';
    let expectedTotal: number | null = null;

    for (let page = 0; page < 100; page++) {
      const resp = await queryFilesPage(apiKey, cursor);
      if (expectedTotal === null) {
        expectedTotal = Number(resp.total || 0);
      }
      const batch = resp.publishedfiledetails || [];
      for (const item of batch) {
        const pfid = item.publishedfileid;
        if (!pfid || seen.has(pfid)) continue;
        seen.add(pfid);
        const parsed = parseCatalogueMap(item);
        if (parsed) maps.push(parsed);
      }
      const nextCursor = resp.next_cursor;
      if (batch.length === 0 || !nextCursor || nextCursor === cursor || seen.size >= expectedTotal) {
        break;
      }
      cursor = nextCursor;
    }

    return setCached(cacheKey, maps, TTL_GENERAL_MS);
  });
}

/**
 * Recreates tools/workshop_maps.py::expand using GetCollectionDetails/v1/
 * (works with no Steam API key).
 */
export async function fetchSteamCollection(collectionId: string): Promise<string[]> {
  if (!/^\d{5,15}$/.test(collectionId)) {
    throw new Error('Invalid Workshop collection ID.');
  }
  const cacheKey = `steam:collection:${collectionId}`;
  const cached = getCached<string[]>(cacheKey);
  if (cached) return cached;

  return singleFlight(cacheKey, async () => {
    const body = new URLSearchParams({
      collectioncount: '1',
      'publishedfileids[0]': collectionId,
    });
    const res = await fetch(`${STEAM_API_BASE}/ISteamRemoteStorage/GetCollectionDetails/v1/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      throw new Error(`Steam GetCollectionDetails HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      response?: {
        collectiondetails?: Array<{
          children?: Array<{ publishedfileid?: string; sortorder?: number }>;
        }>;
      };
    };
    const children = data.response?.collectiondetails?.[0]?.children || [];
    const ordered = [...children]
      .sort((a, b) => Number(a.sortorder || 0) - Number(b.sortorder || 0))
      .map((c) => String(c.publishedfileid || ''))
      .filter((id) => /^\d{5,15}$/.test(id));
    return setCached(cacheKey, ordered.length > 0 ? ordered : [collectionId], TTL_GENERAL_MS);
  });
}

/**
 * Recreates tools/campaign_common.py::resolve_names via ISteamUser/GetPlayerSummaries/v2/
 * (100 SteamID64s per call).
 */
export async function resolveSteamSummaries(
  steamIds: string[],
): Promise<Record<string, SteamPlayerSummary>> {
  const apiKey = getSteamApiKey();
  const validIds = Array.from(new Set(steamIds.filter((id) => /^\d{17}$/.test(id))));
  const out: Record<string, SteamPlayerSummary> = {};
  if (!apiKey || validIds.length === 0) return out;

  for (let i = 0; i < validIds.length; i += 100) {
    const chunk = validIds.slice(i, i + 100);
    const params = new URLSearchParams({
      key: apiKey,
      steamids: chunk.join(','),
    });
    const res = await fetch(`${STEAM_API_BASE}/ISteamUser/GetPlayerSummaries/v2/?${params.toString()}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) continue;
    const data = (await res.json()) as {
      response?: {
        players?: Array<{
          steamid: string;
          personaname?: string;
          avatarmedium?: string;
          avatarfull?: string;
          profileurl?: string;
        }>;
      };
    };
    for (const p of data.response?.players || []) {
      out[p.steamid] = {
        steamId: p.steamid,
        persona: p.personaname || p.steamid,
        avatar: p.avatarmedium || p.avatarfull || null,
        profileUrl: p.profileurl || `https://steamcommunity.com/profiles/${p.steamid}/`,
        source: 'steam-web-api',
      };
    }
  }
  return out;
}

export async function fetchSteamPlayerSummary(steamId: string): Promise<SteamPlayerSummary> {
  if (!/^\d{17}$/.test(steamId)) {
    throw new Error('Invalid 64-bit Steam ID.');
  }
  const cacheKey = `steam:player:${steamId}`;
  const cached = getCached<SteamPlayerSummary>(cacheKey);
  if (cached) return cached;

  return singleFlight(cacheKey, async () => {
    const summaries = await resolveSteamSummaries([steamId]);
    if (summaries[steamId]) {
      return setCached(cacheKey, summaries[steamId], TTL_GENERAL_MS);
    }

    // Fallback to public Steam Community XML (no key required)
    const xmlRes = await fetch(`https://steamcommunity.com/profiles/${steamId}/?xml=1`, {
      headers: { 'User-Agent': 'BallestRecordsReader/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!xmlRes.ok) {
      throw new Error(`Steam profile HTTP ${xmlRes.status}`);
    }
    const xml = await xmlRes.text();
    const nameMatch = xml.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/);
    const avatarMatch = xml.match(/<avatarMedium><!\[CDATA\[([\s\S]*?)\]\]><\/avatarMedium>/);
    return setCached(
      cacheKey,
      {
        steamId,
        persona: nameMatch?.[1]?.trim() || steamId,
        avatar: avatarMatch?.[1]?.trim() || null,
        profileUrl: `https://steamcommunity.com/profiles/${steamId}/`,
        source: 'steam-xml',
      },
      TTL_GENERAL_MS
    );
  });
}

export async function resolveSteamVanityUrl(vanityName: string): Promise<string> {
  const apiKey = getSteamApiKey();
  if (!apiKey) {
    throw new Error('STEAM_API_KEY is not configured on the server.');
  }
  const clean = vanityName.trim();
  if (!clean || clean.length > 64) {
    throw new Error('Invalid vanity URL name.');
  }
  const params = new URLSearchParams({ key: apiKey, vanityurl: clean });
  const res = await fetch(`${STEAM_API_BASE}/ISteamUser/ResolveVanityURL/v1/?${params.toString()}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Steam ResolveVanityURL HTTP ${res.status}`);
  }
  const data = (await res.json()) as { response?: { success?: number; steamid?: string } };
  if (data.response?.success !== 1 || !data.response.steamid) {
    throw new Error(`No Steam profile found for vanity URL "${clean}".`);
  }
  return data.response.steamid;
}

export interface SteamPublishedFileDetail {
  publishedfileid?: string;
  result?: number;
  title?: string;
  description?: string;
  creator?: string;
  preview_url?: string;
  time_created?: number;
  subscriptions?: number;
  lifetime_subscriptions?: number;
  favorited?: number;
  views?: number;
  tags?: Array<{ tag?: string }>;
}

export interface SteamPublicCollection {
  collectionId: string;
  title: string;
  creatorId: string;
  creatorName: string;
  preview: string;
  mapIds: string[];
  maps: Array<{ pfid: string; title: string; preview: string }>;
}

function parseCreatorFromDescription(desc: string | undefined, fallback: string): string {
  if (!desc) return fallback;
  const m = desc.match(/Created by:\s*([^\r\n]+)/i);
  return m?.[1]?.trim() || fallback;
}

/**
 * Fetches live player count for App ID 3339810 directly from Steam (no API key required).
 */
export async function fetchSteamCurrentPlayers(): Promise<number> {
  const cacheKey = 'steam:currentPlayers';
  const cached = getCached<number>(cacheKey);
  if (cached !== null) return cached;
  return singleFlight(cacheKey, async () => {
    const res = await fetch(
      `${STEAM_API_BASE}/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${BALLEST_APP_ID}`,
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return getStale<number>(cacheKey) ?? 0;
    const data = (await res.json()) as { response?: { player_count?: number } };
    return setCached(cacheKey, Number(data.response?.player_count || 0), TTL_GENERAL_MS);
  });
}

/**
 * Fetches details for published Workshop item IDs via ISteamRemoteStorage/GetPublishedFileDetails/v1/
 * (no API key required).
 */
export async function fetchPublishedFileDetails(
  pfids: string[]
): Promise<SteamPublishedFileDetail[]> {
  const cleanIds = Array.from(new Set(pfids.filter((id) => /^\d{5,15}$/.test(id))));
  const out: SteamPublishedFileDetail[] = [];
  for (let i = 0; i < cleanIds.length; i += 50) {
    const chunk = cleanIds.slice(i, i + 50);
    const body = new URLSearchParams({ itemcount: String(chunk.length) });
    chunk.forEach((id, idx) => body.set(`publishedfileids[${idx}]`, id));
    const res = await fetch(`${STEAM_API_BASE}/ISteamRemoteStorage/GetPublishedFileDetails/v1/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) continue;
    const data = (await res.json()) as {
      response?: { publishedfiledetails?: SteamPublishedFileDetail[] };
    };
    for (const item of data.response?.publishedfiledetails || []) {
      if (item.publishedfileid && (!item.result || item.result === 1) && item.title) {
        out.push(item);
      }
    }
  }
  return out;
}

async function scrapeWorkshopBrowseIds(
  sort: 'trend' | 'mostrecent' | 'toprated',
  page: number,
  section: 'readytouseitems' | 'collections' = 'readytouseitems'
): Promise<string[]> {
  const params = new URLSearchParams({
    appid: String(BALLEST_APP_ID),
    browsesort: sort,
    actualsort: sort,
    section,
    numperpage: '30',
    p: String(page),
  });
  if (sort === 'trend') params.set('days', '7');
  if (section === 'collections') params.set('days', '-1');
  const res = await fetch(`https://steamcommunity.com/workshop/browse/?${params.toString()}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BallestReader/1.0)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const seen = new Set<string>();
  const matches = html.matchAll(/sharedfiles\/filedetails\/\?id=(\d{5,15})/g);
  for (const m of matches) {
    seen.add(m[1]);
  }
  return Array.from(seen);
}

function detailToWorkshopMapItem(it: SteamPublishedFileDetail): WorkshopMapItem {
  const pfid = String(it.publishedfileid || '');
  const creatorId = String(it.creator || '');
  const subs = Number(it.lifetime_subscriptions ?? it.subscriptions ?? 0);
  const views = Number(it.views ?? 0);
  return {
    pfid,
    title: it.title || pfid,
    creator: parseCreatorFromDescription(it.description, creatorId || 'Steam Creator'),
    cid: creatorId,
    preview: it.preview_url || '',
    created: Number(it.time_created || 0),
    author: null,
    entryCount: 0,
    sessions: Math.max(subs, views),
    top3: [],
    gap13: null,
    crowd: null,
    authorBeaten: null,
    weekPlays: subs,
    votesUp: Number(it.favorited || 0),
    votesDown: 0,
  };
}

/**
 * Zero-key direct Steam Workshop browser: discovers live Ballest maps from Steam Community
 * and enriches them with GetPublishedFileDetails/v1/ (no API key, no ballestrecords.com).
 */
export async function fetchSteamPublicWorkshopMaps(bypass = false): Promise<WorkshopMapItem[]> {
  const cacheKey = 'steam:publicWorkshop';
  const cached = getCached<WorkshopMapItem[]>(cacheKey, bypass, COOLDOWN_NEW_TRACKS_MS);
  if (cached) return cached;

  return singleFlight(cacheKey, async () => {
    const pageResults = await Promise.allSettled([
      scrapeWorkshopBrowseIds('trend', 1),
      scrapeWorkshopBrowseIds('mostrecent', 1),
      scrapeWorkshopBrowseIds('mostrecent', 2),
      scrapeWorkshopBrowseIds('toprated', 1),
    ]);

    const idSet = new Set<string>();
    for (const r of pageResults) {
      if (r.status === 'fulfilled') {
        for (const id of r.value) idSet.add(id);
      }
    }
    if (idSet.size === 0) return getStale<WorkshopMapItem[]>(cacheKey) ?? [];

    const details = await fetchPublishedFileDetails(Array.from(idSet));
    const items = details
      .filter((d) => {
        const tags = (d.tags || []).map((t) => (t.tag || '').toLowerCase());
        return tags.length === 0 || tags.includes('map');
      })
      .map(detailToWorkshopMapItem);

    return setCached(cacheKey, items, TTL_NEW_TRACKS_MS);
  });
}

export async function fetchSteamPublicMapDetail(pfid: string): Promise<SteamPublishedFileDetail | null> {
  if (!/^\d{5,15}$/.test(pfid)) return null;
  const cacheKey = `steam:publicMapDetail:${pfid}`;
  const cached = getCached<SteamPublishedFileDetail | null>(cacheKey);
  if (cached !== null) return cached;

  return singleFlight(cacheKey, async () => {
    const details = await fetchPublishedFileDetails([pfid]);
    const found = details[0] || null;
    if (found) {
      return setCached(cacheKey, found, TTL_GENERAL_MS);
    }
    return null;
  });
}

/**
 * Zero-key direct Steam Workshop collections loader (powers Campaigns directly from Steam).
 * Cached for up to 2 hours and fetched in small gentle batches.
 */
export async function fetchSteamPublicCollections(
  bypass = false
): Promise<SteamPublicCollection[]> {
  const cacheKey = 'steam:publicCollections';
  const cached = getCached<SteamPublicCollection[]>(cacheKey, bypass, COOLDOWN_GENERAL_MS);
  if (cached) return cached;

  return singleFlight(cacheKey, async () => {
    const colIds = await scrapeWorkshopBrowseIds('toprated', 1, 'collections');
    if (colIds.length === 0) return getStale<SteamPublicCollection[]>(cacheKey) ?? [];

    const colDetails = await fetchPublishedFileDetails(colIds.slice(0, 12));
    const childLists: Array<{ cd: SteamPublishedFileDetail; ids: string[] }> = [];
    for (let i = 0; i < colDetails.length; i += 3) {
      const batch = colDetails.slice(i, i + 3);
      const batchResults = await Promise.all(
        batch.map(async (cd) => {
          const id = String(cd.publishedfileid || '');
          const ids = await fetchSteamCollection(id).catch(() => []);
          return { cd, ids };
        })
      );
      childLists.push(...batchResults);
    }

    const allChildIds = Array.from(
      new Set(childLists.flatMap((c) => c.ids.slice(0, 20)))
    );
    const childDetails = await fetchPublishedFileDetails(allChildIds);
    const byId = new Map<string, SteamPublishedFileDetail>();
    for (const d of childDetails) {
      if (d.publishedfileid) byId.set(String(d.publishedfileid), d);
    }

    const out: SteamPublicCollection[] = childLists.map(({ cd, ids }) => {
      const maps = ids.map((mid) => {
        const md = byId.get(mid);
        return {
          pfid: mid,
          title: md?.title || `Map #${mid}`,
          preview: md?.preview_url || '',
        };
      });
      return {
        collectionId: String(cd.publishedfileid || ''),
        title: cd.title || 'Workshop Collection',
        creatorId: String(cd.creator || ''),
        creatorName: parseCreatorFromDescription(cd.description, String(cd.creator || 'Steam Creator')),
        preview: cd.preview_url || maps[0]?.preview || '',
        mapIds: ids,
        maps,
      };
    });

    return setCached(cacheKey, out, TTL_GENERAL_MS);
  });
}

