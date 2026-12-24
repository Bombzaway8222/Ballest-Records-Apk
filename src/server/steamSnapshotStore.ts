import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import type {
  CampaignDetailData,
  CampaignSummary,
  CircuitBoardData,
  CircuitPodiumCounts,
  CircuitSeasonTab,
  CircuitTopBar,
  CircuitTrackStrip,
  CreatorStat,
  DailyChallengeData,
  DailyStandingPlayer,
  GlobalPlayerStat,
  LeaderboardRow,
  MapDetail,
  MedalHunterItem,
  OverviewData,
  CircuitTrackStat,
  PlayerActivityBucket,
  PlayerDetailData,
  PlayerLeaderboardPosition,
  PlayerMadeMap,
  PlayerMedalHunterData,
  PlayerSeasonSummary,
  PlayersIndexData,
  PlayerStatsData,
  PlayerStatsLeader,
  PlayerTrackFinish,
  PlayerWorkshopEntry,
  Top3Tuple,
  ViewerLeaderboardRankings,
  WorkshopMapHighlight,
  WorkshopMapItem,
} from '../types/ballest.ts';
import {
  BALLEST_APP_ID,
  fetchSteamCurrentPlayers,
  fetchSteamPlayerSummary,
  fetchSteamPublicCollections,
  fetchSteamPublicMapDetail,
  fetchSteamPublicWorkshopMaps,
  fetchSteamWorkshopCatalogue,
  hasSteamApiKey,
} from './steamDirect.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
export const SNAPSHOT_PATH = path.resolve(PROJECT_ROOT, 'collector', 'data', 'snapshot.json');

function getSnapshotCandidates(): string[] {
  const candidates: string[] = [];
  const envPath = process.env['SNAPSHOT_PATH']?.trim();
  if (envPath) {
    candidates.push(path.isAbsolute(envPath) ? envPath : path.resolve(process.cwd(), envPath));
  }
  candidates.push(
    path.resolve(process.cwd(), 'collector', 'data', 'snapshot.json'),
    path.resolve(process.cwd(), 'collector', 'data', 'snapshot.json.gz'),
    path.resolve(PROJECT_ROOT, 'collector', 'data', 'snapshot.json'),
    path.resolve(PROJECT_ROOT, 'collector', 'data', 'snapshot.json.gz'),
    path.resolve(process.cwd(), 'snapshot.json'),
    path.resolve(process.cwd(), 'snapshot.json.gz'),
    path.resolve(process.cwd(), 'public', 'data', 'snapshot.json'),
    path.resolve(process.cwd(), 'public', 'data', 'snapshot.json.gz'),
  );
  return Array.from(new Set(candidates));
}

function resolveSnapshotPath(): string | null {
  let bestPath: string | null = null;
  let bestMtime = -1;
  for (const candidate of getSnapshotCandidates()) {
    try {
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.isFile() && stat.mtimeMs > bestMtime) {
          bestPath = candidate;
          bestMtime = stat.mtimeMs;
        }
      }
    } catch {
      // Skip unreadable candidate path
    }
  }
  return bestPath;
}

interface SnapshotRow {
  rank: number;
  steamId: string;
  score: number;
  time?: string;
  ugcId?: string;
}

interface SnapshotBoard {
  boardId: string;
  group?: string;
  title?: string;
  leaderboardId: number;
  entryCount: number;
  rows: SnapshotRow[];
}

interface SnapshotWorkshopItem {
  pfid: string;
  title: string;
  creator: string;
  cid: string;
  preview: string;
  created: number;
  medals: number[];
  board: string;
  sessions: number;
  subs: number;
  weekPlays: number;
  votesUp: number;
  votesDown: number;
  voteScore: number;
  leaderboardId: number | null;
  entryCount: number;
  rows: SnapshotRow[];
}

interface SnapshotDaily {
  date: string;
  board: string;
  leaderboardId: number;
  pfid: string;
  title: string;
  startsAt: string;
  endsAt: string;
  entryCount: number;
  rows: SnapshotRow[];
}

interface SnapshotPlayer {
  persona: string;
  avatar: string | null;
  profileUrl: string;
}

export interface SteamSnapshotFile {
  appId: number;
  source: string;
  fetchedAt: string;
  circuit: Record<string, SnapshotBoard>;
  events: Record<string, SnapshotBoard>;
  workshop: SnapshotWorkshopItem[];
  daily: SnapshotDaily | null;
  players: Record<string, SnapshotPlayer>;
}

const TRACK_LABELS: Record<string, string> = {
  OverallLeaderboard: 'Season 1 Overall',
  Map_Track13: 'Track 13',
  Map_Track15: 'Track 15',
  Map_Track16: 'Track 16',
  Map_Track05: 'Track 05',
  Map_Track18: 'Track 18',
  Map_Track21: 'Track 21',
  Map_Track22: 'Track 22',
  Map_Track19: 'Track 19',
  OverallLeaderboard_EASeason2: 'Season 2 Overall',
  Map_Track_S2_Sampler: 'Sampler',
  Map_Track_S2_Longhaul: 'Longhaul',
  Map_Track_S2_Pyramids: 'Pyramids',
  Map_Track_S2_BigStairs: 'Big Stairs',
  Map_Track_S2_Checkerboard: 'Checkerboard',
  Map_Track_S2_Loopworks: 'Loopworks',
  Map_Track_S2_TinyTower: 'Tiny Tower',
  Map_Track_S2_Downhill: 'Downhill',
  Map_Track_S2_NightCondo: 'Night Condo',
  Map_Track_S2_NightVents: 'Night Vents',
  Map_Track_S2_NightWay: 'Night Way',
  Map_Track_S2_NightClimb: 'Night Climb',
};

const CIRCUIT_TRACK_BOARDS = new Set(
  Object.keys(TRACK_LABELS).filter((k) => !k.startsWith('OverallLeaderboard'))
);

const SCORE_SCALE = 100_000;
const DEFAULT_BOARD_ROW_LIMIT = 500;
const MAX_BOARD_ROW_LIMIT = 5000;

let cachedMtimeMs = -1;
let cachedSnapshotPath: string | null = null;
let cachedSnapshotError: string | null = null;
let cachedSnapshot: SteamSnapshotFile | null = null;
let cachedWorkshopByPfid: Map<string, SnapshotWorkshopItem> | null = null;
let cachedMadeByCid: Map<string, SnapshotWorkshopItem[]> | null = null;
let cachedWorkshopItems: WorkshopMapItem[] | null = null;
let cachedPlayersIndex: PlayersIndexData | null = null;
let cachedPlayersById: Map<string, GlobalPlayerStat> | null = null;
let cachedCreators: CreatorStat[] | null = null;
interface CachedLeaderboardRankMaps {
  byWr: Map<string, PlayerLeaderboardPosition<PlayerStatsLeader>>;
  byAuthor: Map<string, PlayerLeaderboardPosition<PlayerStatsLeader>>;
  byPodiums: Map<string, PlayerLeaderboardPosition<PlayerStatsLeader>>;
  byActive: Map<string, PlayerLeaderboardPosition<PlayerStatsLeader>>;
  creators: Map<string, PlayerLeaderboardPosition<CreatorStat>>;
}

let cachedPlayerStats: PlayerStatsData | null = null;
let cachedLeaderboardRanks: CachedLeaderboardRankMaps | null = null;
let cachedPodiums = new Map<string, Record<string, CircuitPodiumCounts>>();

function resetDerivedCaches(): void {
  cachedWorkshopByPfid = null;
  cachedMadeByCid = null;
  cachedWorkshopItems = null;
  cachedPlayersIndex = null;
  cachedPlayersById = null;
  cachedCreators = null;
  cachedPlayerStats = null;
  cachedLeaderboardRanks = null;
  cachedPodiums = new Map();
}

export function loadSteamSnapshot(bypassCache = false): SteamSnapshotFile | null {
  const filePath = resolveSnapshotPath();
  if (!filePath) {
    cachedMtimeMs = -1;
    cachedSnapshotPath = null;
    cachedSnapshotError = null;
    cachedSnapshot = null;
    resetDerivedCaches();
    return null;
  }

  try {
    const stat = fs.statSync(filePath);
    if (
      !bypassCache &&
      cachedSnapshot &&
      cachedSnapshotPath === filePath &&
      stat.mtimeMs === cachedMtimeMs
    ) {
      return cachedSnapshot;
    }

    const buffer = fs.readFileSync(filePath);
    const raw = filePath.endsWith('.gz')
      ? zlib.gunzipSync(buffer).toString('utf8')
      : buffer.toString('utf8');
    const parsed = JSON.parse(raw) as Partial<SteamSnapshotFile>;
    const normalized: SteamSnapshotFile = {
      appId: Number(parsed.appId || BALLEST_APP_ID),
      source: typeof parsed.source === 'string' ? parsed.source : 'steam-direct',
      fetchedAt: typeof parsed.fetchedAt === 'string' ? parsed.fetchedAt : new Date().toISOString(),
      circuit: parsed.circuit && typeof parsed.circuit === 'object' ? parsed.circuit : {},
      events: parsed.events && typeof parsed.events === 'object' ? parsed.events : {},
      workshop: Array.isArray(parsed.workshop) ? parsed.workshop : [],
      daily: parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : null,
      players: parsed.players && typeof parsed.players === 'object' ? parsed.players : {},
    };
    cachedMtimeMs = stat.mtimeMs;
    cachedSnapshotPath = filePath;
    cachedSnapshotError = null;
    cachedSnapshot = normalized;
    resetDerivedCaches();
    return normalized;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse snapshot file';
    cachedSnapshotError = message;
    cachedSnapshotPath = filePath;
    console.warn('Failed to load Steam snapshot:', path.basename(filePath), message);
    return null;
  }
}

function getWorkshopByPfid(snap: SteamSnapshotFile): Map<string, SnapshotWorkshopItem> {
  if (!cachedWorkshopByPfid) {
    cachedWorkshopByPfid = new Map();
    for (const item of snap.workshop) {
      cachedWorkshopByPfid.set(item.pfid, item);
    }
  }
  return cachedWorkshopByPfid;
}

function getMadeByCid(snap: SteamSnapshotFile): Map<string, SnapshotWorkshopItem[]> {
  if (!cachedMadeByCid) {
    cachedMadeByCid = new Map();
    for (const item of snap.workshop) {
      if (!item.cid) continue;
      const list = cachedMadeByCid.get(item.cid);
      if (list) list.push(item);
      else cachedMadeByCid.set(item.cid, [item]);
    }
  }
  return cachedMadeByCid;
}

function clampRowLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit)) return DEFAULT_BOARD_ROW_LIMIT;
  return Math.min(MAX_BOARD_ROW_LIMIT, Math.max(10, Math.floor(limit)));
}

export function getSnapshotStatus() {
  const snap = loadSteamSnapshot();
  const dataDirs = Array.from(
    new Set([
      path.resolve(process.cwd(), 'collector', 'data'),
      path.resolve(PROJECT_ROOT, 'collector', 'data'),
    ]),
  );
  let dataDirFiles: string[] = [];
  for (const dir of dataDirs) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        dataDirFiles = fs.readdirSync(dir).slice(0, 20);
        break;
      }
    } catch {
      // Ignore unreadable directory
    }
  }
  return {
    appId: BALLEST_APP_ID,
    steamApiKeyConfigured: hasSteamApiKey(),
    supportsGzip: true,
    collectorSnapshotPresent: Boolean(snap),
    snapshotFile: cachedSnapshotPath ? path.relative(process.cwd(), cachedSnapshotPath) : null,
    snapshotError: cachedSnapshotError,
    dataDirFiles,
    snapshotFetchedAt: snap?.fetchedAt ?? null,
    snapshotMaps: snap?.workshop.length ?? 0,
    snapshotPlayers: snap ? Object.keys(snap.players).length : 0,
    snapshotBoards: snap ? Object.keys(snap.circuit).length : 0,
  };
}

function formatScoreValue(score: number): string {
  const safeSeconds = Math.max(0, score / SCORE_SCALE);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds - minutes * 60;
  if (minutes > 0) {
    return `${minutes}:${seconds.toFixed(3).padStart(6, '0')}`;
  }
  return `${seconds.toFixed(3)}s`;
}

function getPersona(snap: SteamSnapshotFile | null, steamId: string): string {
  return snap?.players[steamId]?.persona || steamId;
}

function getAvatar(snap: SteamSnapshotFile | null, steamId: string): string | null {
  return snap?.players[steamId]?.avatar ?? null;
}

function toLeaderboardRows(
  rows: SnapshotRow[],
  snap: SteamSnapshotFile | null,
  isPoints = false,
  limit?: number
): LeaderboardRow[] {
  const leaderScore = rows.length > 0 ? rows[0].score : null;
  const sliced = limit && rows.length > limit ? rows.slice(0, limit) : rows;
  return sliced.map((r, idx) => ({
    rank: r.rank || idx + 1,
    steamId: r.steamId,
    persona: getPersona(snap, r.steamId),
    avatar: getAvatar(snap, r.steamId),
    score: r.score,
    ahead: leaderScore === null ? null : isPoints ? leaderScore - r.score : r.score - leaderScore,
    skin: null,
  }));
}

function toWorkshopMapItem(item: SnapshotWorkshopItem, snap: SteamSnapshotFile | null): WorkshopMapItem {
  const medals = Array.isArray(item.medals) ? item.medals : [];
  const authorSec = medals.length >= 4 ? medals[3] : medals.length > 0 ? medals[0] : null;
  const rows = Array.isArray(item.rows) ? item.rows : [];
  const top3: Top3Tuple[] = rows.slice(0, 3).map((r) => [r.steamId, getPersona(snap, r.steamId), r.score]);
  const gap13 = rows.length >= 3 ? rows[2].score - rows[0].score : null;
  const authorTicks = authorSec !== null ? authorSec * SCORE_SCALE : null;
  const authorBeaten =
    authorTicks !== null && rows.length > 0
      ? rows.filter((r) => r.score <= authorTicks).length
      : rows.length > 0
        ? 0
        : null;
  const crowd =
    rows.length >= 10 && rows[0].score > 0
      ? Number(((rows[Math.min(9, rows.length - 1)].score - rows[0].score) / SCORE_SCALE).toFixed(3))
      : null;

  return {
    pfid: item.pfid,
    title: item.title,
    creator: item.creator,
    cid: item.cid,
    preview: item.preview,
    created: item.created,
    author: authorSec,
    entryCount: item.entryCount || rows.length,
    sessions: item.sessions || 0,
    top3,
    gap13,
    crowd,
    authorBeaten,
    weekPlays: item.weekPlays || 0,
    votesUp: item.votesUp || 0,
    votesDown: item.votesDown || 0,
  };
}

function earnMedal(score: number, medals: number[] | null | undefined): string {
  if (!medals || medals.length === 0) return 'none';
  const sec = score / SCORE_SCALE;
  if (medals.length >= 4 && sec <= medals[3]) return 'author';
  if (medals.length >= 3 && sec <= medals[2]) return 'gold';
  if (medals.length >= 2 && sec <= medals[1]) return 'silver';
  if (medals.length >= 1 && sec <= medals[0]) return 'bronze';
  return 'none';
}

function computePodiums(snap: SteamSnapshotFile, groupFilter?: string): Record<string, CircuitPodiumCounts> {
  const key = groupFilter || '__all__';
  const hit = cachedPodiums.get(key);
  if (hit) return hit;

  const pods: Record<string, CircuitPodiumCounts> = {};
  for (const [boardId, board] of Object.entries(snap.circuit)) {
    if (!CIRCUIT_TRACK_BOARDS.has(boardId)) continue;
    if (groupFilter && board.group !== groupFilter) continue;
    for (const r of board.rows.slice(0, 3)) {
      const entry = (pods[r.steamId] ??= { gold: 0, silver: 0, bronze: 0 });
      if (r.rank === 1) entry.gold++;
      else if (r.rank === 2) entry.silver++;
      else if (r.rank === 3) entry.bronze++;
    }
  }
  cachedPodiums.set(key, pods);
  return pods;
}

export async function fetchAllMaps(bypass = false): Promise<WorkshopMapItem[]> {
  const snap = loadSteamSnapshot(bypass);
  if (snap && snap.workshop.length > 0) {
    if (!cachedWorkshopItems) {
      cachedWorkshopItems = snap.workshop.map((item) => toWorkshopMapItem(item, snap));
    }
    return cachedWorkshopItems;
  }
  // If STEAM_API_KEY is configured, pull the full catalogue with medal times from IPublishedFileService
  if (hasSteamApiKey()) {
    try {
      const cat = await fetchSteamWorkshopCatalogue(bypass);
      if (cat.length > 0) return cat;
    } catch {
      // Fall through to zero-key public Steam Workshop browse + GetPublishedFileDetails
    }
  }
  // Zero-key direct Steam Workshop browse + GetPublishedFileDetails/v1/ (no ballestrecords.com)
  try {
    return await fetchSteamPublicWorkshopMaps(bypass);
  } catch {
    return [];
  }
}

export async function fetchMapDetail(pfid: string, bypass = false, rowLimit?: number): Promise<MapDetail> {
  if (!/^\d{5,15}$/.test(pfid)) {
    throw new Error('Invalid Workshop map ID.');
  }
  const snap = loadSteamSnapshot(bypass);
  const snapItem = snap ? getWorkshopByPfid(snap).get(pfid) : undefined;
  if (snapItem) {
    const rawRows = snapItem.rows || [];
    const rows = toLeaderboardRows(rawRows, snap, false, clampRowLimit(rowLimit));
    const createdDate =
      snapItem.created > 0 ? new Date(snapItem.created * 1000).toISOString().slice(0, 10) : null;
    return {
      pfid: snapItem.pfid,
      title: snapItem.title,
      creator: snapItem.creator,
      creatorId: snapItem.cid || null,
      preview: snapItem.preview,
      record: rawRows.length > 0 ? rawRows[0].score : null,
      medals: snapItem.medals?.length ? snapItem.medals : null,
      runs: String(snapItem.entryCount || rawRows.length),
      plays: String(snapItem.sessions || 0),
      published: createdDate,
      steamWorkshopUrl: `https://steamcommunity.com/sharedfiles/filedetails/?id=${snapItem.pfid}`,
      rows,
    };
  }

  // Fallback to Steam Web API catalogue metadata if available (no leaderboard rows without collector snapshot)
  if (hasSteamApiKey()) {
    try {
      const cat = await fetchSteamWorkshopCatalogue(bypass);
      const found = cat.find((m) => m.pfid === pfid);
      if (found) {
        return {
          pfid: found.pfid,
          title: found.title,
          creator: found.creator,
          creatorId: found.cid || null,
          preview: found.preview,
          record: null,
          medals: found.medals?.length ? found.medals : null,
          runs: '0',
          plays: String(found.sessions || 0),
          published: found.created > 0 ? new Date(found.created * 1000).toISOString().slice(0, 10) : null,
          steamWorkshopUrl: `https://steamcommunity.com/sharedfiles/filedetails/?id=${found.pfid}`,
          rows: [],
        };
      }
    } catch {
      // Fall through to zero-key GetPublishedFileDetails/v1/
    }
  }

  // Zero-key fallback: GetPublishedFileDetails/v1/ directly from Steam
  const pub = await fetchSteamPublicMapDetail(pfid);
  if (pub && pub.title) {
    const desc = pub.description || '';
    const creatorMatch = desc.match(/Created by:\s*([^\r\n]+)/i);
    const creatorId = String(pub.creator || '');
    const subs = Number(pub.lifetime_subscriptions ?? pub.subscriptions ?? 0);
    return {
      pfid: String(pub.publishedfileid || pfid),
      title: pub.title,
      creator: creatorMatch?.[1]?.trim() || creatorId || 'Steam Creator',
      creatorId: creatorId || null,
      preview: pub.preview_url || '',
      record: null,
      medals: null,
      runs: '0',
      plays: String(Math.max(subs, Number(pub.views ?? 0))),
      published: pub.time_created ? new Date(pub.time_created * 1000).toISOString().slice(0, 10) : null,
      steamWorkshopUrl: `https://steamcommunity.com/sharedfiles/filedetails/?id=${pfid}`,
      rows: [],
    };
  }

  throw new Error(
    `Map #${pfid} was not found on Steam Workshop.`
  );
}

export async function fetchCircuitBoard(
  boardId: string,
  bypass = false,
  rowLimit?: number
): Promise<CircuitBoardData> {
  const snap = loadSteamSnapshot(bypass);
  const safeBoardId = Object.prototype.hasOwnProperty.call(TRACK_LABELS, boardId)
    ? boardId
    : 'OverallLeaderboard_EASeason2';

  const board = snap?.circuit[safeBoardId];
  const isOverall = safeBoardId.startsWith('OverallLeaderboard');
  const group = board?.group || (safeBoardId.includes('S2') || safeBoardId.includes('Season2') ? 'Season 2' : 'Season 1');

  const seasons: CircuitSeasonTab[] = [
    {
      label: 'Season 2',
      boardId: 'OverallLeaderboard_EASeason2',
      meta: `${(snap?.circuit['OverallLeaderboard_EASeason2']?.entryCount ?? 0).toLocaleString()} players`,
      active: group === 'Season 2',
    },
    {
      label: 'Season 1',
      boardId: 'OverallLeaderboard',
      meta: `${(snap?.circuit['OverallLeaderboard']?.entryCount ?? 0).toLocaleString()} players`,
      active: group === 'Season 1',
    },
  ];

  const tracks: CircuitTrackStrip[] = Object.entries(TRACK_LABELS)
    .filter(([id]) => {
      if (id.startsWith('OverallLeaderboard')) return false;
      const isS2 = id.includes('S2');
      return group === 'Season 2' ? isS2 : !isS2;
    })
    .map(([id, label]) => {
      const tb = snap?.circuit[id];
      return {
        name: label,
        boardId: id,
        href: `#/circuit?board=${encodeURIComponent(id)}`,
        img: null,
        label,
        bestTime: tb?.rows?.[0] ? formatScoreValue(tb.rows[0].score) : '—',
        runs: tb ? `${tb.entryCount.toLocaleString()} runs` : 'No snapshot',
        active: id === safeBoardId,
      };
    });

  const rows = board ? toLeaderboardRows(board.rows || [], snap, isOverall, clampRowLimit(rowLimit)) : [];
  const maxScore = rows.length > 0 ? Math.max(...rows.slice(0, 5).map((r) => r.score), 1) : 1;
  const topBars: CircuitTopBar[] = rows.slice(0, 5).map((r) => ({
    steamId: r.steamId,
    persona: r.persona,
    scoreText: isOverall ? r.score.toLocaleString() : formatScoreValue(r.score),
    widthPct: isOverall
      ? Math.round((r.score / maxScore) * 100)
      : rows[0].score > 0
        ? Math.max(20, Math.round((rows[0].score / Math.max(r.score, 1)) * 100))
        : 100,
  }));

  return {
    boardId: safeBoardId,
    title: TRACK_LABELS[safeBoardId] || safeBoardId,
    kind: isOverall ? 'overall' : 'track',
    group,
    countText: board ? `${board.entryCount.toLocaleString()} ${isOverall ? 'players' : 'runs'}` : 'Snapshot required',
    isOverall,
    seasons,
    tracks,
    topBars,
    rows,
    lead: rows.length > 0 ? rows[0].score : null,
    pods: snap && isOverall ? computePodiums(snap, group) : null,
    medals: null,
    preview: null,
  };
}

export async function fetchDaily(_date?: string, bypass = false): Promise<DailyChallengeData> {
  const snap = loadSteamSnapshot(bypass);
  const daily = snap?.daily;
  if (!daily) {
    return {
      current: {
        date: new Date().toISOString().slice(0, 10),
        board: '',
        pfid: '',
        title: 'No Daily Snapshot Yet',
        preview: '',
        medals: [],
        startsAt: '',
        endsAt: '',
        final: false,
        entryCount: 0,
        rows: [],
      },
      archive: [],
    };
  }
  const workshopMatch = snap.workshop.find((m) => m.pfid === daily.pfid);
  const rows = toLeaderboardRows(daily.rows || [], snap, false);
  return {
    current: {
      date: daily.date,
      board: daily.board,
      pfid: daily.pfid,
      title: daily.title,
      preview: workshopMatch?.preview || '',
      medals: workshopMatch?.medals || [],
      startsAt: daily.startsAt,
      endsAt: daily.endsAt,
      final: daily.endsAt ? new Date(daily.endsAt).getTime() < Date.now() : false,
      entryCount: daily.entryCount || rows.length,
      rows,
    },
    archive: [],
  };
}

export async function fetchDailyStandings(bypass = false): Promise<DailyStandingPlayer[]> {
  const snap = loadSteamSnapshot(bypass);
  const daily = snap?.daily;
  if (!daily || !daily.rows?.length) return [];
  return daily.rows.slice(0, 100).map((r) => ({
    steamId: r.steamId,
    persona: getPersona(snap, r.steamId),
    avatar: getAvatar(snap, r.steamId),
    gold: r.rank === 1 ? 1 : 0,
    silver: r.rank === 2 ? 1 : 0,
    bronze: r.rank === 3 ? 1 : 0,
    podiums: r.rank <= 3 ? 1 : 0,
    top10: r.rank <= 10 ? 1 : 0,
    played: 1,
    playedRun: 1,
    winRun: r.rank === 1 ? 1 : 0,
  }));
}

export async function fetchPlayersIndex(bypass = false): Promise<PlayersIndexData> {
  const snap = loadSteamSnapshot(bypass);
  if (!snap) {
    return { tracks: 0, maps: 0, totalPlayers: 0, players: [] };
  }
  if (cachedPlayersIndex) {
    return cachedPlayersIndex;
  }

  const stats = new Map<string, GlobalPlayerStat>();
  const ensure = (steamId: string): GlobalPlayerStat => {
    let entry = stats.get(steamId);
    if (!entry) {
      entry = {
        steamId,
        persona: getPersona(snap, steamId),
        wrCircuit: 0,
        wrWorkshop: 0,
        wrAll: 0,
        podiumCircuit: 0,
        podiumWorkshop: 0,
        podiumAll: 0,
        top5Circuit: 0,
        top5Workshop: 0,
        top5All: 0,
        mapsFinished: 0,
      };
      stats.set(steamId, entry);
    }
    return entry;
  };

  let trackCount = 0;
  for (const [boardId, board] of Object.entries(snap.circuit)) {
    if (!CIRCUIT_TRACK_BOARDS.has(boardId)) continue;
    trackCount++;
    for (const r of board.rows || []) {
      const s = ensure(r.steamId);
      if (r.rank === 1) {
        s.wrCircuit++;
        s.wrAll++;
      }
      if (r.rank <= 3) {
        s.podiumCircuit++;
        s.podiumAll++;
      }
      if (r.rank <= 5) {
        s.top5Circuit++;
        s.top5All++;
      }
    }
  }

  for (const map of snap.workshop || []) {
    for (const r of map.rows || []) {
      const s = ensure(r.steamId);
      s.mapsFinished++;
      if (r.rank === 1) {
        s.wrWorkshop++;
        s.wrAll++;
      }
      if (r.rank <= 3) {
        s.podiumWorkshop++;
        s.podiumAll++;
      }
      if (r.rank <= 5) {
        s.top5Workshop++;
        s.top5All++;
      }
    }
  }

  const players = Array.from(stats.values()).sort(
    (a, b) => b.wrAll - a.wrAll || b.podiumAll - a.podiumAll || b.mapsFinished - a.mapsFinished
  );

  cachedPlayersById = stats;
  cachedPlayersIndex = {
    tracks: trackCount,
    maps: snap.workshop.length,
    totalPlayers: players.length,
    players,
  };
  return cachedPlayersIndex;
}

export async function fetchPlayerDetail(steamId: string, bypass = false): Promise<PlayerDetailData> {
  if (!/^\d{17}$/.test(steamId)) {
    throw new Error('Invalid 64-bit Steam ID.');
  }
  const snap = loadSteamSnapshot(bypass);
  const snapPlayer = snap?.players[steamId];
  const summary =
    snapPlayer?.persona && snapPlayer.avatar
      ? {
          steamId,
          persona: snapPlayer.persona,
          avatar: snapPlayer.avatar,
          profileUrl: snapPlayer.profileUrl || `https://steamcommunity.com/profiles/${steamId}/`,
        }
      : await fetchSteamPlayerSummary(steamId).catch(() => ({
          steamId,
          persona: getPersona(snap, steamId),
          avatar: getAvatar(snap, steamId),
          profileUrl: `https://steamcommunity.com/profiles/${steamId}/`,
        }));

  const persona = snapPlayer?.persona || summary.persona || steamId;
  const avatar = snapPlayer?.avatar ?? summary.avatar ?? null;
  const profileUrl = snapPlayer?.profileUrl || summary.profileUrl || `https://steamcommunity.com/profiles/${steamId}/`;

  const seasons: PlayerSeasonSummary[] = [];
  let runCount = 0;
  let holds = 0;
  const medals = { gold: 0, silver: 0, bronze: 0 };

  if (snap) {
    for (const group of ['Season 2', 'Season 1']) {
      const overallBoardId = group === 'Season 2' ? 'OverallLeaderboard_EASeason2' : 'OverallLeaderboard';
      const overallBoard = snap.circuit[overallBoardId];
      const overallRow = overallBoard?.rows?.find((r) => r.steamId === steamId) || null;
      const tracks: PlayerTrackFinish[] = [];
      let totalPoints = 0;

      for (const [boardId, label] of Object.entries(TRACK_LABELS)) {
        if (boardId.startsWith('OverallLeaderboard')) continue;
        const isS2 = boardId.includes('S2');
        if ((group === 'Season 2') !== isS2) continue;
        const board = snap.circuit[boardId];
        if (!board) continue;
        const row = board.rows?.find((r) => r.steamId === steamId) || null;
        const lead = board.rows?.[0]?.score ?? 0;
        if (row) {
          runCount++;
          if (row.rank === 1) {
            holds++;
            medals.gold++;
          } else if (row.rank === 2) {
            medals.silver++;
          } else if (row.rank === 3) {
            medals.bronze++;
          }
        }
        tracks.push({
          name: boardId,
          display: label,
          field: board.entryCount || board.rows?.length || 0,
          finish: row
            ? {
                rank: row.rank,
                score: row.score,
                lead,
                earned: null,
              }
            : null,
          points: 0,
        });
      }

      if (tracks.length > 0 || overallRow) {
        seasons.push({
          group,
          overall: overallRow ? { rank: overallRow.rank, score: overallRow.score } : null,
          tiers: [{ tier: 'All Tracks', tracks, points: totalPoints }],
        });
      }
    }
  }

  const workshopEntries: PlayerWorkshopEntry[] = [];
  const wsMedals = { wr: 0, author: 0, gold: 0, silver: 0, bronze: 0, none: 0 };
  let wsPodiums = 0;
  let wsNear = 0;
  const madeItems: WorkshopMapItem[] = [];
  const madeDetails: PlayerMadeMap[] = [];

  if (snap) {
    for (const map of getMadeByCid(snap).get(steamId) || []) {
      madeItems.push(toWorkshopMapItem(map, snap));
      const authorSec = map.medals?.length >= 4 ? map.medals[3] : null;
      const authorTicks = authorSec !== null ? authorSec * SCORE_SCALE : null;
      madeDetails.push({
        pfid: map.pfid,
        title: map.title,
        preview: map.preview,
        author: authorSec,
        runs: map.entryCount || map.rows?.length || 0,
        subs: map.subs || 0,
        beaten:
          authorTicks !== null && map.rows?.length
            ? map.rows.filter((r) => r.score <= authorTicks).length
            : 0,
        recordScore: map.rows?.[0]?.score ?? null,
        recordHolder: map.rows?.[0]
          ? { steamId: map.rows[0].steamId, persona: getPersona(snap, map.rows[0].steamId) }
          : null,
      });
    }
  }

  for (const map of snap?.workshop || []) {
    const row = map.rows?.find((r) => r.steamId === steamId);
    if (!row) continue;
    const lead = map.rows[0]?.score ?? row.score;
    const gap = row.score - lead;
    const earned = earnMedal(row.score, map.medals);
    if (row.rank === 1) wsMedals.wr++;
    if (earned === 'author') wsMedals.author++;
    else if (earned === 'gold') wsMedals.gold++;
    else if (earned === 'silver') wsMedals.silver++;
    else if (earned === 'bronze') wsMedals.bronze++;
    else wsMedals.none++;
    if (row.rank <= 3) wsPodiums++;
    if (row.rank > 3 && row.rank <= 10) wsNear++;

    workshopEntries.push({
      pfid: map.pfid,
      title: map.title,
      creator: map.creator,
      preview: map.preview,
      created: map.created,
      rank: row.rank,
      score: row.score,
      lead,
      gap,
      field: map.entryCount || map.rows.length,
      medal: earned,
      earned,
      holder: map.rows[0]
        ? { steamId: map.rows[0].steamId, persona: getPersona(snap, map.rows[0].steamId) }
        : null,
    });
  }

  await fetchPlayersIndex(false);
  const globalStats = cachedPlayersById?.get(steamId) || null;
  const dailyRow = snap?.daily?.rows?.find((r) => r.steamId === steamId) || null;
  const dailyEntries =
    snap?.daily && dailyRow
      ? [
          {
            date: snap.daily.date,
            pfid: snap.daily.pfid,
            title: snap.daily.title,
            rank: dailyRow.rank,
            score: dailyRow.score,
            lead: snap.daily.rows[0]?.score ?? dailyRow.score,
            field: snap.daily.entryCount || snap.daily.rows.length,
          },
        ]
      : [];

  return {
    steamId,
    persona,
    avatar,
    profileUrl,
    allSeasons: seasons[0]?.overall ?? null,
    medals,
    holds,
    runCount,
    totalTracks: Object.keys(CIRCUIT_TRACK_BOARDS).length
      ? CIRCUIT_TRACK_BOARDS.size
      : 20,
    seasons,
    workshop: workshopEntries,
    workshopStats: {
      mapsOnWorkshop: snap?.workshop.length ?? 0,
      mapsFinished: workshopEntries.length,
      podiums: wsPodiums,
      near: wsNear,
      medals: wsMedals,
    },
    globalStats,
    dailySummary: dailyRow
      ? {
          steamId,
          persona,
          avatar,
          gold: dailyRow.rank === 1 ? 1 : 0,
          silver: dailyRow.rank === 2 ? 1 : 0,
          bronze: dailyRow.rank === 3 ? 1 : 0,
          podiums: dailyRow.rank <= 3 ? 1 : 0,
          top10: dailyRow.rank <= 10 ? 1 : 0,
          played: 1,
          playedRun: 1,
          winRun: dailyRow.rank === 1 ? 1 : 0,
        }
      : null,
    daily: dailyEntries,
    made: madeItems,
    madeDetails,
    campaigns: [],
  };
}

export async function fetchCampaigns(bypass = false): Promise<CampaignSummary[]> {
  try {
    const collections = await fetchSteamPublicCollections(bypass);
    return collections.map((c) => ({
      slug: c.collectionId,
      title: c.title,
      creator: c.creatorName,
      mapCountText: `${c.mapIds.length} ${c.mapIds.length === 1 ? 'map' : 'maps'}`,
      playerCountText: 'Steam collection',
      leaderName: null,
      leaderPointsText: null,
      previews: c.maps.slice(0, 3).map((m) => m.preview).filter(Boolean),
    }));
  } catch {
    return [];
  }
}

export async function fetchCampaignDetail(slug: string, bypass = false): Promise<CampaignDetailData> {
  if (!/^\d{5,15}$/.test(slug)) {
    throw new Error('Invalid Steam collection ID.');
  }
  const collections = await fetchSteamPublicCollections(bypass);
  const found = collections.find((c) => c.collectionId === slug);
  if (!found) {
    throw new Error(`Steam Workshop collection #${slug} was not found.`);
  }
  return {
    slug: found.collectionId,
    title: found.title,
    creator: found.creatorName,
    creatorId: found.creatorId || null,
    maps: found.maps.map((m, idx) => ({
      pfid: m.pfid,
      no: String(idx + 1),
      name: m.title,
      pic: m.preview || null,
    })),
    topBars: [],
    rows: [],
    lead: null,
  };
}

function buildRankMap<T extends { steamId: string }>(
  sorted: T[],
  getMetric: (item: T) => number,
): Map<string, PlayerLeaderboardPosition<T>> {
  const map = new Map<string, PlayerLeaderboardPosition<T>>();
  const total = sorted.length;
  let lastMetric: number | null = null;
  let lastRank = 0;
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    const metric = getMetric(item);
    const rank = lastMetric !== null && metric === lastMetric ? lastRank : i + 1;
    lastMetric = metric;
    lastRank = rank;
    if (item.steamId && !map.has(item.steamId)) {
      map.set(item.steamId, { rank, total, entry: item });
    }
  }
  return map;
}

function lookupViewerRankings(
  ranks: CachedLeaderboardRankMaps | null,
  steamId?: string,
): ViewerLeaderboardRankings | null {
  if (!ranks || !steamId || !/^\d{17}$/.test(steamId)) return null;
  return {
    byWr: ranks.byWr.get(steamId) ?? null,
    byAuthor: ranks.byAuthor.get(steamId) ?? null,
    byPodiums: ranks.byPodiums.get(steamId) ?? null,
    byActive: ranks.byActive.get(steamId) ?? null,
    creators: ranks.creators.get(steamId) ?? null,
  };
}

export async function fetchPlayerStats(
  bypass = false,
  steamId?: string,
): Promise<PlayerStatsData> {
  const snap = loadSteamSnapshot(bypass);
  if (snap && cachedPlayerStats) {
    const viewerRankings = lookupViewerRankings(cachedLeaderboardRanks, steamId);
    return viewerRankings ? { ...cachedPlayerStats, viewerRankings } : cachedPlayerStats;
  }

  if (!snap) {
    const maps = await fetchAllMaps(false);
    const creators = await fetchCreators(false);
    return {
      asOf: null,
      totals: {
        rankedPlayers: 0,
        workshopMaps: maps.length,
        mapsWithRuns: 0,
        circuitTracks: 0,
        creators: creators.length,
        workshopRuns: 0,
        circuitRuns: 0,
        totalRuns: 0,
        authorBeatenRuns: 0,
        avgRunsPerMap: 0,
        avgMapsPerPlayer: 0,
      },
      medalBreakdown: { author: 0, gold: 0, silver: 0, bronze: 0, unranked: 0 },
      activityBuckets: [],
      leaders: { byWr: [], byAuthor: [], byPodiums: [], byActive: [] },
      topCreators: creators.sort((a, b) => b.mapsCount - a.mapsCount).slice(0, 10),
      mostPlayedMaps: [],
      unbeatenAuthorMaps: [],
      circuitTracks: [],
    };
  }

  const creators = await fetchCreators(false);
  const byPlayer = new Map<string, PlayerStatsLeader>();
  const ensure = (steamId: string): PlayerStatsLeader => {
    let entry = byPlayer.get(steamId);
    if (!entry) {
      entry = {
        steamId,
        persona: getPersona(snap, steamId),
        avatar: getAvatar(snap, steamId),
        wrAll: 0,
        wrCircuit: 0,
        wrWorkshop: 0,
        podiumAll: 0,
        authorMedals: 0,
        goldMedals: 0,
        workshopFinished: 0,
        circuitFinished: 0,
      };
      byPlayer.set(steamId, entry);
    }
    return entry;
  };

  let circuitRuns = 0;
  const circuitTracks: CircuitTrackStat[] = [];
  for (const [boardId, label] of Object.entries(TRACK_LABELS)) {
    if (boardId.startsWith('OverallLeaderboard')) continue;
    const board = snap.circuit[boardId];
    if (!board) continue;
    const rows = board.rows || [];
    const runCount = board.entryCount || rows.length;
    circuitRuns += runCount;
    for (const r of rows) {
      const p = ensure(r.steamId);
      p.circuitFinished++;
      if (r.rank === 1) {
        p.wrCircuit++;
        p.wrAll++;
      }
      if (r.rank <= 3) p.podiumAll++;
    }
    const lead = rows[0];
    circuitTracks.push({
      boardId,
      label,
      group: board.group || (boardId.includes('S2') ? 'Season 2' : 'Season 1'),
      runs: runCount,
      bestScore: lead ? lead.score : null,
      leaderSteamId: lead ? lead.steamId : null,
      leaderPersona: lead ? getPersona(snap, lead.steamId) : null,
    });
  }

  const medalBreakdown = { author: 0, gold: 0, silver: 0, bronze: 0, unranked: 0 };
  let workshopRuns = 0;
  let mapsWithRuns = 0;
  const mapHighlights: WorkshopMapHighlight[] = [];
  const unbeatenAuthorMaps: WorkshopMapHighlight[] = [];

  for (const map of snap.workshop) {
    const rows = map.rows || [];
    const runCount = map.entryCount || rows.length;
    workshopRuns += runCount;
    if (rows.length > 0) mapsWithRuns++;

    const medals = Array.isArray(map.medals) ? map.medals : [];
    const authorSec = medals.length >= 4 ? medals[3] : null;
    const authorTicks = authorSec !== null ? authorSec * SCORE_SCALE : null;
    let mapAuthorBeaten = 0;

    for (const r of rows) {
      const p = ensure(r.steamId);
      p.workshopFinished++;
      if (r.rank === 1) {
        p.wrWorkshop++;
        p.wrAll++;
      }
      if (r.rank <= 3) p.podiumAll++;

      const m = earnMedal(r.score, medals);
      if (m === 'author') {
        medalBreakdown.author++;
        p.authorMedals++;
        mapAuthorBeaten++;
      } else if (m === 'gold') {
        medalBreakdown.gold++;
        p.goldMedals++;
      } else if (m === 'silver') {
        medalBreakdown.silver++;
      } else if (m === 'bronze') {
        medalBreakdown.bronze++;
      } else {
        medalBreakdown.unranked++;
      }
    }

    const lead = rows[0];
    const highlight: WorkshopMapHighlight = {
      pfid: map.pfid,
      title: map.title,
      creator: map.creator,
      preview: map.preview,
      runs: runCount,
      authorSec,
      authorBeaten: mapAuthorBeaten,
      recordScore: lead ? lead.score : null,
      recordHolderSteamId: lead ? lead.steamId : null,
      recordHolderPersona: lead ? getPersona(snap, lead.steamId) : null,
    };
    mapHighlights.push(highlight);

    if (authorTicks !== null && rows.length >= 5 && mapAuthorBeaten === 0) {
      unbeatenAuthorMaps.push(highlight);
    }
  }

  const allPlayers = Array.from(byPlayer.values());
  const bucketDefs: Array<[string, (n: number) => boolean]> = [
    ['1 map', (n) => n === 1],
    ['2–5 maps', (n) => n >= 2 && n <= 5],
    ['6–20 maps', (n) => n >= 6 && n <= 20],
    ['21–50 maps', (n) => n >= 21 && n <= 50],
    ['51–100 maps', (n) => n >= 51 && n <= 100],
    ['100+ maps', (n) => n > 100],
  ];
  const activityBuckets: PlayerActivityBucket[] = bucketDefs.map(([label, test]) => ({
    label,
    players: allPlayers.filter((p) => test(p.workshopFinished)).length,
  }));

  const wsPlayers = allPlayers.filter((p) => p.workshopFinished > 0);
  const totalWsFinishes = wsPlayers.reduce((sum, p) => sum + p.workshopFinished, 0);

  const sortedCreators = [...creators].sort(
    (a, b) => b.totalRuns - a.totalRuns || b.mapsCount - a.mapsCount,
  );
  const topCreators = sortedCreators.slice(0, 10);

  const sortedByWr = [...allPlayers].sort((a, b) => b.wrAll - a.wrAll || b.podiumAll - a.podiumAll);
  const sortedByAuthor = [...allPlayers].sort(
    (a, b) => b.authorMedals - a.authorMedals || b.wrAll - a.wrAll,
  );
  const sortedByPodiums = [...allPlayers].sort(
    (a, b) => b.podiumAll - a.podiumAll || b.wrAll - a.wrAll,
  );
  const sortedByActive = [...allPlayers].sort(
    (a, b) =>
      b.workshopFinished + b.circuitFinished - (a.workshopFinished + a.circuitFinished) ||
      b.wrAll - a.wrAll,
  );

  cachedLeaderboardRanks = {
    byWr: buildRankMap(sortedByWr, (p) => p.wrAll),
    byAuthor: buildRankMap(sortedByAuthor, (p) => p.authorMedals),
    byPodiums: buildRankMap(sortedByPodiums, (p) => p.podiumAll),
    byActive: buildRankMap(sortedByActive, (p) => p.workshopFinished + p.circuitFinished),
    creators: buildRankMap(sortedCreators, (c) => c.totalRuns),
  };

  const mostPlayedMaps = [...mapHighlights]
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 8);

  const unbeatenSorted = unbeatenAuthorMaps
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 8);

  cachedPlayerStats = {
    asOf: snap.fetchedAt,
    totals: {
      rankedPlayers: allPlayers.length,
      workshopMaps: snap.workshop.length,
      mapsWithRuns,
      circuitTracks: circuitTracks.length,
      creators: creators.length,
      workshopRuns,
      circuitRuns,
      totalRuns: workshopRuns + circuitRuns,
      authorBeatenRuns: medalBreakdown.author,
      avgRunsPerMap: mapsWithRuns > 0 ? Math.round(workshopRuns / mapsWithRuns) : 0,
      avgMapsPerPlayer:
        wsPlayers.length > 0 ? Number((totalWsFinishes / wsPlayers.length).toFixed(1)) : 0,
    },
    medalBreakdown,
    activityBuckets,
    leaders: {
      byWr: sortedByWr.slice(0, 10),
      byAuthor: sortedByAuthor.slice(0, 10),
      byPodiums: sortedByPodiums.slice(0, 10),
      byActive: sortedByActive.slice(0, 10),
    },
    topCreators,
    mostPlayedMaps,
    unbeatenAuthorMaps: unbeatenSorted,
    circuitTracks,
  };

  const viewerRankings = lookupViewerRankings(cachedLeaderboardRanks, steamId);
  return viewerRankings ? { ...cachedPlayerStats, viewerRankings } : cachedPlayerStats;
}

export async function fetchCreators(bypass = false): Promise<CreatorStat[]> {
  const snap = loadSteamSnapshot(bypass);
  if (snap && cachedCreators) {
    return cachedCreators;
  }
  const maps = await fetchAllMaps(false);
  const byCreator = new Map<string, CreatorStat & { topSessions: number }>();
  for (const m of maps) {
    const key = m.cid || m.creator;
    if (!key) continue;
    let entry = byCreator.get(key);
    if (!entry) {
      entry = {
        steamId: m.cid,
        persona: m.creator || m.cid,
        mapsCount: 0,
        totalPlays: 0,
        totalRuns: 0,
        totalAuthorBeaten: 0,
        unbeatenMaps: 0,
        topMapTitle: m.title,
        topMapPfid: m.pfid,
        topMapPreview: m.preview,
        newestCreated: m.created,
        topSessions: m.sessions,
      };
      byCreator.set(key, entry);
    }
    entry.mapsCount++;
    entry.totalPlays += m.sessions;
    entry.totalRuns += m.entryCount;
    entry.totalAuthorBeaten += m.authorBeaten ?? 0;
    if (m.authorBeaten === 0 && m.entryCount > 0) entry.unbeatenMaps++;
    if (m.created > entry.newestCreated) entry.newestCreated = m.created;
    if (m.sessions > entry.topSessions) {
      entry.topSessions = m.sessions;
      entry.topMapTitle = m.title;
      entry.topMapPfid = m.pfid;
      entry.topMapPreview = m.preview;
    }
  }
  const result = Array.from(byCreator.values()).map(({ topSessions: _top, ...rest }) => rest);
  if (snap) {
    cachedCreators = result;
  }
  return result;
}

export async function fetchOverview(bypass = false): Promise<OverviewData> {
  const snap = loadSteamSnapshot(bypass);
  const [maps, playersIndex, campaigns, livePlayers] = await Promise.all([
    fetchAllMaps(snap ? false : bypass),
    fetchPlayersIndex(false),
    fetchCampaigns(bypass),
    snap ? Promise.resolve(0) : fetchSteamCurrentPlayers().catch(() => 0),
  ]);
  const trending = [...maps]
    .sort((a, b) => (b.weekPlays || 0) - (a.weekPlays || 0) || b.sessions - a.sessions)
    .slice(0, 6);

  const circuitData = snap?.circuit['OverallLeaderboard_EASeason2']
    ? await fetchCircuitBoard('OverallLeaderboard_EASeason2', false, 10)
    : null;
  const dailyData = snap?.daily ? await fetchDaily(undefined, false) : null;

  return {
    asOf: snap?.fetchedAt ?? null,
    fetchedAt: new Date().toISOString(),
    sourceUrl: 'https://steamcommunity.com/app/3339810/workshop/',
    trending,
    shelves: [],
    campaigns,
    daily: dailyData?.current ?? null,
    circuit: circuitData
      ? {
          title: circuitData.title,
          countText: circuitData.countText,
          topBars: circuitData.topBars,
          rows: circuitData.rows.slice(0, 10),
          tracks: circuitData.tracks,
          pods: circuitData.pods,
        }
      : null,
    totals: {
      tracks: playersIndex.tracks,
      maps: maps.length,
      players: snap ? playersIndex.totalPlayers : livePlayers,
    },
  };
}

export function getPlayerWorkshopStatusMap(
  steamId: string,
  bypass = false,
): Map<string, { rank: number; earned: string }> {
  const result = new Map<string, { rank: number; earned: string }>();
  if (!/^\d{17}$/.test(steamId)) return result;
  const snap = loadSteamSnapshot(bypass);
  if (!snap) return result;
  for (const map of snap.workshop) {
    const row = map.rows?.find((r) => r.steamId === steamId);
    if (!row) continue;
    result.set(map.pfid, { rank: row.rank, earned: earnMedal(row.score, map.medals) });
  }
  return result;
}

export async function fetchPlayerMedalHunter(
  steamId: string,
  bypass = false,
): Promise<PlayerMedalHunterData> {
  if (!/^\d{17}$/.test(steamId)) {
    throw new Error('Invalid 64-bit Steam ID.');
  }
  const snap = loadSteamSnapshot(bypass);
  if (!snap) {
    return {
      steamId,
      closestAuthor: [],
      closestWr: [],
      unplayedPopular: [],
    };
  }

  const closestAuthor: MedalHunterItem[] = [];
  const closestWr: MedalHunterItem[] = [];
  const unplayedPopular: MedalHunterItem[] = [];

  for (const map of snap.workshop) {
    const rows = map.rows || [];
    const field = map.entryCount || rows.length;
    const row = rows.find((r) => r.steamId === steamId);
    const lead = rows[0] ?? null;
    const holderPersona = lead ? getPersona(snap, lead.steamId) : null;

    if (!row) {
      if (field > 0) {
        unplayedPopular.push({
          pfid: map.pfid,
          title: map.title,
          creator: map.creator,
          preview: map.preview,
          rank: null,
          field,
          score: null,
          targetScore: lead ? lead.score : null,
          gap: null,
          earned: null,
          holderPersona,
        });
      }
      continue;
    }

    const earned = earnMedal(row.score, map.medals);
    const authorSec = Array.isArray(map.medals) && map.medals.length >= 4 ? map.medals[3] : null;
    const authorTicks = authorSec !== null && authorSec > 0 ? Math.round(authorSec * SCORE_SCALE) : null;

    if (authorTicks !== null && row.score > authorTicks) {
      closestAuthor.push({
        pfid: map.pfid,
        title: map.title,
        creator: map.creator,
        preview: map.preview,
        rank: row.rank,
        field,
        score: row.score,
        targetScore: authorTicks,
        gap: row.score - authorTicks,
        earned,
        holderPersona,
      });
    }

    if (row.rank > 1 && lead && row.score > lead.score) {
      closestWr.push({
        pfid: map.pfid,
        title: map.title,
        creator: map.creator,
        preview: map.preview,
        rank: row.rank,
        field,
        score: row.score,
        targetScore: lead.score,
        gap: row.score - lead.score,
        earned,
        holderPersona,
      });
    }
  }

  closestAuthor.sort((a, b) => (a.gap ?? Number.MAX_SAFE_INTEGER) - (b.gap ?? Number.MAX_SAFE_INTEGER));
  closestWr.sort((a, b) => (a.gap ?? Number.MAX_SAFE_INTEGER) - (b.gap ?? Number.MAX_SAFE_INTEGER));
  unplayedPopular.sort((a, b) => b.field - a.field);

  return {
    steamId,
    closestAuthor: closestAuthor.slice(0, 15),
    closestWr: closestWr.slice(0, 15),
    unplayedPopular: unplayedPopular.slice(0, 15),
  };
}
