export type Top3Tuple = [steamId: string, persona: string, score: number];

export interface WorkshopMapItem {
  pfid: string;
  title: string;
  creator: string;
  cid: string;
  preview: string;
  created: number;
  author: number | null;
  entryCount: number;
  sessions: number;
  top3: Top3Tuple[];
  gap13: number | null;
  crowd: number | null;
  authorBeaten: number | null;
  weekPlays?: number;
  votesUp?: number;
  votesDown?: number;
}

export interface LeaderboardRow {
  rank: number;
  steamId: string;
  persona: string;
  avatar: string | null;
  score: number;
  ahead: number | null;
  skin: string | null;
  race?: boolean;
}

export interface MapDetail {
  pfid: string;
  title: string;
  creator: string;
  creatorId: string | null;
  preview: string;
  record: number | null;
  medals: number[] | null;
  runs: string | null;
  plays: string | null;
  published: string | null;
  steamWorkshopUrl: string;
  rows: LeaderboardRow[];
}

export interface CircuitTrackStrip {
  name: string;
  boardId: string;
  href: string;
  img: string | null;
  label: string;
  bestTime: string;
  runs: string;
  active: boolean;
}

export interface CircuitSeasonTab {
  label: string;
  boardId: string;
  meta: string;
  active: boolean;
}

export interface CircuitTopBar {
  steamId: string;
  persona: string;
  scoreText: string;
  widthPct: number;
}

export interface CircuitPodiumCounts {
  gold: number;
  silver: number;
  bronze: number;
}

export interface CircuitBoardData {
  boardId: string;
  title: string;
  kind: string;
  group: string;
  countText: string;
  isOverall: boolean;
  seasons: CircuitSeasonTab[];
  tracks: CircuitTrackStrip[];
  topBars: CircuitTopBar[];
  rows: LeaderboardRow[];
  lead: number | null;
  pods: Record<string, CircuitPodiumCounts> | null;
  medals?: number[] | null;
  preview?: string | null;
}

export interface DailyArchiveEntry {
  date: string;
  pfid: string;
  title: string;
  preview: string;
  startsAt: string;
  endsAt: string;
  final: boolean;
  entryCount: number;
  winner: {
    steamId: string;
    persona: string;
    avatar: string | null;
    score: number;
  } | null;
}

export interface DailyChallengeData {
  current: {
    date: string;
    board: string;
    pfid: string;
    title: string;
    preview: string;
    medals: number[];
    startsAt: string;
    endsAt: string;
    final: boolean;
    entryCount: number;
    rows: LeaderboardRow[];
  };
  archive: DailyArchiveEntry[];
}

export interface DailyStandingPlayer {
  steamId: string;
  persona: string;
  avatar: string | null;
  gold: number;
  silver: number;
  bronze: number;
  podiums: number;
  top10: number;
  played: number;
  playedRun: number;
  winRun: number;
}

export interface GlobalPlayerStat {
  steamId: string;
  persona: string;
  wrCircuit: number;
  wrWorkshop: number;
  wrAll: number;
  podiumCircuit: number;
  podiumWorkshop: number;
  podiumAll: number;
  top5Circuit: number;
  top5Workshop: number;
  top5All: number;
  mapsFinished: number;
}

export interface PlayersIndexData {
  tracks: number;
  maps: number;
  totalPlayers: number;
  players: GlobalPlayerStat[];
}

export interface PlayerTrackFinish {
  name: string;
  display: string;
  field: number;
  finish: {
    rank: number;
    score: number;
    lead: number;
    earned: string | null;
  } | null;
  points: number;
}

export interface PlayerSeasonSummary {
  group: string;
  overall: {
    rank: number;
    score: number;
  } | null;
  tiers: {
    tier: string;
    tracks: PlayerTrackFinish[];
    points: number;
  }[];
}

export interface PlayerWorkshopEntry {
  pfid: string;
  title: string;
  creator: string;
  preview: string;
  created: number;
  rank: number;
  score: number;
  lead: number;
  gap: number;
  field: number;
  medal: string;
  earned: string | null;
  holder: {
    steamId: string;
    persona: string;
  } | null;
}

export interface PlayerWorkshopStats {
  mapsOnWorkshop: number;
  mapsFinished: number;
  podiums: number;
  near: number;
  medals: {
    wr: number;
    author: number;
    gold: number;
    silver: number;
    bronze: number;
    none: number;
  };
}

export interface PlayerDailyEntry {
  date: string;
  pfid: string;
  title: string;
  rank: number;
  score: number;
  lead: number;
  field: number;
}

export interface PlayerCampaignStanding {
  slug: string;
  title: string;
  creator: string;
  creatorId: string | null;
  totalMaps: number;
  finished: number;
  players: number;
  rank: number;
  score: number;
  preview: string | null;
}

export interface PlayerMadeMap {
  pfid: string;
  title: string;
  preview: string;
  author: number | null;
  runs: number;
  subs: number;
  beaten: number;
  recordScore: number | null;
  recordHolder: {
    steamId: string;
    persona: string;
  } | null;
}

export interface PlayerStatsLeader {
  steamId: string;
  persona: string;
  avatar: string | null;
  wrAll: number;
  wrCircuit: number;
  wrWorkshop: number;
  podiumAll: number;
  authorMedals: number;
  goldMedals: number;
  workshopFinished: number;
  circuitFinished: number;
}

export interface PlayerActivityBucket {
  label: string;
  players: number;
}

export interface CircuitTrackStat {
  boardId: string;
  label: string;
  group: string;
  runs: number;
  bestScore: number | null;
  leaderSteamId: string | null;
  leaderPersona: string | null;
}

export interface WorkshopMapHighlight {
  pfid: string;
  title: string;
  creator: string;
  preview: string;
  runs: number;
  authorSec: number | null;
  authorBeaten: number;
  recordScore: number | null;
  recordHolderSteamId: string | null;
  recordHolderPersona: string | null;
}

export interface PlayerLeaderboardPosition<T> {
  rank: number;
  total: number;
  entry: T;
}

export interface ViewerLeaderboardRankings {
  byWr: PlayerLeaderboardPosition<PlayerStatsLeader> | null;
  byAuthor: PlayerLeaderboardPosition<PlayerStatsLeader> | null;
  byPodiums: PlayerLeaderboardPosition<PlayerStatsLeader> | null;
  byActive: PlayerLeaderboardPosition<PlayerStatsLeader> | null;
  creators: PlayerLeaderboardPosition<CreatorStat> | null;
}

export interface PlayerStatsData {
  asOf: string | null;
  totals: {
    rankedPlayers: number;
    workshopMaps: number;
    mapsWithRuns: number;
    circuitTracks: number;
    creators: number;
    workshopRuns: number;
    circuitRuns: number;
    totalRuns: number;
    authorBeatenRuns: number;
    avgRunsPerMap: number;
    avgMapsPerPlayer: number;
  };
  medalBreakdown: {
    author: number;
    gold: number;
    silver: number;
    bronze: number;
    unranked: number;
  };
  activityBuckets: PlayerActivityBucket[];
  leaders: {
    byWr: PlayerStatsLeader[];
    byAuthor: PlayerStatsLeader[];
    byPodiums: PlayerStatsLeader[];
    byActive: PlayerStatsLeader[];
  };
  topCreators: CreatorStat[];
  mostPlayedMaps: WorkshopMapHighlight[];
  unbeatenAuthorMaps: WorkshopMapHighlight[];
  circuitTracks: CircuitTrackStat[];
  viewerRankings?: ViewerLeaderboardRankings | null;
}

export interface CreatorStat {
  steamId: string;
  persona: string;
  mapsCount: number;
  totalPlays: number;
  totalRuns: number;
  totalAuthorBeaten: number;
  unbeatenMaps: number;
  topMapTitle: string;
  topMapPfid: string;
  topMapPreview: string;
  newestCreated: number;
}

export interface PlayerDetailData {
  steamId: string;
  persona: string;
  avatar: string | null;
  profileUrl: string;
  allSeasons: {
    rank: number;
    score: number;
  } | null;
  medals: {
    gold: number;
    silver: number;
    bronze: number;
  };
  holds: number;
  runCount: number;
  totalTracks: number;
  seasons: PlayerSeasonSummary[];
  workshop: PlayerWorkshopEntry[];
  workshopStats: PlayerWorkshopStats;
  globalStats: GlobalPlayerStat | null;
  dailySummary: DailyStandingPlayer | null;
  daily: PlayerDailyEntry[];
  made: WorkshopMapItem[];
  madeDetails?: PlayerMadeMap[];
  campaigns?: PlayerCampaignStanding[];
}

export interface CampaignSummary {
  slug: string;
  title: string;
  creator: string;
  mapCountText: string;
  playerCountText: string;
  leaderName: string | null;
  leaderPointsText: string | null;
  previews: string[];
}

export interface CampaignDetailData {
  slug: string;
  title: string;
  creator: string;
  creatorId: string | null;
  maps: {
    pfid: string;
    no: string;
    name: string | null;
    pic: string | null;
  }[];
  topBars: CircuitTopBar[];
  rows: LeaderboardRow[];
  lead: number | null;
}

export interface OverviewData {
  asOf: string | null;
  fetchedAt: string;
  sourceUrl: string;
  trending: WorkshopMapItem[];
  shelves: WorkshopMapItem[][];
  campaigns: CampaignSummary[];
  daily: DailyChallengeData['current'] | null;
  circuit: {
    title: string;
    countText: string;
    topBars: CircuitTopBar[];
    rows: LeaderboardRow[];
    tracks: CircuitTrackStrip[];
    pods?: Record<string, CircuitPodiumCounts> | null;
  } | null;
  totals: {
    tracks: number;
    maps: number;
    players: number;
  };
}

export interface MedalHunterItem {
  pfid: string;
  title: string;
  creator: string;
  preview: string;
  rank: number | null;
  field: number;
  score: number | null;
  targetScore: number | null;
  gap: number | null;
  earned: string | null;
  holderPersona: string | null;
}

export interface PlayerMedalHunterData {
  steamId: string;
  closestAuthor: MedalHunterItem[];
  closestWr: MedalHunterItem[];
  unplayedPopular: MedalHunterItem[];
}

export interface PinnedRival {
  steamId: string;
  persona: string;
  avatar: string | null;
  pinnedAt: string;
}

export interface ProgressSnapshotEntry {
  asOf: string;
  overallRank: number | null;
  overallScore: number | null;
  wrAll: number;
  authorMedals: number;
  podiumAll: number;
  mapsFinished: number;
  circuitRuns: number;
  wrRank: number | null;
  authorRank: number | null;
  podiumRank: number | null;
  activeRank: number | null;
}
