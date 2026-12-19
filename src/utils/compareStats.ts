import type {
  PlayerDailyEntry,
  PlayerDetailData,
  PlayerWorkshopEntry,
} from '../types/ballest';

export type MatchWinner = 'a' | 'b' | 'tie' | 'none';

export interface EarnedMedalBreakdown {
  author: number;
  gold: number;
  silver: number;
  bronze: number;
  none: number;
  total: number;
}

export interface CircuitTrackMatchup {
  name: string;
  display: string;
  season: string;
  tier: string;
  field: number;
  a: { rank: number; score: number; earned: string | null; points: number } | null;
  b: { rank: number; score: number; earned: string | null; points: number } | null;
  /** a.score - b.score (negative means A is faster) */
  diff: number | null;
  absDiff: number;
  winner: MatchWinner;
}

export interface CircuitMatchupSummary {
  tracks: CircuitTrackMatchup[];
  seasons: string[];
  totalTracks: number;
  sharedCount: number;
  aWins: number;
  bWins: number;
  ties: number;
  onlyA: number;
  onlyB: number;
  neither: number;
  /** Sum of (b.score - a.score) across shared tracks; positive means A is faster overall */
  netGapForA: number;
  avgGapForA: number;
}

export interface WorkshopMapMatchup {
  pfid: string;
  title: string;
  creator: string;
  preview: string;
  created: number;
  a: PlayerWorkshopEntry;
  b: PlayerWorkshopEntry;
  /** a.score - b.score (negative means A is faster) */
  diff: number;
  absDiff: number;
  winner: 'a' | 'b' | 'tie';
}

export interface WorkshopMatchupSummary {
  shared: WorkshopMapMatchup[];
  sharedCount: number;
  aWins: number;
  bWins: number;
  ties: number;
  onlyA: number;
  onlyB: number;
  /** Sum of (b.score - a.score) across shared maps; positive means A is faster overall */
  netGapForA: number;
  avgGapForA: number;
  biggestALead: WorkshopMapMatchup | null;
  biggestBLead: WorkshopMapMatchup | null;
  closestBattle: WorkshopMapMatchup | null;
}

export interface DailyMatchupRow {
  key: string;
  date: string;
  pfid: string;
  title: string;
  a: PlayerDailyEntry;
  b: PlayerDailyEntry;
  /** a.score - b.score (negative means A is faster; null if either score missing) */
  diff: number | null;
  winner: 'a' | 'b' | 'tie';
}

export interface DailyMatchupSummary {
  shared: DailyMatchupRow[];
  sharedCount: number;
  aWins: number;
  bWins: number;
  ties: number;
  onlyA: number;
  onlyB: number;
}

export function countCircuitTrackMedals(data: PlayerDetailData): EarnedMedalBreakdown {
  let author = 0;
  let gold = 0;
  let silver = 0;
  let bronze = 0;
  let none = 0;

  for (const season of data.seasons) {
    for (const tier of season.tiers) {
      for (const track of tier.tracks) {
        if (!track.finish) continue;
        const earned = track.finish.earned;
        if (earned === 'author') author++;
        else if (earned === 'gold') gold++;
        else if (earned === 'silver') silver++;
        else if (earned === 'bronze') bronze++;
        else none++;
      }
    }
  }

  return {
    author,
    gold,
    silver,
    bronze,
    none,
    total: author + gold + silver + bronze,
  };
}

export function buildCircuitMatchup(
  aData: PlayerDetailData,
  bData: PlayerDetailData
): CircuitMatchupSummary {
  const map = new Map<string, CircuitTrackMatchup>();
  const seasonOrder: string[] = [];

  const registerSeason = (group: string) => {
    if (!seasonOrder.includes(group)) seasonOrder.push(group);
  };

  for (const season of aData.seasons) {
    registerSeason(season.group);
    for (const tier of season.tiers) {
      for (const track of tier.tracks) {
        map.set(track.name, {
          name: track.name,
          display: track.display,
          season: season.group,
          tier: tier.tier,
          field: track.field,
          a: track.finish
            ? {
                rank: track.finish.rank,
                score: track.finish.score,
                earned: track.finish.earned,
                points: track.points,
              }
            : null,
          b: null,
          diff: null,
          absDiff: 0,
          winner: 'none',
        });
      }
    }
  }

  for (const season of bData.seasons) {
    registerSeason(season.group);
    for (const tier of season.tiers) {
      for (const track of tier.tracks) {
        const existing = map.get(track.name);
        const bFinish = track.finish
          ? {
              rank: track.finish.rank,
              score: track.finish.score,
              earned: track.finish.earned,
              points: track.points,
            }
          : null;

        if (existing) {
          existing.b = bFinish;
          if (track.field > existing.field) existing.field = track.field;
        } else {
          map.set(track.name, {
            name: track.name,
            display: track.display,
            season: season.group,
            tier: tier.tier,
            field: track.field,
            a: null,
            b: bFinish,
            diff: null,
            absDiff: 0,
            winner: 'none',
          });
        }
      }
    }
  }

  let sharedCount = 0;
  let aWins = 0;
  let bWins = 0;
  let ties = 0;
  let onlyA = 0;
  let onlyB = 0;
  let neither = 0;
  let netGapForA = 0;

  const tracks = [...map.values()].map((row) => {
    if (row.a && row.b) {
      sharedCount++;
      const diff = row.a.score - row.b.score;
      const winner: MatchWinner = diff < 0 ? 'a' : diff > 0 ? 'b' : 'tie';
      if (winner === 'a') aWins++;
      else if (winner === 'b') bWins++;
      else ties++;
      netGapForA += row.b.score - row.a.score;
      return {
        ...row,
        diff,
        absDiff: Math.abs(diff),
        winner,
      };
    }
    if (row.a) {
      onlyA++;
      return row;
    }
    if (row.b) {
      onlyB++;
      return row;
    }
    neither++;
    return row;
  });

  return {
    tracks,
    seasons: seasonOrder,
    totalTracks: tracks.length,
    sharedCount,
    aWins,
    bWins,
    ties,
    onlyA,
    onlyB,
    neither,
    netGapForA,
    avgGapForA: sharedCount > 0 ? netGapForA / sharedCount : 0,
  };
}

export function buildWorkshopMatchup(
  aData: PlayerDetailData,
  bData: PlayerDetailData
): WorkshopMatchupSummary {
  const bByPfid = new Map(bData.workshop.map((w) => [w.pfid, w]));
  const shared: WorkshopMapMatchup[] = [];
  let aWins = 0;
  let bWins = 0;
  let ties = 0;
  let netGapForA = 0;
  let biggestALead: WorkshopMapMatchup | null = null;
  let biggestBLead: WorkshopMapMatchup | null = null;
  let closestBattle: WorkshopMapMatchup | null = null;

  for (const aEntry of aData.workshop) {
    const bEntry = bByPfid.get(aEntry.pfid);
    if (!bEntry) continue;

    const diff = aEntry.score - bEntry.score;
    const absDiff = Math.abs(diff);
    const winner: 'a' | 'b' | 'tie' = diff < 0 ? 'a' : diff > 0 ? 'b' : 'tie';
    if (winner === 'a') aWins++;
    else if (winner === 'b') bWins++;
    else ties++;

    netGapForA += bEntry.score - aEntry.score;

    const row: WorkshopMapMatchup = {
      pfid: aEntry.pfid,
      title: aEntry.title || bEntry.title,
      creator: aEntry.creator || bEntry.creator,
      preview: aEntry.preview || bEntry.preview,
      created: Math.max(aEntry.created || 0, bEntry.created || 0),
      a: aEntry,
      b: bEntry,
      diff,
      absDiff,
      winner,
    };

    shared.push(row);

    if (winner === 'a' && (!biggestALead || absDiff > biggestALead.absDiff)) {
      biggestALead = row;
    }
    if (winner === 'b' && (!biggestBLead || absDiff > biggestBLead.absDiff)) {
      biggestBLead = row;
    }
    if (!closestBattle || absDiff < closestBattle.absDiff) {
      closestBattle = row;
    }
  }

  return {
    shared,
    sharedCount: shared.length,
    aWins,
    bWins,
    ties,
    onlyA: aData.workshop.length - shared.length,
    onlyB: bData.workshop.length - shared.length,
    netGapForA,
    avgGapForA: shared.length > 0 ? netGapForA / shared.length : 0,
    biggestALead,
    biggestBLead,
    closestBattle,
  };
}

export function buildDailyMatchup(
  aData: PlayerDetailData,
  bData: PlayerDetailData
): DailyMatchupSummary {
  const bByKey = new Map(bData.daily.map((d) => [`${d.date}:${d.pfid}`, d]));
  const shared: DailyMatchupRow[] = [];
  let aWins = 0;
  let bWins = 0;
  let ties = 0;

  for (const aEntry of aData.daily) {
    const key = `${aEntry.date}:${aEntry.pfid}`;
    const bEntry = bByKey.get(key);
    if (!bEntry) continue;

    let diff: number | null = null;
    let winner: 'a' | 'b' | 'tie';

    if (aEntry.score > 0 && bEntry.score > 0) {
      diff = aEntry.score - bEntry.score;
      winner = diff < 0 ? 'a' : diff > 0 ? 'b' : 'tie';
    } else {
      // Fallback to rank comparison if upstream daily payload omitted raw time
      winner = aEntry.rank < bEntry.rank ? 'a' : aEntry.rank > bEntry.rank ? 'b' : 'tie';
    }

    if (winner === 'a') aWins++;
    else if (winner === 'b') bWins++;
    else ties++;

    shared.push({
      key,
      date: aEntry.date,
      pfid: aEntry.pfid || bEntry.pfid,
      title: aEntry.title || bEntry.title,
      a: aEntry,
      b: bEntry,
      diff,
      winner,
    });
  }

  shared.sort((x, y) => y.date.localeCompare(x.date));

  return {
    shared,
    sharedCount: shared.length,
    aWins,
    bWins,
    ties,
    onlyA: aData.daily.length - shared.length,
    onlyB: bData.daily.length - shared.length,
  };
}

export function formatSignedTimeDiff(diffScore: number): string {
  const abs = Math.abs(diffScore);
  if (abs === 0) return '0.000s';
  const seconds = abs / 100_000;
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds - mins * 60;
    return `${diffScore < 0 ? '-' : '+'}${mins}:${secs.toFixed(3).padStart(6, '0')}`;
  }
  return `${diffScore < 0 ? '-' : '+'}${seconds.toFixed(3)}s`;
}

export function formatDurationGap(absScore: number): string {
  const abs = Math.abs(absScore);
  if (abs === 0) return '0.000s';
  const seconds = abs / 100_000;
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds - mins * 60;
    return `${mins}:${secs.toFixed(3).padStart(6, '0')}`;
  }
  return `${seconds.toFixed(3)}s`;
}
