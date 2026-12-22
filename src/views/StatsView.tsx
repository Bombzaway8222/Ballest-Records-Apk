import { useEffect, useRef, useState } from 'react';
import { Award, Flag, LogIn, Map as MapIcon, Trophy, Users } from 'lucide-react';
import { MarbleAvatar } from '../components/MarbleAvatar';
import { MyStatsPanel } from '../components/MyStatsPanel';
import { SafeMapImage } from '../components/SafeMapImage';
import type { SteamAuthUser } from '../hooks/useSteamAuth';
import { fetchBallestJson } from '../lib/ballestClient';
import type { PlayerStatsData, PlayerStatsLeader } from '../types/ballest';
import {
  formatCompactNumber,
  formatPercentile,
  formatSeconds,
  formatTimeScore,
} from '../utils/format';

interface StatsViewProps {
  refreshSignal: number;
  highlightSteamId?: string | null;
  currentUser?: SteamAuthUser | null;
  initialScope?: StatsScope;
  connecting?: boolean;
  onSignInWithSteam?: () => void;
  onSelectPlayer: (steamId: string) => void;
  onSelectMap: (pfid: string) => void;
  onSelectCircuit: (boardId: string) => void;
  onSelectCampaign?: (slug: string) => void;
  onCompare?: (steamId: string) => void;
  onBrowseMaps?: () => void;
}

type StatsScope = 'community' | 'mine';
type LeaderTab = 'byWr' | 'byAuthor' | 'byPodiums' | 'byActive' | 'creators';

const LEADER_TABS: Array<{ id: LeaderTab; label: string }> = [
  { id: 'byWr', label: 'Most WRs' },
  { id: 'byAuthor', label: 'Author Medals' },
  { id: 'byPodiums', label: 'Most Podiums' },
  { id: 'byActive', label: 'Most Active' },
  { id: 'creators', label: 'Top Creators' },
];

export function StatsView({
  refreshSignal,
  highlightSteamId,
  currentUser,
  initialScope = 'community',
  connecting = false,
  onSignInWithSteam,
  onSelectPlayer,
  onSelectMap,
  onSelectCircuit,
  onSelectCampaign,
  onCompare,
  onBrowseMaps,
}: StatsViewProps) {
  const [data, setData] = useState<PlayerStatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<StatsScope>(
    initialScope === 'mine' && currentUser ? 'mine' : 'community',
  );
  const [leaderTab, setLeaderTab] = useState<LeaderTab>('byWr');
  const [seasonFilter, setSeasonFilter] = useState<'Season 2' | 'Season 1'>('Season 2');
  const leadersSectionRef = useRef<HTMLElement | null>(null);
  const viewerSteamId = currentUser?.steamId ?? highlightSteamId ?? null;

  useEffect(() => {
    if (initialScope === 'mine' && currentUser) {
      setScope('mine');
    } else if (initialScope === 'community') {
      setScope('community');
    }
  }, [initialScope, currentUser]);

  useEffect(() => {
    if (!currentUser && scope === 'mine') {
      setScope('community');
    }
  }, [currentUser, scope]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (refreshSignal > 0) params.set('refresh', '1');
    if (viewerSteamId && /^\d{17}$/.test(viewerSteamId)) params.set('steamId', viewerSteamId);
    const qs = params.toString();
    fetchBallestJson<PlayerStatsData>(`/api/stats${qs ? `?${qs}` : ''}`)
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load player stats');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSignal, viewerSteamId]);

  const handleOpenLeaderboardTab = (tab: LeaderTab) => {
    setLeaderTab(tab);
    setScope('community');
    window.setTimeout(() => {
      leadersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 w-72 rounded-lg bg-[#111827] border border-slate-800/80" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-lg bg-[#111827] border border-slate-800/80" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-lg bg-[#111827] border border-slate-800/80" />
          <div className="h-72 rounded-lg bg-[#111827] border border-slate-800/80" />
        </div>
        <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80" />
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

  const { totals, medalBreakdown, activityBuckets, leaders, topCreators, mostPlayedMaps, unbeatenAuthorMaps, circuitTracks } = data;

  const totalMedalRuns =
    medalBreakdown.author +
    medalBreakdown.gold +
    medalBreakdown.silver +
    medalBreakdown.bronze +
    medalBreakdown.unranked;

  const medalRows = [
    { label: 'Author', count: medalBreakdown.author, barClass: 'bg-emerald-400', textClass: 'text-emerald-300' },
    { label: 'Gold', count: medalBreakdown.gold, barClass: 'bg-amber-400', textClass: 'text-amber-300' },
    { label: 'Silver', count: medalBreakdown.silver, barClass: 'bg-slate-300', textClass: 'text-slate-200' },
    { label: 'Bronze', count: medalBreakdown.bronze, barClass: 'bg-orange-400', textClass: 'text-orange-300' },
    { label: 'No Medal', count: medalBreakdown.unranked, barClass: 'bg-slate-600', textClass: 'text-slate-400' },
  ];

  const maxBucket = Math.max(...activityBuckets.map((b) => b.players), 1);
  const seasonTracks = circuitTracks.filter((t) => t.group === seasonFilter);
  const maxTrackRuns = Math.max(...seasonTracks.map((t) => t.runs), 1);

  const activeLeaderList: PlayerStatsLeader[] =
    leaderTab === 'creators' ? [] : leaders[leaderTab];

  const authorPct =
    totals.workshopRuns > 0
      ? ((totals.authorBeatenRuns / totals.workshopRuns) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-100 text-balance">
            {scope === 'mine' ? 'My Stats' : 'Player Stats'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {scope === 'mine'
              ? 'Your personal records, medal breakdown, and progress across official tracks and Workshop maps'
              : 'Community records, medal rates, and activity across official tracks and Workshop maps'}
            {scope === 'community' && data.asOf && (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-slate-400">
                  Updated {new Date(data.asOf).toLocaleString()}
                </span>
              </>
            )}
          </p>
        </div>

        {currentUser ? (
          <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setScope('community')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'community'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Community
            </button>
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'mine'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <MarbleAvatar
                steamId={currentUser.steamId}
                persona={currentUser.persona}
                avatar={currentUser.avatar}
                size={16}
              />
              <span>My Stats</span>
            </button>
          </div>
        ) : onSignInWithSteam ? (
          <button
            type="button"
            onClick={onSignInWithSteam}
            disabled={connecting}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-[#111827] text-slate-200 hover:border-amber-500/70 hover:text-amber-300 disabled:opacity-60 transition-colors self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{connecting ? 'Connecting...' : 'Sign in for My Stats'}</span>
          </button>
        ) : null}
      </div>

      {scope === 'mine' && currentUser ? (
        <MyStatsPanel
          user={currentUser}
          communityStats={data}
          refreshSignal={refreshSignal}
          onSelectPlayer={onSelectPlayer}
          onSelectMap={onSelectMap}
          onSelectCircuit={onSelectCircuit}
          onSelectCampaign={onSelectCampaign}
          onCompare={(steamId) => onCompare?.(steamId)}
          onBrowseMaps={() => onBrowseMaps?.()}
          onOpenLeaderboardTab={handleOpenLeaderboardTab}
        />
      ) : (
        <>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Total Recorded Runs</span>
            <Flag className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(totals.totalRuns)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {formatCompactNumber(totals.circuitRuns)} circuit · {formatCompactNumber(totals.workshopRuns)} workshop
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Ranked Players</span>
            <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(totals.rankedPlayers)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {totals.avgMapsPerPlayer} avg Workshop maps
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Author Medals Earned</span>
            <Award className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(totals.authorBeatenRuns)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {authorPct}% of Workshop runs
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Workshop Coverage</span>
            <MapIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(totals.mapsWithRuns)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            of {formatCompactNumber(totals.workshopMaps)} maps · {formatCompactNumber(totals.avgRunsPerMap)} avg runs
          </div>
        </div>
      </div>

      {/* Breakdown Row: Medal Distribution + Player Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Workshop Medal Distribution
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Share of finished Workshop runs by highest medal earned
            </p>
          </div>
          {totalMedalRuns === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No Workshop run data available yet.</p>
          ) : (
            <div className="space-y-3">
              {medalRows.map((row) => {
                const pct = (row.count / totalMedalRuns) * 100;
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
            <h2 className="font-display text-base font-semibold text-slate-100">
              Player Activity Tiers
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              How many players have finished each volume of Workshop maps
            </p>
          </div>
          {activityBuckets.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No player activity data available yet.</p>
          ) : (
            <div className="space-y-3">
              {activityBuckets.map((bucket) => {
                const pct = (bucket.players / maxBucket) * 100;
                return (
                  <div key={bucket.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-300 font-medium">{bucket.label}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {formatCompactNumber(bucket.players)}{' '}
                        <span className="text-slate-500">players</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-500/85"
                        style={{ width: `${Math.max(pct, bucket.players > 0 ? 1 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Interactive Record Leaders */}
      <section ref={leadersSectionRef} className="space-y-4 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-slate-100 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Category Leaders</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Top 10 players and builders across official and Workshop leaderboards
              {viewerSteamId ? ' · Your position is highlighted below' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg max-w-full">
            {LEADER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLeaderTab(tab.id)}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  leaderTab === tab.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden">
          {leaderTab === 'creators' ? (() => {
            const selfCreatorPos = data.viewerRankings?.creators ?? null;
            const selfInTop10 = Boolean(
              viewerSteamId && topCreators.some((c) => c.steamId === viewerSteamId),
            );
            const showPinnedCreator = Boolean(viewerSteamId && !selfInTop10);
            const selfCreatorPct = selfCreatorPos
              ? formatPercentile(selfCreatorPos.rank, selfCreatorPos.total)
              : null;

            return topCreators.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No creator stats available.</div>
            ) : (
              <>
                {/* Mobile stacked rows — zero horizontal scrolling */}
                <div className="sm:hidden divide-y divide-slate-800/60">
                  {topCreators.map((c, idx) => {
                    const isSelf = Boolean(viewerSteamId && c.steamId === viewerSteamId);
                    return (
                      <button
                        key={c.steamId || c.persona}
                        type="button"
                        onClick={() => c.steamId && onSelectPlayer(c.steamId)}
                        disabled={!c.steamId}
                        className={`w-full px-3.5 py-3 text-left space-y-2 transition-colors disabled:cursor-default ${
                          isSelf ? 'bg-amber-500/10' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-7 text-right font-mono tabular-nums text-xs shrink-0 ${idx === 0 ? 'text-amber-400 font-bold' : idx === 1 ? 'text-slate-200 font-semibold' : idx === 2 ? 'text-orange-400 font-semibold' : 'text-slate-500'}`}>
                            #{idx + 1}
                          </span>
                          <MarbleAvatar steamId={c.steamId || c.persona} persona={c.persona} size={24} />
                          <span className="font-medium text-sm text-slate-100 truncate min-w-0 flex-1">
                            {c.persona}
                          </span>
                          {isSelf && <span className="text-[11px] font-semibold text-amber-400 shrink-0">You</span>}
                        </div>
                        <div className="grid grid-cols-3 gap-2 pl-9 text-[11px] font-mono tabular-nums">
                          <div>
                            <div className="font-sans text-slate-500">Maps</div>
                            <div className="text-slate-200 font-medium">{c.mapsCount}</div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Total Runs</div>
                            <div className="text-amber-300 font-semibold">{formatCompactNumber(c.totalRuns)}</div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Author</div>
                            <div className="text-slate-300">{formatCompactNumber(c.totalAuthorBeaten)}</div>
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {showPinnedCreator && (
                    selfCreatorPos ? (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(selfCreatorPos.entry.steamId)}
                        className="w-full px-3.5 py-3 text-left space-y-2 border-t-2 border-amber-500/40 bg-amber-500/[0.08]"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-amber-300 font-medium">
                          <span>Your Position</span>
                          <span className="font-mono tabular-nums">
                            #{selfCreatorPos.rank.toLocaleString()} of {selfCreatorPos.total.toLocaleString()}
                            {selfCreatorPct ? ` · ${selfCreatorPct}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MarbleAvatar
                            steamId={selfCreatorPos.entry.steamId}
                            persona={selfCreatorPos.entry.persona}
                            avatar={currentUser?.avatar}
                            size={24}
                          />
                          <span className="font-medium text-sm text-slate-100 truncate min-w-0 flex-1">
                            {selfCreatorPos.entry.persona}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                          <div>
                            <div className="font-sans text-slate-500">Maps</div>
                            <div className="text-slate-200 font-medium">{selfCreatorPos.entry.mapsCount}</div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Total Runs</div>
                            <div className="text-amber-300 font-semibold">{formatCompactNumber(selfCreatorPos.entry.totalRuns)}</div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Author</div>
                            <div className="text-slate-300">{formatCompactNumber(selfCreatorPos.entry.totalAuthorBeaten)}</div>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <div className="px-3.5 py-3 border-t-2 border-slate-700/80 bg-slate-900/60 text-xs text-slate-400">
                        You are not ranked on Top Creators yet — publish a Workshop map to appear here.
                      </div>
                    )
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden sm:block">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0F1623] text-xs text-slate-400">
                        <th className="py-2.5 pl-4 pr-3 text-right font-medium w-16">Rank</th>
                        <th className="py-2.5 px-3 text-left font-medium">Creator</th>
                        <th className="py-2.5 px-3 text-right font-medium">Maps</th>
                        <th className="py-2.5 px-3 text-right font-medium">Total Runs</th>
                        <th className="py-2.5 pl-3 pr-4 text-right font-medium">Author Beaten</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {topCreators.map((c, idx) => {
                        const isSelf = Boolean(viewerSteamId && c.steamId === viewerSteamId);
                        return (
                          <tr
                            key={c.steamId || c.persona}
                            className={`hover:bg-slate-800/40 transition-colors h-10 ${
                              isSelf ? 'bg-amber-500/10' : idx === 0 ? 'bg-amber-500/[0.03]' : ''
                            }`}
                          >
                            <td className={`py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs ${idx === 0 ? 'text-amber-400 font-bold' : idx === 1 ? 'text-slate-200 font-semibold' : idx === 2 ? 'text-orange-400 font-semibold' : 'text-slate-500'}`}>
                              #{idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => c.steamId && onSelectPlayer(c.steamId)}
                                className="flex items-center gap-2.5 text-left group disabled:cursor-default min-w-0 max-w-full"
                                disabled={!c.steamId}
                              >
                                <MarbleAvatar steamId={c.steamId || c.persona} persona={c.persona} size={24} />
                                <span className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate max-w-[160px] md:max-w-[260px]">
                                  {c.persona}
                                </span>
                                {isSelf && <span className="text-[11px] font-semibold text-amber-400 shrink-0">(You)</span>}
                              </button>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">{c.mapsCount}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100 font-medium">
                              {formatCompactNumber(c.totalRuns)}
                            </td>
                            <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-slate-400">
                              {formatCompactNumber(c.totalAuthorBeaten)}
                            </td>
                          </tr>
                        );
                      })}
                      {showPinnedCreator && (
                        selfCreatorPos ? (
                          <tr className="border-t-2 border-amber-500/40 bg-amber-500/[0.08] hover:bg-amber-500/[0.12] transition-colors h-12">
                            <td className="py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs text-amber-300 font-bold">
                              #{selfCreatorPos.rank.toLocaleString()}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => onSelectPlayer(selfCreatorPos.entry.steamId)}
                                className="flex items-center gap-2.5 text-left group min-w-0 max-w-full"
                              >
                                <MarbleAvatar
                                  steamId={selfCreatorPos.entry.steamId}
                                  persona={selfCreatorPos.entry.persona}
                                  avatar={currentUser?.avatar}
                                  size={24}
                                />
                                <span className="min-w-0">
                                  <span className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate block max-w-[160px] md:max-w-[260px]">
                                    {selfCreatorPos.entry.persona} <span className="text-amber-400 text-xs font-semibold">(You)</span>
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-slate-400 block">
                                    of {selfCreatorPos.total.toLocaleString()} creators
                                    {selfCreatorPct ? ` · ${selfCreatorPct}` : ''}
                                  </span>
                                </span>
                              </button>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-200">{selfCreatorPos.entry.mapsCount}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-300 font-semibold">
                              {formatCompactNumber(selfCreatorPos.entry.totalRuns)}
                            </td>
                            <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-slate-300">
                              {formatCompactNumber(selfCreatorPos.entry.totalAuthorBeaten)}
                            </td>
                          </tr>
                        ) : (
                          <tr className="border-t-2 border-slate-700/80 bg-slate-900/60">
                            <td colSpan={5} className="py-3 px-4 text-xs text-slate-400">
                              You are not ranked on Top Creators yet — publish a Workshop map to appear here.
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })() : activeLeaderList.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No player stats available.</div>
          ) : (() => {
            const selfPos = data.viewerRankings?.[leaderTab] ?? null;
            const selfInTop10 = Boolean(
              viewerSteamId && activeLeaderList.some((p) => p.steamId === viewerSteamId),
            );
            const showPinnedPlayer = Boolean(viewerSteamId && !selfInTop10);
            const selfPct = selfPos ? formatPercentile(selfPos.rank, selfPos.total) : null;

            return (
              <>
                {/* Mobile stacked rows — zero horizontal scrolling */}
                <div className="sm:hidden divide-y divide-slate-800/60">
                  {activeLeaderList.map((p, idx) => {
                    const isSelf = Boolean(viewerSteamId && p.steamId === viewerSteamId);
                    const totalFinished = p.workshopFinished + p.circuitFinished;
                    return (
                      <button
                        key={p.steamId}
                        type="button"
                        onClick={() => onSelectPlayer(p.steamId)}
                        className={`w-full px-3.5 py-3 text-left space-y-2 transition-colors ${
                          isSelf ? 'bg-amber-500/10' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-7 text-right font-mono tabular-nums text-xs shrink-0 ${idx === 0 ? 'text-amber-400 font-bold' : idx === 1 ? 'text-slate-200 font-semibold' : idx === 2 ? 'text-orange-400 font-semibold' : 'text-slate-500'}`}>
                            #{idx + 1}
                          </span>
                          <MarbleAvatar steamId={p.steamId} persona={p.persona} avatar={p.avatar} size={24} />
                          <span className="font-medium text-sm text-slate-100 truncate min-w-0 flex-1">
                            {p.persona}
                          </span>
                          {isSelf && <span className="text-[11px] font-semibold text-amber-400 shrink-0">You</span>}
                        </div>
                        <div className="grid grid-cols-4 gap-2 pl-9 text-[11px] font-mono tabular-nums">
                          <div>
                            <div className="font-sans text-slate-500">WRs</div>
                            <div className={leaderTab === 'byWr' ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                              {formatCompactNumber(p.wrAll)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Author</div>
                            <div className={leaderTab === 'byAuthor' ? 'text-emerald-300 font-semibold' : 'text-slate-200'}>
                              {formatCompactNumber(p.authorMedals)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Pod</div>
                            <div className={leaderTab === 'byPodiums' ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                              {formatCompactNumber(p.podiumAll)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Runs</div>
                            <div className={leaderTab === 'byActive' ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                              {formatCompactNumber(totalFinished)}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {showPinnedPlayer && (
                    selfPos ? (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(selfPos.entry.steamId)}
                        className="w-full px-3.5 py-3 text-left space-y-2 border-t-2 border-amber-500/40 bg-amber-500/[0.08]"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-amber-300 font-medium">
                          <span>Your Position</span>
                          <span className="font-mono tabular-nums">
                            #{selfPos.rank.toLocaleString()} of {selfPos.total.toLocaleString()}
                            {selfPct ? ` · ${selfPct}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MarbleAvatar
                            steamId={selfPos.entry.steamId}
                            persona={selfPos.entry.persona}
                            avatar={selfPos.entry.avatar || currentUser?.avatar}
                            size={24}
                          />
                          <span className="font-medium text-sm text-slate-100 truncate min-w-0 flex-1">
                            {selfPos.entry.persona}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                          <div>
                            <div className="font-sans text-slate-500">WRs</div>
                            <div className={leaderTab === 'byWr' ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                              {formatCompactNumber(selfPos.entry.wrAll)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Author</div>
                            <div className={leaderTab === 'byAuthor' ? 'text-emerald-300 font-semibold' : 'text-slate-200'}>
                              {formatCompactNumber(selfPos.entry.authorMedals)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Pod</div>
                            <div className={leaderTab === 'byPodiums' ? 'text-amber-300 font-semibold' : 'text-slate-200'}>
                              {formatCompactNumber(selfPos.entry.podiumAll)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-slate-500">Runs</div>
                            <div className={leaderTab === 'byActive' ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                              {formatCompactNumber(selfPos.entry.workshopFinished + selfPos.entry.circuitFinished)}
                            </div>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <div className="px-3.5 py-3 border-t-2 border-slate-700/80 bg-slate-900/60 text-xs text-slate-400">
                        You have no recorded runs on this leaderboard yet.
                      </div>
                    )
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden sm:block">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0F1623] text-xs text-slate-400">
                        <th className="py-2.5 pl-4 pr-3 text-right font-medium w-16">Rank</th>
                        <th className="py-2.5 px-3 text-left font-medium">Player</th>
                        <th className="py-2.5 px-3 text-right font-medium">WRs</th>
                        <th className="py-2.5 px-3 text-right font-medium">Author</th>
                        <th className="py-2.5 px-3 text-right font-medium">Podiums</th>
                        <th className="py-2.5 pl-3 pr-4 text-right font-medium">Finished</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {activeLeaderList.map((p, idx) => {
                        const isSelf = Boolean(viewerSteamId && p.steamId === viewerSteamId);
                        const totalFinished = p.workshopFinished + p.circuitFinished;
                        return (
                          <tr
                            key={p.steamId}
                            className={`hover:bg-slate-800/40 transition-colors h-10 ${
                              isSelf ? 'bg-amber-500/10' : idx === 0 ? 'bg-amber-500/[0.03]' : ''
                            }`}
                          >
                            <td className={`py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs ${idx === 0 ? 'text-amber-400 font-bold' : idx === 1 ? 'text-slate-200 font-semibold' : idx === 2 ? 'text-orange-400 font-semibold' : 'text-slate-500'}`}>
                              #{idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => onSelectPlayer(p.steamId)}
                                className="flex items-center gap-2.5 text-left group min-w-0 max-w-full"
                              >
                                <MarbleAvatar steamId={p.steamId} persona={p.persona} avatar={p.avatar} size={24} />
                                <span className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate max-w-[160px] md:max-w-[260px]">
                                  {p.persona}
                                </span>
                                {isSelf && <span className="text-[11px] font-semibold text-amber-400 shrink-0">(You)</span>}
                              </button>
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${leaderTab === 'byWr' ? 'text-amber-300 font-semibold' : 'text-slate-300'}`}>
                              {formatCompactNumber(p.wrAll)}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${leaderTab === 'byAuthor' ? 'text-emerald-300 font-semibold' : 'text-slate-300'}`}>
                              {formatCompactNumber(p.authorMedals)}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${leaderTab === 'byPodiums' ? 'text-amber-300 font-semibold' : 'text-slate-300'}`}>
                              {formatCompactNumber(p.podiumAll)}
                            </td>
                            <td className={`py-2 pl-3 pr-4 text-right font-mono tabular-nums ${leaderTab === 'byActive' ? 'text-amber-300 font-semibold' : 'text-slate-400'}`}>
                              {formatCompactNumber(totalFinished)}
                            </td>
                          </tr>
                        );
                      })}
                      {showPinnedPlayer && (
                        selfPos ? (
                          <tr className="border-t-2 border-amber-500/40 bg-amber-500/[0.08] hover:bg-amber-500/[0.12] transition-colors h-12">
                            <td className="py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs text-amber-300 font-bold">
                              #{selfPos.rank.toLocaleString()}
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                onClick={() => onSelectPlayer(selfPos.entry.steamId)}
                                className="flex items-center gap-2.5 text-left group min-w-0 max-w-full"
                              >
                                <MarbleAvatar
                                  steamId={selfPos.entry.steamId}
                                  persona={selfPos.entry.persona}
                                  avatar={selfPos.entry.avatar || currentUser?.avatar}
                                  size={24}
                                />
                                <span className="min-w-0">
                                  <span className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate block max-w-[160px] md:max-w-[260px]">
                                    {selfPos.entry.persona} <span className="text-amber-400 text-xs font-semibold">(You)</span>
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-slate-400 block">
                                    of {selfPos.total.toLocaleString()} players
                                    {selfPct ? ` · ${selfPct}` : ''}
                                  </span>
                                </span>
                              </button>
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${leaderTab === 'byWr' ? 'text-amber-300 font-semibold' : 'text-slate-200'}`}>
                              {formatCompactNumber(selfPos.entry.wrAll)}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${leaderTab === 'byAuthor' ? 'text-emerald-300 font-semibold' : 'text-slate-200'}`}>
                              {formatCompactNumber(selfPos.entry.authorMedals)}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${leaderTab === 'byPodiums' ? 'text-amber-300 font-semibold' : 'text-slate-200'}`}>
                              {formatCompactNumber(selfPos.entry.podiumAll)}
                            </td>
                            <td className={`py-2 pl-3 pr-4 text-right font-mono tabular-nums ${leaderTab === 'byActive' ? 'text-amber-300 font-semibold' : 'text-slate-300'}`}>
                              {formatCompactNumber(selfPos.entry.workshopFinished + selfPos.entry.circuitFinished)}
                            </td>
                          </tr>
                        ) : (
                          <tr className="border-t-2 border-slate-700/80 bg-slate-900/60">
                            <td colSpan={6} className="py-3 px-4 text-xs text-slate-400">
                              You have no recorded runs on this leaderboard yet.
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </div>
      </section>

      {/* Most Played Maps & Unbeaten Author Medals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Most Played Workshop Maps
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Highest run volume across the Workshop catalogue
            </p>
          </div>
          <div className="bg-[#111827] border border-slate-800/80 rounded-lg divide-y divide-slate-800/60">
            {mostPlayedMaps.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">No map run data yet.</div>
            ) : (
              mostPlayedMaps.map((m) => (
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
                    <div className="text-xs text-slate-400 truncate">
                      {m.creator} · WR {formatTimeScore(m.recordScore)}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-sm font-semibold text-slate-100">{formatCompactNumber(m.runs)}</div>
                    <div className="text-[11px] text-slate-500">runs</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Unbeaten Author Medals
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Maps with at least 5 recorded runs where no one has beaten Author yet
            </p>
          </div>
          <div className="bg-[#111827] border border-slate-800/80 rounded-lg divide-y divide-slate-800/60">
            {unbeatenAuthorMaps.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                Every active map with 5+ runs currently has at least one Author medal.
              </div>
            ) : (
              unbeatenAuthorMaps.map((m) => (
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
                      Author {formatSeconds(m.authorSec)} · Best {formatTimeScore(m.recordScore)}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-sm font-semibold text-slate-100">{formatCompactNumber(m.runs)}</div>
                    <div className="text-[11px] text-slate-500">attempts</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Official Circuit Track Participation */}
      {circuitTracks.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Official Circuit Track Runs
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any track to open its leaderboard
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg self-start">
              {(['Season 2', 'Season 1'] as const).map((season) => (
                <button
                  key={season}
                  type="button"
                  onClick={() => setSeasonFilter(season)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    seasonFilter === season
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {season}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 space-y-3">
            {seasonTracks.map((track) => {
              const pct = (track.runs / maxTrackRuns) * 100;
              return (
                <button
                  key={track.boardId}
                  type="button"
                  onClick={() => onSelectCircuit(track.boardId)}
                  className="w-full text-left group space-y-1.5 rounded-md py-1 hover:bg-slate-800/30 px-2 -mx-2 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-slate-200 group-hover:text-amber-300 transition-colors truncate">
                      {track.label}
                      {track.leaderPersona && (
                        <span className="text-slate-500 font-normal">
                          {' · '}WR {formatTimeScore(track.bestScore)} ({track.leaderPersona})
                        </span>
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-slate-300 shrink-0">
                      {formatCompactNumber(track.runs)} runs
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500/80 group-hover:bg-amber-400 transition-colors"
                      style={{ width: `${Math.max(pct, 2)}%` }}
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
