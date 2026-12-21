import type { WorkshopMapItem } from '../types/ballest.ts';

export const BALLEST_APP_ID = 3339810;
const STEAM_API_BASE = 'https://api.steampowered.com';
const WEEK_DAYS = 7;
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string, bypass = false): T | null {
  if (bypass) return null;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data as T;
  }
  return null;
}

function setCached<T>(key: string, data: T): T {
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, data });
  return data;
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
      author: medals.length > 0 ? medals[0] : null,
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
  const cached = getCached<SteamWorkshopCatalogueEntry[]>('steam:workshop', bypass);
  if (cached) return cached;

  const apiKey = getSteamApiKey();
  if (!apiKey) {
    throw new Error('STEAM_API_KEY is not configured on the server.');
  }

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

  return setCached('steam:workshop', maps);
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
  return setCached(cacheKey, ordered.length > 0 ? ordered : [collectionId]);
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

  const summaries = await resolveSteamSummaries([steamId]);
  if (summaries[steamId]) {
    return setCached(cacheKey, summaries[steamId]);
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
  return setCached(cacheKey, {
    steamId,
    persona: nameMatch?.[1]?.trim() || steamId,
    avatar: avatarMatch?.[1]?.trim() || null,
    profileUrl: `https://steamcommunity.com/profiles/${steamId}/`,
    source: 'steam-xml',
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
