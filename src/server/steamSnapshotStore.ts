import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  OverviewData,
  PlayerDetailData,
  PlayerMadeMap,
  PlayerSeasonSummary,
  PlayersIndexData,
  PlayerTrackFinish,
  PlayerWorkshopEntry,
  PrefabItem,
  Top3Tuple,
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

let cachedMtimeMs = -1;
let cachedSnapshot: SteamSnapshotFile | null = null;

export function loadSteamSnapshot(bypassCache = false): SteamSnapshotFile | null {
  try {
    if (!fs.existsSync(SNAPSHOT_PATH)) {
      cachedMtimeMs = -1;
      cachedSnapshot = null;
      return null;
    }
    const stat = fs.statSync(SNAPSHOT_PATH);
    if (!bypassCache && cachedSnapshot && stat.mtimeMs === cachedMtimeMs) {
      return cachedSnapshot;
    }
    const raw = fs.readFileSync(SNAPSHOT_PATH, 'utf8');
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
    cachedSnapshot = normalized;
    return normalized;
  } catch {
    return null;
  }
}

export function getSnapshotStatus() {
  const snap = loadSteamSnapshot();
  return {
    appId: BALLEST_APP_ID,
    steamApiKeyConfigured: hasSteamApiKey(),
    collectorSnapshotPresent: Boolean(snap),
    snapshotFetchedAt: snap?.fetchedAt ?? null,
    snapshotMaps: snap?.workshop.length ?? 0,
    snapshotPlayers: snap ? Object.keys(snap.players).length : 0,
    snapshotBoards: snap ? Object.keys(snap.circuit).length : 0,
  };
}

function formatScoreMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const minutes = Math.floor(safe / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1_000);
  const rem = safe % 1_000;
  if (minutes > 0) {
    return `${minutes}:${String(seconds).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
  }
  return `${seconds}.${String(rem).padStart(3, '0')}`;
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
  isPoints = false
): LeaderboardRow[] {
  const leaderScore = rows.length > 0 ? rows[0].score : null;
  return rows.map((r, idx) => ({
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
  const authorMs = authorSec !== null ? authorSec * 1000 : null;
  const authorBeaten =
    authorMs !== null && rows.length > 0
      ? rows.filter((r) => r.score <= authorMs).length
      : rows.length > 0
        ? 0
        : null;
  const crowd =
    rows.length >= 10 && rows[0].score > 0
      ? Number(((rows[Math.min(9, rows.length - 1)].score - rows[0].score) / 1000).toFixed(3))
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

function earnMedal(scoreMs: number, medals: number[] | null | undefined): string {
  if (!medals || medals.length === 0) return 'none';
  const sec = scoreMs / 1000;
  if (medals.length >= 4 && sec <= medals[3]) return 'author';
  if (medals.length >= 3 && sec <= medals[2]) return 'gold';
  if (medals.length >= 2 && sec <= medals[1]) return 'silver';
  if (medals.length >= 1 && sec <= medals[0]) return 'bronze';
  return 'none';
}

function computePodiums(snap: SteamSnapshotFile, groupFilter?: string): Record<string, CircuitPodiumCounts> {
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
  return pods;
}

export async function fetchAllMaps(bypass = false): Promise<WorkshopMapItem[]> {
  const snap = loadSteamSnapshot(bypass);
  if (snap && snap.workshop.length > 0) {
    return snap.workshop.map((item) => toWorkshopMapItem(item, snap));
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

export async function fetchMapDetail(pfid: string, bypass = false): Promise<MapDetail> {
  if (!/^\d{5,15}$/.test(pfid)) {
    throw new Error('Invalid Workshop map ID.');
  }
  const snap = loadSteamSnapshot(bypass);
  const snapItem = snap?.workshop.find((m) => m.pfid === pfid);
  if (snapItem) {
    const rows = toLeaderboardRows(snapItem.rows || [], snap, false);
    const createdDate =
      snapItem.created > 0 ? new Date(snapItem.created * 1000).toISOString().slice(0, 10) : null;
    return {
      pfid: snapItem.pfid,
      title: snapItem.title,
      creator: snapItem.creator,
      creatorId: snapItem.cid || null,
      preview: snapItem.preview,
      record: rows.length > 0 ? rows[0].score : null,
      medals: snapItem.medals?.length ? snapItem.medals : null,
      runs: String(snapItem.entryCount || rows.length),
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

export async function fetchCircuitBoard(boardId: string, bypass = false): Promise<CircuitBoardData> {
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
      meta: `${snap?.circuit['OverallLeaderboard_EASeason2']?.entryCount ?? 0} players`,
      active: group === 'Season 2',
    },
    {
      label: 'Season 1',
      boardId: 'OverallLeaderboard',
      meta: `${snap?.circuit['OverallLeaderboard']?.entryCount ?? 0} players`,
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
        bestTime: tb?.rows?.[0] ? formatScoreMs(tb.rows[0].score) : '—',
        runs: tb ? `${tb.entryCount.toLocaleString()} runs` : 'No snapshot',
        active: id === safeBoardId,
      };
    });

  const rows = board ? toLeaderboardRows(board.rows || [], snap, isOverall) : [];
  const maxScore = rows.length > 0 ? Math.max(...rows.slice(0, 5).map((r) => r.score), 1) : 1;
  const topBars: CircuitTopBar[] = rows.slice(0, 5).map((r) => ({
    steamId: r.steamId,
    persona: r.persona,
    scoreText: isOverall ? r.score.toLocaleString() : formatScoreMs(r.score),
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

  return {
    tracks: trackCount,
    maps: snap.workshop.length,
    totalPlayers: players.length,
    players,
  };
}

export async function fetchPlayerDetail(steamId: string, bypass = false): Promise<PlayerDetailData> {
  if (!/^\d{17}$/.test(steamId)) {
    throw new Error('Invalid 64-bit Steam ID.');
  }
  const snap = loadSteamSnapshot(bypass);
  const summary = await fetchSteamPlayerSummary(steamId).catch(() => ({
    steamId,
    persona: getPersona(snap, steamId),
    avatar: getAvatar(snap, steamId),
    profileUrl: `https://steamcommunity.com/profiles/${steamId}/`,
  }));

  const persona = snap?.players[steamId]?.persona || summary.persona || steamId;
  const avatar = snap?.players[steamId]?.avatar ?? summary.avatar ?? null;
  const profileUrl = snap?.players[steamId]?.profileUrl || `https://steamcommunity.com/profiles/${steamId}/`;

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

  for (const map of snap?.workshop || []) {
    if (map.cid === steamId) {
      madeItems.push(toWorkshopMapItem(map, snap));
      const authorSec = map.medals?.length >= 4 ? map.medals[3] : null;
      const authorMs = authorSec !== null ? authorSec * 1000 : null;
      madeDetails.push({
        pfid: map.pfid,
        title: map.title,
        preview: map.preview,
        author: authorSec,
        runs: map.entryCount || map.rows?.length || 0,
        subs: map.subs || 0,
        beaten:
          authorMs !== null && map.rows?.length
            ? map.rows.filter((r) => r.score <= authorMs).length
            : 0,
        recordScore: map.rows?.[0]?.score ?? null,
        recordHolder: map.rows?.[0]
          ? { steamId: map.rows[0].steamId, persona: getPersona(snap, map.rows[0].steamId) }
          : null,
      });
    }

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

  const playersIndex = await fetchPlayersIndex(false);
  const globalStats = playersIndex.players.find((p) => p.steamId === steamId) || null;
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

export async function fetchPrefabs(_bypass = false): Promise<PrefabItem[]> {
  return [];
}

export async function fetchCreators(bypass = false): Promise<CreatorStat[]> {
  const maps = await fetchAllMaps(bypass);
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
  return Array.from(byCreator.values()).map(({ topSessions: _top, ...rest }) => rest);
}

export async function fetchOverview(bypass = false): Promise<OverviewData> {
  const snap = loadSteamSnapshot(bypass);
  const [maps, playersIndex, campaigns, livePlayers] = await Promise.all([
    fetchAllMaps(bypass),
    fetchPlayersIndex(bypass),
    fetchCampaigns(bypass),
    snap ? Promise.resolve(0) : fetchSteamCurrentPlayers().catch(() => 0),
  ]);
  const trending = [...maps]
    .sort((a, b) => (b.weekPlays || 0) - (a.weekPlays || 0) || b.sessions - a.sessions)
    .slice(0, 6);

  const circuitData = snap?.circuit['OverallLeaderboard_EASeason2']
    ? await fetchCircuitBoard('OverallLeaderboard_EASeason2', bypass)
    : null;
  const dailyData = snap?.daily ? await fetchDaily(undefined, bypass) : null;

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
