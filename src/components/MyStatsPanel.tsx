import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  ExternalLink,
  Flag,
  Map as MapIcon,
  Swords,
  Trophy,
  Wrench,
} from 'lucide-react';
import type { SteamAuthUser } from '../hooks/useSteamAuth';
import { fetchBallestJson } from '../lib/ballestClient';
import type { PlayerDetailData, PlayerStatsData } from '../types/ballest';
import {
  formatCompactNumber,
  formatDelta,
  formatPercentile,
  formatPoints,
  formatTimeScore,
} from '../utils/format';
import { MarbleAvatar } from './MarbleAvatar';
import { MedalHunterSection } from './MedalHunterSection';
import { PlayerCampaignsStrip } from './PlayerCampaignsStrip';
import { PlayerDailySummaryStrip } from './PlayerDailySummaryStrip';
import { PlayerMadeSection } from './PlayerMadeSection';
import { PlayerStatsStrip } from './PlayerStatsStrip';
import { ProgressHistorySection } from './ProgressHistorySection';
import { SafeMapImage } from './SafeMapImage';

interface MyStatsPanelProps {
  user: SteamAuthUser;
  communityStats: PlayerStatsData | null;
  refreshSignal: number;
  onSelectPlayer: (steamId: string) => void;
  onSelectMap: (pfid: string) => void;
  onSelectCircuit: (boardId: string) => void;
  onSelectCampaign?: (slug: string) => void;
  onCompare: (steamId: string) => void;
  onBrowseMaps: () => void;
  onOpenLeaderboardTab?: (tab: 'byWr' | 'byAuthor' | 'byPodiums' | 'byActive' | 'creators') => void;
}

type PersonalTab = 'best' | 'close' | 'popular' | 'made';

const PERSONAL_TABS: Array<{ id: PersonalTab; label: string }> = [
  { id: 'best', label: 'Best Finishes' },
  { id: 'close', label: 'Closest to WR' },
  { id: 'popular', label: 'Most Played' },
  { id: 'made', label: 'Maps Built' },
];

export function MyStatsPanel({
  user,
  communityStats,
  refreshSignal,
  onSelectPlayer,
  onSelectMap,
  onSelectCircuit,
  onSelectCampaign,
  onCompare,
  onBrowseMaps,
  onOpenLeaderboardTab,
}: MyStatsPanelProps) {
  const [data, setData] = useState<PlayerDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [personalTab, setPersonalTab] = useState<PersonalTab>('best');
  const [seasonFilter, setSeasonFilter] = useState<'Season 2' | 'Season 1'>('Season 2');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetchBallestJson<PlayerDetailData>(`/api/player/${encodeURIComponent(user.steamId)}${qs}`)
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load your stats.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.steamId, refreshSignal]);

  const personalMedalCounts = useMemo(() => {
    if (!data) {
      return { author: 0, gold: 0, silver: 0, bronze: 0, none: 0, total: 0 };
    }
    const medals = data.workshopStats?.medals;
    if (medals) {
      const total = medals.author + medals.gold + medals.silver + medals.bronze + medals.none;
      return {
        author: medals.author,
        gold: medals.gold,
        silver: medals.silver,
        bronze: medals.bronze,
        none: medals.none,
        total,
      };
    }
    let author = 0;
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    let none = 0;
    for (const run of data.workshop) {
      if (run.earned === 'author') author++;
      else if (run.earned === 'gold') gold++;
      else if (run.earned === 'silver') silver++;
      else if (run.earned === 'bronze') bronze++;
      else none++;
    }
    return { author, gold, silver, bronze, none, total: data.workshop.length };
  }, [data]);

  const placementBuckets = useMemo(() => {
    const counts = { wr: 0, podium: 0, top5: 0, top10: 0, top25: 0, rest: 0 };
    if (!data) return [];

    for (const run of data.workshop) {
      if (run.rank === 1) counts.wr++;
      else if (run.rank <= 3) counts.podium++;
      else if (run.rank <= 5) counts.top5++;
      else if (run.rank <= 10) counts.top10++;
      else if (run.rank <= 25) counts.top25++;
      else counts.rest++;
    }
    for (const season of data.seasons) {
      for (const tier of season.tiers) {
        for (const track of tier.tracks) {
          const r = track.finish?.rank;
          if (!r) continue;
          if (r === 1) counts.wr++;
          else if (r <= 3) counts.podium++;
          else if (r <= 5) counts.top5++;
          else if (r <= 10) counts.top10++;
          else if (r <= 25) counts.top25++;
          else counts.rest++;
        }
      }
    }

    return [
      { label: '#1 World Record', count: counts.wr, barClass: 'bg-amber-400' },
      { label: '#2 – #3 Podium', count: counts.podium, barClass: 'bg-slate-200' },
      { label: '#4 – #5 Top 5', count: counts.top5, barClass: 'bg-amber-500/80' },
      { label: '#6 – #10 Top 10', count: counts.top10, barClass: 'bg-amber-500/55' },
      { label: '#11 – #25 Top 25', count: counts.top25, barClass: 'bg-slate-500' },
      { label: '#26+ Other Finishes', count: counts.rest, barClass: 'bg-slate-600' },
    ];
  }, [data]);

  const sortedWorkshop = useMemo(() => {
    if (!data) return { best: [], close: [], popular: [] };
    const best = [...data.workshop]
      .sort((a, b) => a.rank - b.rank || a.gap - b.gap || b.field - a.field)
      .slice(0, 10);
    const close = [...data.workshop]
      .filter((w) => w.rank > 1 && w.gap >= 0)
      .sort((a, b) => a.gap - b.gap || a.rank - b.rank)
      .slice(0, 10);
    const popular = [...data.workshop]
      .sort((a, b) => b.field - a.field || a.rank - b.rank)
      .slice(0, 10);
    return { best, close, popular };
  }, [data]);

  const madeMaps = useMemo(() => {
    if (!data) return [];
    if (data.madeDetails && data.madeDetails.length > 0) {
      return [...data.madeDetails].sort((a, b) => b.runs - a.runs);
    }
    return data.made.map((m) => ({
      pfid: m.pfid,
      title: m.title,
      preview: m.preview,
      author: m.author,
      runs: m.entryCount,
      subs: m.sessions,
      beaten: m.authorBeaten ?? 0,
      recordScore: m.top3?.[0]?.[2] ?? null,
      recordHolder: m.top3?.[0]
        ? { steamId: m.top3[0][0], persona: m.top3[0][1] }
        : null,
    }));
  }, [data]);

  const creatorTotals = useMemo(() => {
    let totalRuns = 0;
    let totalSubs = 0;
    let totalBeaten = 0;
    let unbeatenCount = 0;
    for (const m of madeMaps) {
      totalRuns += m.runs;
      totalSubs += m.subs;
      totalBeaten += m.beaten;
      if (m.author !== null && m.runs > 0 && m.beaten === 0) {
        unbeatenCount++;
      }
    }
    return { totalRuns, totalSubs, totalBeaten, unbeatenCount };
  }, [madeMaps]);

  const leaderHighlights = useMemo(() => {
    if (!communityStats) return [];
    const checks: Array<{ label: string; list: Array<{ steamId: string }> }> = [
      { label: 'Most WRs', list: communityStats.leaders.byWr },
      { label: 'Author Medals', list: communityStats.leaders.byAuthor },
      { label: 'Most Podiums', list: communityStats.leaders.byPodiums },
      { label: 'Most Active', list: communityStats.leaders.byActive },
      { label: 'Top Creators', list: communityStats.topCreators },
    ];
    const badges: string[] = [];
    for (const c of checks) {
      const idx = c.list.findIndex((entry) => entry.steamId === user.steamId);
      if (idx >= 0) {
        badges.push(`#${idx + 1} ${c.label}`);
      }
    }
    return badges;
  }, [communityStats, user.steamId]);

  const mostPlayedBuilt = useMemo(
    () => [...madeMaps].sort((a, b) => b.runs - a.runs).slice(0, 5),
    [madeMaps],
  );

  const unbeatenBuilt = useMemo(
    () =>
      madeMaps
        .filter((m) => m.author !== null && m.runs > 0 && m.beaten === 0)
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 5),
    [madeMaps],
  );

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-lg bg-[#111827] border border-slate-800/80" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-lg bg-[#111827] border border-slate-800/80" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-lg bg-[#111827] border border-slate-800/80" />
          <div className="h-72 rounded-lg bg-[#111827] border border-slate-800/80" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const hasAnyActivity = data.runCount > 0 || data.workshop.length > 0 || madeMaps.length > 0;
  const totalRuns = data.runCount + data.workshop.length;
  const totalAuthor = (data.workshopStats?.medals?.author ?? 0);
  const personalAuthorPct =
    personalMedalCounts.total > 0
      ? (personalMedalCounts.author / personalMedalCounts.total) * 100
      : 0;
  const communityAuthorPct =
    communityStats && communityStats.totals.workshopRuns > 0
      ? (communityStats.totals.authorBeatenRuns / communityStats.totals.workshopRuns) * 100
      : null;
  const mapsOnWorkshop = communityStats?.totals.workshopMaps || data.workshopStats?.mapsOnWorkshop || 0;
  const mapsFinished = data.workshopStats?.mapsFinished ?? data.workshop.length;
  const avgMaps = communityStats?.totals.avgMapsPerPlayer ?? null;
  const rankedPlayers = communityStats?.totals.rankedPlayers ?? 0;

  const medalRows = [
    { label: 'Author', count: personalMedalCounts.author, barClass: 'bg-emerald-400', textClass: 'text-emerald-300' },
    { label: 'Gold', count: personalMedalCounts.gold, barClass: 'bg-amber-400', textClass: 'text-amber-300' },
    { label: 'Silver', count: personalMedalCounts.silver, barClass: 'bg-slate-300', textClass: 'text-slate-200' },
    { label: 'Bronze', count: personalMedalCounts.bronze, barClass: 'bg-orange-400', textClass: 'text-orange-300' },
    { label: 'No Medal', count: personalMedalCounts.none, barClass: 'bg-slate-600', textClass: 'text-slate-400' },
  ];

  const maxBucket = Math.max(...placementBuckets.map((b) => b.count), 1);
  const activeSeason = data.seasons.find((s) => s.group === seasonFilter) ?? data.seasons[0] ?? null;
  const seasonTracks = activeSeason
    ? activeSeason.tiers.flatMap((tier) => tier.tracks)
    : [];
  const maxField = Math.max(...seasonTracks.map((t) => t.field), 1);

  const visibleTabList =
    personalTab === 'made' ? [] : sortedWorkshop[personalTab];

  const withinOneSecCount = data.workshop.filter((w) => w.rank > 1 && w.gap > 0 && w.gap <= 100_000).length;

  return (
    <div className="space-y-8">
      {/* Personal Profile Bar */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <MarbleAvatar
            steamId={user.steamId}
            persona={data.persona || user.persona}
            avatar={data.avatar || user.avatar}
            size={48}
          />
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 truncate">
              {data.persona || user.persona}
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
              {data.allSeasons ? (
                <>
                  <span className="text-amber-400 font-semibold">
                    #{data.allSeasons.rank.toLocaleString()} Overall
                    {rankedPlayers > 0 && ` / ${rankedPlayers.toLocaleString()}`}
                  </span>
                  <span>{formatPoints(data.allSeasons.score)} pts</span>
                </>
              ) : (
                <span>Unranked in All-Seasons</span>
              )}
              <a
                href={user.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300 transition-colors font-sans"
              >
                <span>Steam</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {leaderHighlights.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-emerald-300 mt-1">
                {leaderHighlights.map((item) => (
                  <span key={item}>Top 10: {item}</span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onCompare(user.steamId)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-[#0F1623] text-slate-200 hover:border-amber-500/70 hover:text-amber-300 transition-colors whitespace-nowrap"
          >
            <Swords className="w-3.5 h-3.5" />
            <span>Compare</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectPlayer(user.steamId)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <span>Full Profile</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Your Leaderboard Positions */}
      {communityStats?.viewerRankings && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <h3 className="font-display text-lg font-semibold text-slate-100">
              Your Leaderboard Positions
            </h3>
            <span className="text-xs text-slate-400">
              Click any leaderboard to view top players next to your rank
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {([
              {
                tab: 'byWr' as const,
                label: 'Most WRs',
                pos: communityStats.viewerRankings.byWr,
                metricLabel: communityStats.viewerRankings.byWr
                  ? `${formatCompactNumber(communityStats.viewerRankings.byWr.entry.wrAll)} WRs`
                  : '—',
              },
              {
                tab: 'byAuthor' as const,
                label: 'Author Medals',
                pos: communityStats.viewerRankings.byAuthor,
                metricLabel: communityStats.viewerRankings.byAuthor
                  ? `${formatCompactNumber(communityStats.viewerRankings.byAuthor.entry.authorMedals)} AT`
                  : '—',
              },
              {
                tab: 'byPodiums' as const,
                label: 'Most Podiums',
                pos: communityStats.viewerRankings.byPodiums,
                metricLabel: communityStats.viewerRankings.byPodiums
                  ? `${formatCompactNumber(communityStats.viewerRankings.byPodiums.entry.podiumAll)} pods`
                  : '—',
              },
              {
                tab: 'byActive' as const,
                label: 'Most Active',
                pos: communityStats.viewerRankings.byActive,
                metricLabel: communityStats.viewerRankings.byActive
                  ? `${formatCompactNumber(
                      communityStats.viewerRankings.byActive.entry.workshopFinished +
                        communityStats.viewerRankings.byActive.entry.circuitFinished,
                    )} runs`
                  : '—',
              },
              {
                tab: 'creators' as const,
                label: 'Top Creators',
                pos: communityStats.viewerRankings.creators,
                metricLabel: communityStats.viewerRankings.creators
                  ? `${formatCompactNumber(communityStats.viewerRankings.creators.entry.totalRuns)} runs`
                  : 'No maps yet',
              },
            ]).map((item) => {
              const pct = item.pos
                ? formatPercentile(item.pos.rank, item.pos.total)
                : null;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onOpenLeaderboardTab?.(item.tab)}
                  className="bg-[#111827] border border-slate-800/80 hover:border-amber-500/60 rounded-lg p-3.5 text-left transition-colors min-w-0 group"
                >
                  <div className="text-xs text-slate-400 group-hover:text-amber-300 transition-colors truncate">
                    {item.label}
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-100">
                    {item.pos ? `#${item.pos.rank.toLocaleString()}` : '—'}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 truncate">
                    {item.pos
                      ? `of ${item.pos.total.toLocaleString()}${pct ? ` · ${pct}` : ''}`
                      : item.metricLabel}
                  </div>
                  {item.pos && (
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-amber-300/90 truncate">
                      {item.metricLabel}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4-Column KPI Strip (mirrors Community Overview KPIs) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Total Recorded Runs</span>
            <Flag className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(totalRuns)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data.runCount} circuit · {data.workshop.length} workshop
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Overall Rank</span>
            <Trophy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-amber-400 font-mono tabular-nums">
            {data.allSeasons ? `#${data.allSeasons.rank.toLocaleString()}` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data.allSeasons
              ? `${formatPoints(data.allSeasons.score)} pts`
              : `${data.globalStats?.wrAll ?? 0} total WRs`}
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Author Medals Earned</span>
            <Award className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-emerald-400 font-mono tabular-nums">
            {formatCompactNumber(totalAuthor)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {personalAuthorPct.toFixed(1)}% rate
            {communityAuthorPct !== null && ` (${communityAuthorPct.toFixed(1)}% avg)`}
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Workshop Coverage</span>
            <MapIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(mapsFinished)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            of {formatCompactNumber(mapsOnWorkshop)} maps
            {avgMaps !== null && ` · ${avgMaps} avg`}
          </div>
        </div>
      </div>

      {/* Full Record Strip (WRs, Author, Circuit Medals, Podiums, Top 5, Maps Finished) */}
      <PlayerStatsStrip data={data} />

      {/* Progress Snapshots (real deltas saved per snapshot timestamp) */}
      <ProgressHistorySection
        steamId={user.steamId}
        data={data}
        communityStats={communityStats}
      />

      {/* WR & Medal Hunter */}
      <MedalHunterSection
        steamId={user.steamId}
        refreshSignal={refreshSignal}
        onSelectMap={onSelectMap}
      />

      {/* Daily Summary & Campaigns (whenever present) */}
      {(data.dailySummary || data.daily.length > 0) && (
        <section className="space-y-2.5">
          <h3 className="font-display text-lg font-semibold text-slate-100">
            Daily Challenge Stats
          </h3>
          <PlayerDailySummaryStrip dailySummary={data.dailySummary} daily={data.daily} />
        </section>
      )}

      {data.campaigns && data.campaigns.length > 0 && onSelectCampaign && (
        <PlayerCampaignsStrip
          campaigns={data.campaigns}
          onSelectCampaign={onSelectCampaign}
        />
      )}

      {!hasAnyActivity ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            No recorded runs or built maps found for your Steam account yet.
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Set a time on any official Circuit track or Workshop map in-game. New runs appear after the next leaderboard sync.
          </p>
          <button
            type="button"
            onClick={onBrowseMaps}
            className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Browse Workshop Maps</span>
          </button>
        </div>
      ) : (
        <>
          {/* Breakdown Row: Workshop Medal Distribution + Placement Tiers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Your Workshop Medal Distribution
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Share of your finished Workshop runs by highest medal earned
                  {communityAuthorPct !== null && (
                    <>
                      {' · '}
                      <span className="font-mono tabular-nums text-slate-300">
                        {personalAuthorPct.toFixed(1)}% Author
                      </span>{' '}
                      vs {communityAuthorPct.toFixed(1)}% community
                    </>
                  )}
                </p>
              </div>
              {personalMedalCounts.total === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">
                  No Workshop finishes recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {medalRows.map((row) => {
                    const pct = (row.count / personalMedalCounts.total) * 100;
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className={`font-medium ${row.textClass}`}>{row.label}</span>
                          <span className="font-mono tabular-nums text-slate-300">
                            {formatCompactNumber(row.count)}{' '}
                            <span className="text-slate-500">({pct.toFixed(1)}%)</span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${row.barClass}`}
                            style={{ width: `${Math.max(pct, row.count > 0 ? 1 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-5 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Your Placement Tiers
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Where your {formatCompactNumber(totalRuns)} total runs finish on the leaderboards
                  {withinOneSecCount > 0 && (
                    <>
                      {' · '}
                      <span className="font-mono tabular-nums text-amber-300">
                        {withinOneSecCount} within 1s of WR
                      </span>
                    </>
                  )}
                </p>
              </div>
              {totalRuns === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">
                  No finishes recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {placementBuckets.map((bucket) => {
                    const pct = (bucket.count / maxBucket) * 100;
                    return (
                      <div key={bucket.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-slate-300 font-medium">{bucket.label}</span>
                          <span className="font-mono tabular-nums text-slate-300">
                            {formatCompactNumber(bucket.count)}{' '}
                            <span className="text-slate-500">runs</span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${bucket.barClass}`}
                            style={{ width: `${Math.max(pct, bucket.count > 0 ? 1 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Interactive Personal Highlights (mirrors Category Leaders tabs) */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-100 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Your Highlights</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Top 10 finishes, nearest record chases, most played maps, and builds you created
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg">
                {PERSONAL_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPersonalTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      personalTab === tab.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                    {tab.id === 'made' && madeMaps.length > 0 && (
                      <span className={`ml-1 font-mono ${personalTab === 'made' ? 'text-slate-900' : 'text-slate-500'}`}>
                        ({madeMaps.length})
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {personalTab === 'made' ? (
              <div className="space-y-4">
                {madeMaps.length > 0 && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
                      <div className="text-[11px] font-sans text-slate-400">Maps Published</div>
                      <div className="text-xl font-bold text-slate-100 mt-0.5">{madeMaps.length}</div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
                      <div className="text-[11px] font-sans text-slate-400">Runs on Your Maps</div>
                      <div className="text-xl font-bold text-slate-100 mt-0.5">
                        {formatCompactNumber(creatorTotals.totalRuns)}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
                      <div className="text-[11px] font-sans text-slate-400">Author Beaten</div>
                      <div className="text-xl font-bold text-emerald-400 mt-0.5">
                        {formatCompactNumber(creatorTotals.totalBeaten)}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
                      <div className="text-[11px] font-sans text-slate-400">Unbeaten Author</div>
                      <div className="text-xl font-bold text-amber-400 mt-0.5">
                        {creatorTotals.unbeatenCount}
                      </div>
                    </div>
                  </div>
                )}
                <PlayerMadeSection
                  maps={madeMaps}
                  onSelectMap={onSelectMap}
                  onSelectPlayer={onSelectPlayer}
                />
              </div>
            ) : visibleTabList.length === 0 ? (
              <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center text-sm text-slate-400">
                {personalTab === 'close'
                  ? 'No non-WR Workshop finishes to chase yet.'
                  : 'No Workshop finishes recorded yet.'}
              </div>
            ) : (
              <div className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden">
                {/* Mobile stacked rows — zero horizontal scrolling */}
                <div className="sm:hidden divide-y divide-slate-800/60">
                  {visibleTabList.map((entry) => {
                    const medalLabel =
                      entry.rank === 1
                        ? { text: 'WR', cls: 'text-amber-400 font-bold' }
                        : entry.earned === 'author'
                          ? { text: 'Author', cls: 'text-emerald-400 font-semibold' }
                          : entry.earned === 'gold'
                            ? { text: 'Gold', cls: 'text-amber-300 font-semibold' }
                            : entry.earned === 'silver'
                              ? { text: 'Silver', cls: 'text-slate-200' }
                              : entry.earned === 'bronze'
                                ? { text: 'Bronze', cls: 'text-orange-400' }
                                : { text: '—', cls: 'text-slate-500' };
                    return (
                      <button
                        key={entry.pfid}
                        type="button"
                        onClick={() => onSelectMap(entry.pfid)}
                        className={`w-full px-3.5 py-3 text-left space-y-2 transition-colors ${
                          entry.rank === 1 ? 'bg-amber-500/[0.04]' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 text-right font-mono tabular-nums text-xs shrink-0 ${
                              entry.rank === 1
                                ? 'text-amber-400 font-bold'
                                : entry.rank === 2
                                  ? 'text-slate-200 font-semibold'
                                  : entry.rank === 3
                                    ? 'text-orange-400 font-semibold'
                                    : 'text-slate-400'
                            }`}
                          >
                            #{entry.rank}
                          </span>
                          <div className="w-11 h-7 rounded overflow-hidden bg-slate-800 shrink-0">
                            <SafeMapImage
                              src={entry.preview}
                              alt={entry.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-slate-100 truncate">
                              {entry.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {entry.creator}
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-2 pl-10 text-[11px] font-mono tabular-nums">
                          <div>
                            <div className="font-sans text-slate-500">Time</div>
                            <div className="text-slate-100">{formatTimeScore(entry.score)}</div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Gap</div>
                            <div className={entry.rank === 1 ? 'text-amber-400' : 'text-slate-300'}>
                              {entry.rank === 1 ? 'WR' : formatDelta(entry.score, entry.lead)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Medal</div>
                            <div className={`font-sans ${medalLabel.cls}`}>{medalLabel.text}</div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Field</div>
                            <div className="text-slate-300">{formatCompactNumber(entry.field)}</div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="hidden sm:block">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0F1623] text-xs text-slate-400">
                        <th className="py-2.5 pl-4 pr-3 text-right font-medium w-16">Rank</th>
                        <th className="py-2.5 px-3 text-left font-medium">Map</th>
                        <th className="py-2.5 px-3 text-right font-medium">Time</th>
                        <th className="py-2.5 px-3 text-right font-medium">Gap to WR</th>
                        <th className="py-2.5 px-3 text-right font-medium">Medal</th>
                        <th className="py-2.5 pl-3 pr-4 text-right font-medium">Field</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {visibleTabList.map((entry) => {
                        const medalLabel =
                          entry.rank === 1
                            ? { text: 'WR', cls: 'text-amber-400 font-bold' }
                            : entry.earned === 'author'
                              ? { text: 'Author', cls: 'text-emerald-400 font-semibold' }
                              : entry.earned === 'gold'
                                ? { text: 'Gold', cls: 'text-amber-300 font-semibold' }
                                : entry.earned === 'silver'
                                  ? { text: 'Silver', cls: 'text-slate-200' }
                                  : entry.earned === 'bronze'
                                    ? { text: 'Bronze', cls: 'text-orange-400' }
                                    : { text: '—', cls: 'text-slate-500' };
                        return (
                          <tr
                            key={entry.pfid}
                            className={`hover:bg-slate-800/40 transition-colors h-12 ${
                              entry.rank === 1 ? 'bg-amber-500/[0.03]' : ''
                            }`}
                          >
                            <td
                              className={`py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs ${
                                entry.rank === 1
                                  ? 'text-amber-400 font-bold'
                                  : entry.rank === 2
                                    ? 'text-slate-200 font-semibold'
                                    : entry.rank === 3
                                      ? 'text-orange-400 font-semibold'
                                      : 'text-slate-400'
                              }`}
                            >
                              #{entry.rank}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => onSelectMap(entry.pfid)}
                                className="flex items-center gap-2.5 text-left group min-w-0 max-w-full"
                              >
                                <div className="w-12 h-8 rounded overflow-hidden bg-slate-800 shrink-0">
                                  <SafeMapImage
                                    src={entry.preview}
                                    alt={entry.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate max-w-[140px] md:max-w-[260px]">
                                    {entry.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[140px] md:max-w-[260px]">
                                    {entry.creator}
                                  </div>
                                </div>
                              </button>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100">
                              {formatTimeScore(entry.score)}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-mono tabular-nums ${
                                entry.rank === 1 ? 'text-amber-400' : 'text-slate-400'
                              }`}
                            >
                              {entry.rank === 1 ? 'WR' : formatDelta(entry.score, entry.lead)}
                            </td>
                            <td className={`py-2 px-3 text-right text-xs ${medalLabel.cls}`}>
                              {medalLabel.text}
                            </td>
                            <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-slate-400">
                              {formatCompactNumber(entry.field)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Creator Highlights (mirrors Most Played Maps & Unbeaten Author Medals) */}
          {madeMaps.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="space-y-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-100 flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>Most Played Maps You Built</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Highest run volume across your published Workshop maps
                  </p>
                </div>
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg divide-y divide-slate-800/60">
                  {mostPlayedBuilt.map((m) => (
                    <button
                      key={m.pfid}
                      type="button"
                      onClick={() => onSelectMap(m.pfid)}
                      className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="w-14 h-9 rounded overflow-hidden bg-slate-800 shrink-0">
                        <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full object-cover" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-100 truncate">{m.title}</div>
                        <div className="text-xs text-slate-400 truncate font-mono tabular-nums">
                          {m.recordScore ? `WR ${formatTimeScore(m.recordScore)}` : 'No runs yet'}
                          {m.recordHolder && ` (${m.recordHolder.persona})`}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-sm font-semibold text-slate-100">
                          {formatCompactNumber(m.runs)}
                        </div>
                        <div className="text-[11px] text-slate-500">runs</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-100">
                    Your Unbeaten Author Medals
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Maps you built with recorded runs where no one has beaten Author yet
                  </p>
                </div>
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg divide-y divide-slate-800/60">
                  {unbeatenBuilt.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-400">
                      Every played map you built with an Author medal has been beaten.
                    </div>
                  ) : (
                    unbeatenBuilt.map((m) => (
                      <button
                        key={m.pfid}
                        type="button"
                        onClick={() => onSelectMap(m.pfid)}
                        className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="w-14 h-9 rounded overflow-hidden bg-slate-800 shrink-0">
                          <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-slate-100 truncate">{m.title}</div>
                          <div className="text-xs text-slate-400 truncate font-mono tabular-nums">
                            Author {m.author !== null ? `${m.author.toFixed(2)}s` : '—'}
                            {m.recordScore ? ` · Best ${formatTimeScore(m.recordScore)}` : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="text-sm font-semibold text-slate-100">
                            {formatCompactNumber(m.runs)}
                          </div>
                          <div className="text-[11px] text-slate-500">attempts</div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {/* Official Circuit Track Breakdown (mirrors Community Official Circuit Track Runs) */}
          {data.seasons.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-100">
                    Official Circuit Track Standings
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Standing and time on every official track — click any track to open its leaderboard
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg self-start">
                  {data.seasons.map((season) => (
                    <button
                      key={season.group}
                      type="button"
                      onClick={() => setSeasonFilter(season.group as 'Season 2' | 'Season 1')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        activeSeason?.group === season.group
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {season.group}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 space-y-3">
                {seasonTracks.map((track) => {
                  const pct = track.finish
                    ? Math.max(
                        ((track.field - track.finish.rank + 1) / Math.max(1, track.field)) * 100,
                        4,
                      )
                    : 0;
                  const gap =
                    track.finish && track.finish.lead > 0
                      ? track.finish.score - track.finish.lead
                      : 0;
                  return (
                    <button
                      key={track.name}
                      type="button"
                      onClick={() => onSelectCircuit(track.name)}
                      className="w-full text-left group space-y-1.5 rounded-md py-1 hover:bg-slate-800/30 px-2 -mx-2 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium text-slate-200 group-hover:text-amber-300 transition-colors truncate">
                          {track.display}
                          {track.finish ? (
                            <span className="text-slate-500 font-normal font-mono tabular-nums">
                              {' · '}
                              {formatTimeScore(track.finish.score)}
                              {track.finish.rank === 1
                                ? ' (WR)'
                                : gap > 0
                                  ? ` (${formatDelta(track.finish.score, track.finish.lead)})`
                                  : ''}
                            </span>
                          ) : (
                            <span className="text-slate-500 font-normal"> · Not played yet</span>
                          )}
                        </span>
                        <span className="font-mono tabular-nums text-slate-300 shrink-0">
                          {track.finish ? (
                            <>
                              <span
                                className={
                                  track.finish.rank === 1
                                    ? 'text-amber-400 font-semibold'
                                    : 'text-slate-100 font-semibold'
                                }
                              >
                                #{track.finish.rank}
                              </span>
                              <span className="text-slate-500">
                                {' '}/ {formatCompactNumber(track.field)}
                              </span>
                            </>
                          ) : (
                            <span className="text-slate-500">
                              {formatCompactNumber(track.field)} runs
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-colors ${
                            track.finish
                              ? track.finish.rank === 1
                                ? 'bg-amber-400'
                                : 'bg-amber-500/80 group-hover:bg-amber-400'
                              : 'bg-slate-700/40'
                          }`}
                          style={{
                            width: track.finish
                              ? `${pct}%`
                              : `${Math.max((track.field / maxField) * 10, 0)}%`,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
