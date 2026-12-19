import type {
  CampaignDetailData,
  CampaignSummary,
  CircuitBoardData,
  CircuitPodiumCounts,
  CircuitSeasonTab,
  CircuitTopBar,
  CircuitTrackStrip,
  CreatorStat,
  DailyArchiveEntry,
  DailyChallengeData,
  DailyStandingPlayer,
  GlobalPlayerStat,
  LeaderboardRow,
  MapDetail,
  OverviewData,
  PlayerCampaignStanding,
  PlayerDetailData,
  PlayerMadeMap,
  PlayersIndexData,
  PrefabItem,
  WorkshopMapItem,
} from '../types/ballest.ts';

const BASE_URL = 'https://ballestrecords.com';
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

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
  cache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data,
  });
  return data;
}

export type HtmlFetcher = (path: string, fullUrl: string) => Promise<string>;

let customHtmlFetcher: HtmlFetcher | null = null;

export function setHtmlFetcher(fetcher: HtmlFetcher | null): void {
  customHtmlFetcher = fetcher;
}

async function fetchFlightChunks(path: string): Promise<{ html: string; lines: string[]; full: string }> {
  const url = `${BASE_URL}${path}`;
  let html: string;
  if (customHtmlFetcher) {
    html = await customHtmlFetcher(path, url);
  } else {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'BallestRecordsReader/1.0 (+https://ballestrecords.com/)',
        'Accept': 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status} fetching ${path}`);
    }
    html = await res.text();
  }
  const chunks: string[] = [];
  const regex = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      chunks.push(JSON.parse(`"${match[1]}"`) as string);
    } catch {
      // Skip malformed chunk
    }
  }
  const full = chunks.join('');
  return { html, lines: full.split('\n'), full };
}

/**
 * Extracts a balanced JSON object or array starting at the first '{' or '['
 * after `startIndex`.
 */
function extractJsonAt<T>(text: string, startIndex: number): T | null {
  let openIdx = -1;
  let openChar = '';
  let closeChar = '';
  for (let i = startIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{' || ch === '[') {
      openIdx = i;
      openChar = ch;
      closeChar = ch === '{' ? '}' : ']';
      break;
    }
    if (!/\s/.test(ch)) {
      return null;
    }
  }
  if (openIdx < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        const slice = text.slice(openIdx, i + 1);
        try {
          return JSON.parse(slice) as T;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function extractJsonAfterMarker<T>(text: string, marker: string, validate?: (val: T) => boolean): T | null {
  let pos = 0;
  while (pos < text.length) {
    const idx = text.indexOf(marker, pos);
    if (idx < 0) return null;
    const parsed = extractJsonAt<T>(text, idx + marker.length);
    if (parsed !== null && (!validate || validate(parsed))) {
      return parsed;
    }
    pos = idx + marker.length;
  }
  return null;
}

function extractLeaderboardRows(text: string): LeaderboardRow[] {
  const byRank = new Map<number, LeaderboardRow>();

  // 1. Check `"top":[{ who: LeaderboardRow }]`
  const topArr = extractJsonAfterMarker<Array<{ who?: LeaderboardRow }>>(
    text,
    '"top":',
    (arr) => Array.isArray(arr)
  );
  if (topArr) {
    for (const item of topArr) {
      if (item && item.who && typeof item.who.rank === 'number') {
        byRank.set(item.who.rank, item.who);
      }
    }
  }

  // 2. Check `"initial":[string | LeaderboardRow]`
  const initialArr = extractJsonAfterMarker<Array<string | LeaderboardRow>>(
    text,
    '"initial":',
    (arr) => Array.isArray(arr)
  );
  if (initialArr) {
    for (const item of initialArr) {
      if (item && typeof item === 'object' && typeof item.rank === 'number') {
        byRank.set(item.rank, item);
      }
    }
  }

  // 3. Fallback/also check `"rows":[LeaderboardRow]` (used by /daily)
  if (byRank.size === 0) {
    const rowsArr = extractJsonAfterMarker<LeaderboardRow[]>(
      text,
      '"rows":',
      (arr) => Array.isArray(arr) && (arr.length === 0 || typeof arr[0]?.rank === 'number')
    );
    if (rowsArr) {
      for (const item of rowsArr) {
        if (item && typeof item.rank === 'number') {
          byRank.set(item.rank, item);
        }
      }
    }
  }

  return [...byRank.values()].sort((a, b) => a.rank - b.rank);
}

/**
 * Walks an arbitrary Flight JSX tree to extract text or inspect elements.
 */
function extractFlightJsonNodes(lines: string[]): unknown[] {
  const parsed: unknown[] = [];
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const payload = line.slice(colon + 1).trim();
    if (!payload.startsWith('[') && !payload.startsWith('{')) continue;
    try {
      parsed.push(JSON.parse(payload));
    } catch {
      // Ignore non-JSON chunks
    }
  }
  return parsed;
}

function resolveAssetUrl(src: string | null | undefined): string {
  if (!src) return '';
  if (src.startsWith('http://') || src.startsWith('https://')) return src;
  if (src.startsWith('/')) return `${BASE_URL}${src}`;
  return `${BASE_URL}/${src}`;
}

function collectText(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) {
    if (node[0] === '$') {
      const props = node[3] as Record<string, unknown> | undefined;
      return props ? collectText(props.children) : '';
    }
    return node.map(collectText).join('');
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if ('children' in obj) return collectText(obj.children);
  }
  return '';
}

function findElements(node: unknown, predicate: (el: { tag: string; props: Record<string, unknown> }) => boolean, out: Array<{ tag: string; props: Record<string, unknown> }> = []): Array<{ tag: string; props: Record<string, unknown> }> {
  if (!node) return out;
  if (Array.isArray(node)) {
    if (node[0] === '$' && typeof node[1] === 'string') {
      const props = (node[3] && typeof node[3] === 'object' ? node[3] : {}) as Record<string, unknown>;
      const el = { tag: node[1], props };
      if (predicate(el)) out.push(el);
      if ('children' in props) findElements(props.children, predicate, out);
    } else {
      for (const item of node) findElements(item, predicate, out);
    }
  } else if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if ('children' in obj) findElements(obj.children, predicate, out);
  }
  return out;
}

function parseCampaignCardsFromNodes(nodes: unknown[]): CampaignSummary[] {
  const cards: CampaignSummary[] = [];
  const seen = new Set<string>();
  for (const root of nodes) {
    const anchors = findElements(root, (el) => typeof el.props.className === 'string' && el.props.className.includes('cban'));
    for (const a of anchors) {
      const href = String(a.props.href || '');
      const slug = href.replace(/^\/campaign\//, '').split('/')[0];
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);

      const imgs = findElements(a.props.children, (el) => el.tag === 'img').map((img) =>
        resolveAssetUrl(String(img.props.src || ''))
      );
      const eyebrowEl = findElements(a.props.children, (el) => typeof el.props.className === 'string' && el.props.className.includes('eyebrow'))[0];
      const titleEl = findElements(a.props.children, (el) => typeof el.props.className === 'string' && el.props.className.includes('cban-t'))[0];
      const byEl = findElements(a.props.children, (el) => typeof el.props.className === 'string' && el.props.className.includes('cban-by'))[0];
      const leadEl = findElements(a.props.children, (el) => typeof el.props.className === 'string' && el.props.className.includes('cban-lead'))[0];

      const eyebrow = eyebrowEl ? collectText(eyebrowEl.props.children) : '';
      const eyebrowParts = eyebrow.split('·').map((s) => s.trim());
      const mapCountText = eyebrowParts[1] || '';
      const playerCountText = eyebrowParts[2] || '';

      const leadText = leadEl ? collectText(leadEl.props.children).trim() : '';
      let leaderName: string | null = null;
      let leaderPointsText: string | null = null;
      const leadMatch = leadText.match(/^(.+?)\s+leads with\s+([\d,]+)\s+pts/i);
      if (leadMatch) {
        leaderName = leadMatch[1].trim();
        leaderPointsText = leadMatch[2].trim();
      }

      cards.push({
        slug,
        title: titleEl ? collectText(titleEl.props.children).trim() : slug,
        creator: byEl ? collectText(byEl.props.children).replace(/^by\s+/i, '').trim() : 'Unknown',
        mapCountText,
        playerCountText,
        leaderName,
        leaderPointsText,
        previews: imgs.filter(Boolean),
      });
    }
  }
  return cards;
}

export async function fetchAllMaps(refresh = false): Promise<WorkshopMapItem[]> {
  const cached = getCached<WorkshopMapItem[]>('maps', refresh);
  if (cached) return cached;

  const { full } = await fetchFlightChunks('/maps');
  const maps = extractJsonAfterMarker<WorkshopMapItem[]>(full, '"maps":');
  if (!maps || !Array.isArray(maps)) {
    throw new Error('Could not extract maps payload from ballestrecords.com/maps');
  }
  return setCached('maps', maps);
}

export async function fetchMapDetail(pfid: string, refresh = false): Promise<MapDetail> {
  if (!/^\d{5,15}$/.test(pfid)) {
    throw new Error('Invalid Workshop map ID');
  }
  const cacheKey = `map:${pfid}`;
  const cached = getCached<MapDetail>(cacheKey, refresh);
  if (cached) return cached;

  const { full, lines } = await fetchFlightChunks(`/map/${pfid}`);
  const nodes = extractFlightJsonNodes(lines);

  const metaObj = extractJsonAfterMarker<{
    pfid: string;
    title: string;
    creator: string;
    record: number;
    medals: number[];
  }>(full, '"m":', (val) => typeof val === 'object' && val !== null && 'pfid' in val);

  const rows = extractLeaderboardRows(full);
  const lead = extractJsonAfterMarker<number>(full, '"lead":', (val) => typeof val === 'number');

  let preview = '';
  let creatorId: string | null = null;
  let runs: string | null = null;
  let plays: string | null = null;
  let published: string | null = null;
  let title = metaObj?.title || `Map ${pfid}`;
  let creator = metaObj?.creator || 'Unknown';

  for (const root of nodes) {
    const phTitle = findElements(root, (el) => el.props.className === 'ph-title')[0];
    if (phTitle && !metaObj?.title) {
      title = collectText(phTitle.props.children).trim() || title;
    }
    const mpImg = findElements(root, (el) => typeof el.props.className === 'string' && el.props.className.includes('mp-img'))[0];
    if (mpImg && mpImg.props.src) {
      preview = resolveAssetUrl(String(mpImg.props.src));
    }
    const byLink = findElements(root, (el) => typeof el.props.href === 'string' && String(el.props.href).startsWith('/player/'))[0];
    if (byLink) {
      const m = String(byLink.props.href).match(/\/player\/(\d+)/);
      if (m) creatorId = m[1];
      if (!metaObj?.creator) creator = collectText(byLink.props.children).trim() || creator;
    }
    const facts = findElements(root, (el) => el.props.className === 'mp-facts')[0];
    if (facts) {
      const divs = findElements(facts.props.children, (el) => el.tag === 'div');
      for (const div of divs) {
        const dt = findElements(div.props.children, (el) => el.tag === 'dt')[0];
        const dd = findElements(div.props.children, (el) => el.tag === 'dd')[0];
        if (!dt || !dd) continue;
        const label = collectText(dt.props.children).trim().toLowerCase();
        const val = collectText(dd.props.children).trim();
        if (label === 'runs') runs = val;
        else if (label === 'plays') plays = val;
        else if (label === 'published') published = val;
      }
    }
  }

  const detail: MapDetail = {
    pfid,
    title,
    creator,
    creatorId,
    preview,
    record: metaObj?.record ?? lead ?? null,
    medals: metaObj?.medals ?? null,
    runs,
    plays,
    published,
    steamWorkshopUrl: `https://steamcommunity.com/sharedfiles/filedetails/?id=${pfid}`,
    rows,
  };
  return setCached(cacheKey, detail);
}

export async function fetchPlayersIndex(refresh = false): Promise<PlayersIndexData> {
  const cached = getCached<PlayersIndexData>('players', refresh);
  if (cached) return cached;

  const { full } = await fetchFlightChunks('/players');
  const raw = extractJsonAfterMarker<{
    tracks: number;
    maps: number;
    players: [string, string, number, number, number, number, number, number, number][];
  }>(full, '"standings":');

  if (!raw || !Array.isArray(raw.players)) {
    throw new Error('Could not parse players standings from ballestrecords.com/players');
  }

  const players: GlobalPlayerStat[] = raw.players.map((p) => {
    const [steamId, persona, wrC, wrW, podC, podW, t5C, t5W, finished] = p;
    return {
      steamId,
      persona,
      wrCircuit: wrC,
      wrWorkshop: wrW,
      wrAll: wrC + wrW,
      podiumCircuit: podC,
      podiumWorkshop: podW,
      podiumAll: podC + podW,
      top5Circuit: t5C,
      top5Workshop: t5W,
      top5All: t5C + t5W,
      mapsFinished: finished,
    };
  });

  return setCached('players', {
    tracks: raw.tracks,
    maps: raw.maps,
    totalPlayers: players.length,
    players,
  });
}

export async function fetchPlayerDetail(steamId: string, refresh = false): Promise<PlayerDetailData> {
  if (!/^\d{17}$/.test(steamId)) {
    throw new Error('Invalid Steam ID');
  }
  const cacheKey = `player:${steamId}`;
  const cached = getCached<PlayerDetailData>(cacheKey, refresh);
  if (cached) return cached;

  const [{ full, lines }, dailyTabRes, playersIndex, dailyStandings, allMaps] = await Promise.all([
    fetchFlightChunks(`/player/${steamId}`),
    fetchFlightChunks(`/player/${steamId}/daily`).catch(() => null),
    fetchPlayersIndex(false).catch(() => null),
    fetchDailyStandings(false).catch(() => null),
    fetchAllMaps(false).catch(() => []),
  ]);
  const nodes = extractFlightJsonNodes(lines);

  const rec = extractJsonAfterMarker<{
    id: string;
    profileUrl: string;
    allSeasons: { rank: number; score: number } | null;
    medals: { gold: number; silver: number; bronze: number };
    holds?: number;
    run: number;
    tracks: number;
    seasons: PlayerDetailData['seasons'];
    made?: Array<{
      name?: string;
      display?: string;
      preview?: string;
      author?: number | null;
      runs?: number;
      subs?: number;
      beaten?: number;
      record?: {
        score?: number;
        who?: { steamId?: string; persona?: string } | null;
      } | null;
    }>;
    workshop?: {
      mapsOnWorkshop?: number;
      mapsFinished?: number;
      podiums?: number;
      near?: number;
      medals?: {
        wr?: number;
        author?: number;
        gold?: number;
        silver?: number;
        bronze?: number;
        none?: number;
      };
      finishes?: Array<{
        pfid: string;
        display: string;
        creator?: string;
        preview?: string;
        created?: number;
        rank: number;
        score: number;
        gap?: number;
        field: number;
        medal?: string;
        earned?: string | null;
        holder?: { steamId?: string; persona?: string } | null;
      }>;
    };
  }>(full, '"rec":', (val) => typeof val === 'object' && val !== null && 'id' in val);

  const globalStats = playersIndex?.players.find((p) => p.steamId === steamId) ?? null;
  const dailySummary = dailyStandings?.find((p) => p.steamId === steamId) ?? null;

  let persona = globalStats?.persona || steamId;
  let avatar: string | null = dailySummary?.avatar || null;
  const whoObj = extractJsonAfterMarker<{ steamId: string; persona: string; avatar: string | null }>(
    full,
    '"who":',
    (val) => typeof val === 'object' && val !== null && 'steamId' in val
  );
  if (whoObj) {
    persona = whoObj.persona || persona;
    avatar = whoObj.avatar || avatar;
  } else {
    for (const root of nodes) {
      const phTitle = findElements(root, (el) => el.props.className === 'ph-title')[0];
      if (phTitle) {
        const text = collectText(phTitle.props.children).trim();
        if (text) persona = text;
      }
    }
  }

  const mapByPfid = new Map(allMaps.map((m) => [m.pfid, m]));
  const workshop = (rec?.workshop?.finishes || []).map((f) => {
    const catalogMap = mapByPfid.get(f.pfid);
    const gap = typeof f.gap === 'number' ? f.gap : 0;
    return {
      pfid: f.pfid,
      title: f.display,
      creator: f.creator || catalogMap?.creator || 'Unknown',
      preview: resolveAssetUrl(f.preview || catalogMap?.preview || ''),
      created: f.created ?? catalogMap?.created ?? 0,
      rank: f.rank,
      score: f.score,
      lead: f.score - gap,
      gap,
      field: f.field,
      medal: f.medal || f.earned || 'none',
      earned: f.earned ?? f.medal ?? null,
      holder:
        f.holder && f.holder.steamId && f.holder.persona
          ? { steamId: f.holder.steamId, persona: f.holder.persona }
          : null,
    };
  });

  const rawWsMedals = rec?.workshop?.medals;
  const computedWr = workshop.filter((w) => w.rank === 1).length;
  const computedAuthor = workshop.filter((w) => w.earned === 'author').length;
  const computedGold = workshop.filter((w) => w.earned === 'gold').length;
  const computedSilver = workshop.filter((w) => w.earned === 'silver').length;
  const computedBronze = workshop.filter((w) => w.earned === 'bronze').length;
  const computedNone = workshop.filter((w) => !w.earned || w.earned === 'none').length;

  const workshopStats: PlayerDetailData['workshopStats'] = {
    mapsOnWorkshop: rec?.workshop?.mapsOnWorkshop ?? allMaps.length,
    mapsFinished: rec?.workshop?.mapsFinished ?? globalStats?.mapsFinished ?? workshop.length,
    podiums: rec?.workshop?.podiums ?? globalStats?.podiumWorkshop ?? workshop.filter((w) => w.rank <= 3).length,
    near: rec?.workshop?.near ?? workshop.filter((w) => w.rank > 1 && w.gap > 0 && w.gap <= 100000).length,
    medals: {
      wr: rawWsMedals?.wr ?? globalStats?.wrWorkshop ?? computedWr,
      author: rawWsMedals?.author ?? computedAuthor,
      gold: rawWsMedals?.gold ?? computedGold,
      silver: rawWsMedals?.silver ?? computedSilver,
      bronze: rawWsMedals?.bronze ?? computedBronze,
      none: rawWsMedals?.none ?? computedNone,
    },
  };

  let daily: PlayerDetailData['daily'] = [];
  if (dailyTabRes) {
    const days = extractJsonAfterMarker<DailyArchiveEntry[]>(
      dailyTabRes.full,
      '"days":',
      (arr) => Array.isArray(arr)
    ) || [];
    const mine = extractJsonAfterMarker<Record<string, { date: string; rank: number; field: number; score?: number }>>(
      dailyTabRes.full,
      '"mine":',
      (val) => typeof val === 'object' && val !== null
    ) || {};
    const dayByDate = new Map(days.map((d) => [d.date, d]));
    daily = Object.values(mine)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((entry) => {
        const info = dayByDate.get(entry.date);
        return {
          date: entry.date,
          pfid: info?.pfid || '',
          title: info?.title || entry.date,
          rank: entry.rank,
          score: entry.score ?? (entry.rank === 1 && info?.winner ? info.winner.score : 0),
          lead: info?.winner?.score ?? 0,
          field: entry.field,
        };
      });
  }

  const made = allMaps.filter((m) => m.cid === steamId);

  const madeDetails: PlayerMadeMap[] = Array.isArray(rec?.made) && rec.made.length > 0
    ? rec.made
        .map((m) => {
          const pfid = String(m.name || '').replace(/^Workshop_/, '');
          const catalog = mapByPfid.get(pfid);
          return {
            pfid,
            title: m.display || catalog?.title || `Map ${pfid}`,
            preview: resolveAssetUrl(m.preview || catalog?.preview || ''),
            author: typeof m.author === 'number' ? m.author : catalog?.author ?? null,
            runs: typeof m.runs === 'number' ? m.runs : catalog?.entryCount ?? 0,
            subs: typeof m.subs === 'number' ? m.subs : catalog?.sessions ?? 0,
            beaten: typeof m.beaten === 'number' ? m.beaten : catalog?.authorBeaten ?? 0,
            recordScore:
              typeof m.record?.score === 'number'
                ? m.record.score
                : catalog?.top3?.[0]?.[2] ?? null,
            recordHolder:
              m.record?.who?.steamId && m.record?.who?.persona
                ? { steamId: m.record.who.steamId, persona: m.record.who.persona }
                : catalog?.top3?.[0]
                  ? { steamId: catalog.top3[0][0], persona: catalog.top3[0][1] }
                  : null,
          };
        })
        .filter((m) => Boolean(m.pfid))
    : made.map((m) => ({
        pfid: m.pfid,
        title: m.title,
        preview: resolveAssetUrl(m.preview),
        author: m.author,
        runs: m.entryCount,
        subs: m.sessions,
        beaten: m.authorBeaten ?? 0,
        recordScore: m.top3?.[0]?.[2] ?? null,
        recordHolder: m.top3?.[0]
          ? { steamId: m.top3[0][0], persona: m.top3[0][1] }
          : null,
      }));

  const rawCampaigns = extractJsonAfterMarker<
    Array<{
      c?: {
        slug?: string;
        title?: string;
        creator?: string;
        creatorId?: string;
        maps?: string[];
      };
      previews?: string[];
      players?: number;
      rank?: number;
      score?: number;
      finished?: number;
    }>
  >(
    full,
    '"campaigns":',
    (arr) => Array.isArray(arr) && arr.length > 0 && typeof arr[0]?.c?.slug === 'string'
  );

  const campaigns: PlayerCampaignStanding[] = (rawCampaigns || [])
    .filter((item) => item?.c?.slug && typeof item.rank === 'number')
    .map((item) => ({
      slug: item.c!.slug!,
      title: item.c!.title || item.c!.slug!,
      creator: item.c!.creator || 'Unknown',
      creatorId: item.c!.creatorId || null,
      totalMaps: item.c!.maps?.length ?? 0,
      finished: item.finished ?? 0,
      players: item.players ?? 0,
      rank: item.rank ?? 0,
      score: item.score ?? 0,
      preview: item.previews?.[0] ? resolveAssetUrl(item.previews[0]) : null,
    }));

  const detail: PlayerDetailData = {
    steamId,
    persona,
    avatar,
    profileUrl: rec?.profileUrl || `https://steamcommunity.com/profiles/${steamId}/`,
    allSeasons: rec?.allSeasons ?? null,
    medals: rec?.medals ?? { gold: 0, silver: 0, bronze: 0 },
    holds: rec?.holds ?? 0,
    runCount: rec?.run ?? 0,
    totalTracks: rec?.tracks ?? 20,
    seasons: rec?.seasons ?? [],
    workshop,
    workshopStats,
    globalStats,
    dailySummary,
    daily,
    made,
    madeDetails,
    campaigns,
  };
  return setCached(cacheKey, detail);
}

export async function fetchCircuitBoard(boardId = 'OverallLeaderboard_EASeason2', refresh = false): Promise<CircuitBoardData> {
  if (!/^[A-Za-z0-9_]+$/.test(boardId)) {
    throw new Error('Invalid Circuit board ID');
  }
  const cacheKey = `board:${boardId}`;
  const cached = getCached<CircuitBoardData>(cacheKey, refresh);
  if (cached) return cached;

  const { html, full, lines } = await fetchFlightChunks(`/board/${boardId}`);
  const nodes = extractFlightJsonNodes(lines);

  const rows = extractLeaderboardRows(full);
  const lead = extractJsonAfterMarker<number>(full, '"lead":', (val) => typeof val === 'number');
  const pods = extractJsonAfterMarker<Record<string, CircuitPodiumCounts>>(
    full,
    '"pods":',
    (val) => typeof val === 'object' && val !== null
  );
  const medals = extractJsonAfterMarker<number[]>(
    full,
    '"medals":',
    (arr) => Array.isArray(arr) && arr.length >= 3 && typeof arr[0] === 'number'
  );
  const isOverall = boardId.startsWith('OverallLeaderboard');
  const preview = !isOverall ? resolveAssetUrl(`/circuit/${boardId}.webp`) : null;

  let title = boardId;
  let kind = 'Circuit';
  let group = 'Season 2';
  let countText = '';
  const seasons: CircuitSeasonTab[] = [];
  const tracks: CircuitTrackStrip[] = [];
  const topBars: CircuitTopBar[] = [];

  const stripHtmlTags = (s: string) =>
    s
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&middot;/g, '·')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();

  const seasonMenuMatch = html.match(/<nav class="seasonmenu"[^>]*>([\s\S]*?)<\/nav>/);
  if (seasonMenuMatch) {
    const linkRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/g;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRegex.exec(seasonMenuMatch[1])) !== null) {
      const attrs = linkMatch[1];
      const inner = linkMatch[2];
      const hrefMatch = attrs.match(/href="\/board\/([^"]+)"/);
      if (!hrefMatch) continue;
      const sBoardId = hrefMatch[1];
      const isCurrent = /aria-current="true"/.test(attrs);
      const bMatch = inner.match(/<b>([\s\S]*?)<\/b>/);
      const smMatch = inner.match(/<small>([\s\S]*?)<\/small>/);
      if (!seasons.some((s) => s.boardId === sBoardId)) {
        seasons.push({
          label: bMatch ? stripHtmlTags(bMatch[1]) : sBoardId,
          boardId: sBoardId,
          meta: smMatch ? stripHtmlTags(smMatch[1]) : '',
          active: isCurrent,
        });
      }
    }
  }

  const formatTrackName = (tBoardId: string, label: string): string => {
    if (tBoardId.startsWith('Map_Track_S2_')) {
      return tBoardId.replace(/^Map_Track_S2_/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    }
    if (/^Map_Track\d+$/.test(tBoardId)) {
      return label && /^\d+$/.test(label) ? `Track ${label}` : tBoardId.replace(/^Map_/, '');
    }
    return tBoardId.replace(/^Map_Track_?/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  };

  const tstripRegex = /<a\b([^>]*class="[^"]*\btstrip\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/g;
  let tstripMatch: RegExpExecArray | null;
  while ((tstripMatch = tstripRegex.exec(html)) !== null) {
    const attrs = tstripMatch[1];
    const inner = tstripMatch[2];
    const hrefMatch = attrs.match(/href="(\/board\/([^"]+))"/);
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    const tBoardId = hrefMatch[2];
    if (tBoardId.startsWith('OverallLeaderboard') || tracks.some((t) => t.boardId === tBoardId)) {
      continue;
    }
    const imgMatch = inner.match(/<img[^>]*src="([^"]+)"/);
    const bMatch = inner.match(/<b>([\s\S]*?)<\/b>/);
    const rtMatch = inner.match(/class="rt"[^>]*>([\s\S]*?)<\/span>/);
    const smMatch = inner.match(/<small>([\s\S]*?)<\/small>/);
    const label = bMatch ? stripHtmlTags(bMatch[1]) : tBoardId;
    tracks.push({
      name: formatTrackName(tBoardId, label),
      boardId: tBoardId,
      href,
      img: imgMatch?.[1] ? resolveAssetUrl(imgMatch[1]) : null,
      label,
      bestTime: rtMatch ? stripHtmlTags(rtMatch[1]) : '—',
      runs: smMatch ? stripHtmlTags(smMatch[1]) : '',
      active: /aria-current="page"|aria-current="true"/.test(attrs),
    });
  }

  for (const root of nodes) {
    const phKind = findElements(root, (el) => el.props.className === 'ph-kind')[0];
    if (phKind) kind = collectText(phKind.props.children).trim() || kind;

    const phTitle = findElements(root, (el) => el.props.className === 'ph-title')[0];
    if (phTitle) title = collectText(phTitle.props.children).trim() || title;

    if (seasons.length === 0) {
      const boardrow = findElements(root, (el) => el.props.className === 'boardrow')[0];
      if (boardrow) {
        const seasonLinks = findElements(boardrow.props.children, (el) => typeof el.props.href === 'string' && String(el.props.href).startsWith('/board/OverallLeaderboard'));
        for (const sl of seasonLinks) {
          const href = String(sl.props.href);
          const sBoardId = href.replace('/board/', '');
          const bEl = findElements(sl.props.children, (el) => el.tag === 'b')[0];
          const smEl = findElements(sl.props.children, (el) => el.tag === 'small')[0];
          if (!seasons.some((s) => s.boardId === sBoardId)) {
            seasons.push({
              label: bEl ? collectText(bEl.props.children).trim() : sBoardId,
              boardId: sBoardId,
              meta: smEl ? collectText(smEl.props.children).trim() : '',
              active: Boolean(sl.props['aria-current']),
            });
          }
        }
      }
    }

    if (tracks.length === 0) {
      const railLinks = findElements(root, (el) => typeof el.props.className === 'string' && el.props.className.includes('tstrip'));
      for (const tl of railLinks) {
        const href = String(tl.props.href || '');
        const tBoardId = href.replace('/board/', '');
        if (!tBoardId || tBoardId.startsWith('OverallLeaderboard') || tracks.some((t) => t.boardId === tBoardId)) continue;
        const imgEl = findElements(tl.props.children, (el) => el.tag === 'img')[0];
        const bEl = findElements(tl.props.children, (el) => el.tag === 'b')[0];
        const rtEl = findElements(tl.props.children, (el) => el.props.className === 'rt')[0];
        const smEl = findElements(tl.props.children, (el) => el.tag === 'small')[0];
        const label = bEl ? collectText(bEl.props.children).trim() : tBoardId;
        tracks.push({
          name: formatTrackName(tBoardId, label),
          boardId: tBoardId,
          href,
          img: imgEl?.props.src ? resolveAssetUrl(String(imgEl.props.src)) : null,
          label,
          bestTime: rtEl ? collectText(rtEl.props.children).trim() : '—',
          runs: smEl ? collectText(smEl.props.children).trim() : '',
          active: tl.props['aria-current'] === true || tl.props['aria-current'] === 'page',
        });
      }
    }

    const standEl = findElements(root, (el) => el.props.className === 'stand')[0];
    if (standEl && topBars.length === 0) {
      const entries = findElements(standEl.props.children, (el) => el.tag === 'div');
      for (const entry of entries) {
        const span = findElements(entry.props.children, (el) => el.tag === 'span')[0];
        const b = findElements(entry.props.children, (el) => el.tag === 'b')[0];
        const u = findElements(entry.props.children, (el) => el.tag === 'u')[0];
        if (!span || !b) continue;
        const styleObj = (u?.props.style || {}) as Record<string, string>;
        const widthStr = String(styleObj.width || '0').replace('%', '');
        const matchedRow = rows.find((r) => r.persona === collectText(span.props.children).trim());
        topBars.push({
          steamId: matchedRow?.steamId || '',
          persona: collectText(span.props.children).trim(),
          scoreText: collectText(b.props.children).trim(),
          widthPct: Number.parseFloat(widthStr) || 0,
        });
      }
    }

    const bmeta = findElements(root, (el) => el.props.className === 'bmeta')[0];
    if (bmeta) {
      const txt = collectText(bmeta.props.children).trim();
      if (txt) countText = txt;
    }
  }

  // Fallback count text from first matching board meta node
  const countPropMatch = full.match(/"count":"([^"]+)"[^}]*"group":"([^"]+)"/);
  if (countPropMatch) {
    if (!countText) countText = countPropMatch[1];
    group = countPropMatch[2];
  }

  return setCached(cacheKey, {
    boardId,
    title,
    kind,
    group,
    countText: countText || `${rows.length} ranked`,
    isOverall,
    seasons,
    tracks,
    topBars,
    rows,
    lead,
    pods,
    medals,
    preview,
  });
}

export async function fetchDaily(date?: string, refresh = false): Promise<DailyChallengeData> {
  let path = '/daily';
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('Invalid date format (expected YYYY-MM-DD)');
    }
    path = `/daily/${date}`;
  }
  const cacheKey = `daily:${date || 'latest'}`;
  const cached = getCached<DailyChallengeData>(cacheKey, refresh);
  if (cached) return cached;

  const { full } = await fetchFlightChunks(path);

  const dObj = extractJsonAfterMarker<Omit<DailyChallengeData['current'], 'rows'>>(
    full,
    '"d":',
    (val) => typeof val === 'object' && val !== null && 'date' in val && 'pfid' in val
  );
  const rows = extractLeaderboardRows(full);
  const archive = extractJsonAfterMarker<DailyArchiveEntry[]>(
    full,
    '"days":',
    (arr) => Array.isArray(arr)
  ) || [];

  if (!dObj) {
    throw new Error('Could not parse Daily challenge from ballestrecords.com/daily');
  }

  return setCached(cacheKey, {
    current: {
      ...dObj,
      rows,
    },
    archive: [...archive].reverse(),
  });
}

export async function fetchDailyStandings(refresh = false): Promise<DailyStandingPlayer[]> {
  const cached = getCached<DailyStandingPlayer[]>('daily:standings', refresh);
  if (cached) return cached;

  const { full } = await fetchFlightChunks('/daily/standings');
  const players = extractJsonAfterMarker<DailyStandingPlayer[]>(full, '"players":');
  if (!players || !Array.isArray(players)) {
    throw new Error('Could not parse Daily standings from ballestrecords.com/daily/standings');
  }
  return setCached('daily:standings', players);
}

export async function fetchCampaigns(refresh = false): Promise<CampaignSummary[]> {
  const cached = getCached<CampaignSummary[]>('campaigns', refresh);
  if (cached) return cached;

  const { lines } = await fetchFlightChunks('/campaigns');
  const nodes = extractFlightJsonNodes(lines);
  const campaigns = parseCampaignCardsFromNodes(nodes);
  return setCached('campaigns', campaigns);
}

export async function fetchCampaignDetail(slug: string, refresh = false): Promise<CampaignDetailData> {
  if (!/^[a-z0-9-]+$/i.test(slug)) {
    throw new Error('Invalid campaign slug');
  }
  const cacheKey = `campaign:${slug}`;
  const cached = getCached<CampaignDetailData>(cacheKey, refresh);
  if (cached) return cached;

  const { full, lines } = await fetchFlightChunks(`/campaign/${slug}`);
  const nodes = extractFlightJsonNodes(lines);

  const cMeta = extractJsonAfterMarker<{
    slug: string;
    title: string;
    creator: string;
    creatorId: string;
    maps: string[];
  }>(full, '"c":', (val) => typeof val === 'object' && val !== null && 'slug' in val);

  const mapEntries = extractJsonAfterMarker<CampaignDetailData['maps']>(
    full,
    '"rows":',
    (arr) => Array.isArray(arr) && arr.length > 0 && typeof (arr[0] as Record<string, unknown>)?.pfid === 'string'
  ) || [];
  const rows = extractLeaderboardRows(full);

  const lead = extractJsonAfterMarker<number>(full, '"lead":');
  const topBars: CircuitTopBar[] = [];
  for (const root of nodes) {
    const standEl = findElements(root, (el) => el.props.className === 'stand')[0];
    if (standEl && topBars.length === 0) {
      const entries = findElements(standEl.props.children, (el) => el.tag === 'div');
      for (const entry of entries) {
        const span = findElements(entry.props.children, (el) => el.tag === 'span')[0];
        const b = findElements(entry.props.children, (el) => el.tag === 'b')[0];
        const u = findElements(entry.props.children, (el) => el.tag === 'u')[0];
        if (!span || !b) continue;
        const styleObj = (u?.props.style || {}) as Record<string, string>;
        topBars.push({
          steamId: '',
          persona: collectText(span.props.children).trim(),
          scoreText: collectText(b.props.children).trim(),
          widthPct: Number.parseFloat(String(styleObj.width || '0').replace('%', '')) || 0,
        });
      }
    }
  }

  return setCached(cacheKey, {
    slug,
    title: cMeta?.title || slug,
    creator: cMeta?.creator || 'Unknown',
    creatorId: cMeta?.creatorId || null,
    maps: mapEntries,
    topBars,
    rows,
    lead,
  });
}

export async function fetchOverview(refresh = false): Promise<OverviewData> {
  const cached = getCached<OverviewData>('overview', refresh);
  if (cached) return cached;

  const [homeRes, dailyRes, circuitRes, playersRes] = await Promise.allSettled([
    fetchFlightChunks('/'),
    fetchDaily(undefined, refresh),
    fetchCircuitBoard('OverallLeaderboard_EASeason2', refresh),
    fetchPlayersIndex(refresh),
  ]);

  let trending: WorkshopMapItem[] = [];
  let shelves: WorkshopMapItem[][] = [];
  let campaigns: CampaignSummary[] = [];
  let asOf: string | null = null;

  if (homeRes.status === 'fulfilled') {
    const { full, lines } = homeRes.value;
    trending = extractJsonAfterMarker<WorkshopMapItem[]>(full, '"trend":') || [];
    shelves = extractJsonAfterMarker<WorkshopMapItem[][]>(full, '"shelves":') || [];
    asOf = extractJsonAfterMarker<string>(full, '"asOf":');
    const nodes = extractFlightJsonNodes(lines);
    campaigns = parseCampaignCardsFromNodes(nodes);
  }

  const daily = dailyRes.status === 'fulfilled' ? dailyRes.value.current : null;
  const circuit = circuitRes.status === 'fulfilled'
    ? {
        title: circuitRes.value.title,
        countText: circuitRes.value.countText,
        topBars: circuitRes.value.topBars,
        rows: circuitRes.value.rows.slice(0, 10),
        tracks: circuitRes.value.tracks,
        pods: circuitRes.value.pods,
      }
    : null;

  const totals = playersRes.status === 'fulfilled'
    ? {
        tracks: playersRes.value.tracks,
        maps: playersRes.value.maps,
        players: playersRes.value.totalPlayers,
      }
    : { tracks: 20, maps: 2706, players: 21000 };

  return setCached('overview', {
    asOf,
    fetchedAt: new Date().toISOString(),
    sourceUrl: BASE_URL,
    trending,
    shelves,
    campaigns,
    daily,
    circuit,
    totals,
  });
}

export async function fetchPrefabs(refresh = false): Promise<PrefabItem[]> {
  const cached = getCached<PrefabItem[]>('prefabs', refresh);
  if (cached) return cached;

  const { full } = await fetchFlightChunks('/prefabs');
  const raw = extractJsonAfterMarker<
    Array<{
      state?: string;
      slug: string;
      name: string;
      description?: string;
      tags?: string[];
      pieces?: number;
      bytes?: number;
      createdAt?: string;
      updatedAt?: string;
      favorites?: number;
      uploader?: {
        steamId?: string;
        name?: string;
        isPlayer?: boolean;
      };
    }>
  >(
    full,
    '"cards":',
    (arr) => Array.isArray(arr) && (arr.length === 0 || typeof arr[0]?.slug === 'string')
  );

  if (!raw) {
    throw new Error('Could not parse prefabs from ballestrecords.com/prefabs');
  }

  const items: PrefabItem[] = raw
    .filter((item) => item && item.slug && item.name && (!item.state || item.state === 'live'))
    .map((item) => ({
      slug: item.slug,
      name: item.name,
      description: item.description || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      pieces: typeof item.pieces === 'number' ? item.pieces : 0,
      bytes: typeof item.bytes === 'number' ? item.bytes : 0,
      createdAt: item.createdAt || '',
      updatedAt: item.updatedAt || item.createdAt || '',
      favorites: typeof item.favorites === 'number' ? item.favorites : 0,
      uploader: {
        steamId: item.uploader?.steamId || '',
        name: item.uploader?.name || 'Unknown',
        isPlayer: Boolean(item.uploader?.isPlayer),
      },
    }));

  return setCached('prefabs', items);
}

export async function fetchCreators(refresh = false): Promise<CreatorStat[]> {
  const cached = getCached<CreatorStat[]>('creators', refresh);
  if (cached) return cached;

  const maps = await fetchAllMaps(refresh);
  const byCreator = new Map<string, CreatorStat>();

  for (const m of maps) {
    const key = m.cid || m.creator.toLowerCase();
    const existing = byCreator.get(key);
    const unbeaten = m.authorBeaten === 0 && m.entryCount > 0 ? 1 : 0;
    if (!existing) {
      byCreator.set(key, {
        steamId: m.cid || '',
        persona: m.creator || 'Unknown',
        mapsCount: 1,
        totalPlays: m.sessions || 0,
        totalRuns: m.entryCount || 0,
        totalAuthorBeaten: m.authorBeaten || 0,
        unbeatenMaps: unbeaten,
        topMapTitle: m.title,
        topMapPfid: m.pfid,
        topMapPreview: resolveAssetUrl(m.preview),
        newestCreated: m.created || 0,
      });
    } else {
      existing.mapsCount += 1;
      existing.totalPlays += m.sessions || 0;
      existing.totalRuns += m.entryCount || 0;
      existing.totalAuthorBeaten += m.authorBeaten || 0;
      existing.unbeatenMaps += unbeaten;
      if ((m.created || 0) > existing.newestCreated) {
        existing.newestCreated = m.created || 0;
      }
      if ((m.sessions || 0) > (maps.find((x) => x.pfid === existing.topMapPfid)?.sessions || 0)) {
        existing.topMapTitle = m.title;
        existing.topMapPfid = m.pfid;
        existing.topMapPreview = resolveAssetUrl(m.preview);
      }
    }
  }

  const creators = [...byCreator.values()].sort(
    (a, b) => b.mapsCount - a.mapsCount || b.totalPlays - a.totalPlays
  );

  return setCached('creators', creators);
}
