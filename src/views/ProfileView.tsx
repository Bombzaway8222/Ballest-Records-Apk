import { useEffect, useState } from 'react';
import { BarChart3, Bookmark, ExternalLink, LogIn, LogOut, Pin, Swords, Trash2, X } from 'lucide-react';
import { MarbleAvatar } from '../components/MarbleAvatar';
import { PlayerCampaignsStrip } from '../components/PlayerCampaignsStrip';
import { PlayerDailySummaryStrip } from '../components/PlayerDailySummaryStrip';
import { PlayerMadeSection } from '../components/PlayerMadeSection';
import { PlayerStatsStrip } from '../components/PlayerStatsStrip';
import { PlayerWorkshopSection } from '../components/PlayerWorkshopSection';
import { SafeMapImage } from '../components/SafeMapImage';
import type { SteamAuthUser } from '../hooks/useSteamAuth';
import { fetchBallestJson } from '../lib/ballestClient';
import type { MapDetail, PinnedRival, PlayerDetailData, PlayerMadeMap } from '../types/ballest';
import { formatDelta, formatPercentile, formatPoints, formatTimeScore } from '../utils/format';

interface ProfileViewProps {
  user: SteamAuthUser | null;
  connecting: boolean;
  authError: string | null;
  refreshSignal: number;
  rivals?: PinnedRival[];
  onRemoveRival?: (steamId: string) => void;
  onSignInWithSteam: () => void;
  onSignOut: () => void;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer?: (steamId: string) => void;
  onSelectCampaign?: (slug: string) => void;
  onCompare?: (steamId: string, rivalId?: string | null) => void;
  onOpenMyStats?: () => void;
  onToggleSaveMap: (pfid: string) => void;
}

export function ProfileView({
  user,
  connecting,
  authError,
  refreshSignal,
  rivals = [],
  onRemoveRival,
  onSignInWithSteam,
  onSignOut,
  onSelectMap,
  onSelectPlayer,
  onSelectCampaign,
  onCompare,
  onOpenMyStats,
  onToggleSaveMap,
}: ProfileViewProps) {
  const [playerData, setPlayerData] = useState<PlayerDetailData | null>(null);
  const [savedMaps, setSavedMaps] = useState<MapDetail[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'circuit' | 'workshop' | 'daily' | 'made' | 'saved'>('circuit');

  const steamId = user?.steamId;

  useEffect(() => {
    if (!steamId) {
      setPlayerData(null);
      setStatsError(null);
      return;
    }

    let active = true;
    setLoadingStats(true);
    setStatsError(null);
    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetchBallestJson<PlayerDetailData>(`/api/player/${encodeURIComponent(steamId)}${qs}`)
      .then((json) => {
        if (active) {
          setPlayerData(json);
          if (json.runCount === 0 && json.workshop.length > 0) {
            setActiveTab((prev) => (prev === 'circuit' ? 'workshop' : prev));
          }
        }
      })
      .catch((err) => {
        if (active) {
          setStatsError(err instanceof Error ? err.message : 'Unable to load player stats');
        }
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });

    return () => {
      active = false;
    };
  }, [steamId, refreshSignal]);

  useEffect(() => {
    if (!user || user.savedMapPfids.length === 0) {
      setSavedMaps([]);
      return;
    }
    let active = true;
    Promise.all(
      user.savedMapPfids.slice(0, 12).map((pfid) =>
        fetchBallestJson<MapDetail>(`/api/map/${encodeURIComponent(pfid)}`).catch(() => null)
      )
    ).then((results) => {
      if (active) {
        setSavedMaps(results.filter((m): m is MapDetail => m !== null));
      }
    });
    return () => {
      active = false;
    };
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-8 sm:py-12">
        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
            <LogIn className="w-6 h-6 text-amber-400" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-slate-100">Sign in with Steam</h1>
            <p className="text-sm text-slate-400">
              Authenticate directly with your Steam account to view your live Circuit, Workshop, and Daily records and bookmark maps.
            </p>
          </div>
          {authError && (
            <div role="alert" className="px-3 py-2 rounded-lg bg-red-950/40 border border-red-900/60 text-xs text-red-200">
              {authError}
            </div>
          )}
          <button
            type="button"
            onClick={onSignInWithSteam}
            disabled={connecting}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>{connecting ? 'Connecting to Steam...' : 'Sign In with Steam'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Steam Profile Header */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <MarbleAvatar
            steamId={user.steamId}
            persona={user.persona}
            avatar={user.avatar || playerData?.avatar}
            size={60}
          />
          <div className="min-w-0 space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-100 truncate">
              {user.persona}
            </h1>
            <div className="text-xs text-slate-400 font-mono tabular-nums break-words">
              Steam ID {user.steamId}
              {playerData?.allSeasons && (
                <>
                  {' · '}#{playerData.allSeasons.rank.toLocaleString()} all seasons (
                  {formatPoints(playerData.allSeasons.score)} pts)
                </>
              )}
              {playerData && playerData.holds > 0 && (
                <>
                  {' · '}
                  <span className="text-amber-400">
                    {playerData.holds} Circuit WR{playerData.holds === 1 ? '' : 's'} held
                  </span>
                </>
              )}
              {' · '}
              <span>
                {user.authSource === 'steam-web-api' ? 'Steam Web API' : 'Steam OpenID'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenMyStats && (
            <button
              type="button"
              onClick={onOpenMyStats}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>My Stats</span>
            </button>
          )}
          {onCompare && (
            <button
              type="button"
              onClick={() => onCompare(user.steamId)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors"
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Compare</span>
            </button>
          )}
          <a
            href={user.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-slate-500 transition-colors"
          >
            <span>Steam Profile</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 text-slate-400 hover:text-red-300 hover:border-red-900/60 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {statsError && (
        <div role="alert" className="border border-red-900/60 bg-red-950/20 rounded-lg p-4 text-xs text-red-200">
          Could not load live Ballest Records stats for this Steam account: {statsError}
        </div>
      )}

      {/* Individual Player Stats Summary */}
      {playerData && <PlayerStatsStrip data={playerData} />}

      {/* Campaign Standings */}
      {playerData?.campaigns && playerData.campaigns.length > 0 && onSelectCampaign && (
        <PlayerCampaignsStrip campaigns={playerData.campaigns} onSelectCampaign={onSelectCampaign} />
      )}

      {/* Tracked Rivals */}
      {rivals.length > 0 && (
        <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Tracked Rivals ({rivals.length})</span>
            </h2>
            <span className="text-[11px] text-slate-500">Saved on this device</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {rivals.map((r) => (
              <div
                key={r.steamId}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0E1420] px-2.5 py-2 min-w-0"
              >
                <button
                  type="button"
                  onClick={() => onSelectPlayer?.(r.steamId)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left hover:text-amber-300 transition-colors"
                >
                  <MarbleAvatar steamId={r.steamId} persona={r.persona} avatar={r.avatar} size={24} />
                  <span className="text-xs font-medium text-slate-100 truncate">{r.persona}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {onCompare && r.steamId !== user.steamId && (
                    <button
                      type="button"
                      onClick={() => onCompare(user.steamId, r.steamId)}
                      aria-label={`Compare you vs ${r.persona}`}
                      title={`Compare you vs ${r.persona}`}
                      className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800/70 transition-colors"
                    >
                      <Swords className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onRemoveRival && (
                    <button
                      type="button"
                      onClick={() => onRemoveRival(r.steamId)}
                      aria-label={`Unpin ${r.persona}`}
                      title={`Unpin ${r.persona}`}
                      className="p-1.5 rounded text-slate-500 hover:text-rose-300 hover:bg-slate-800/70 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setActiveTab('circuit')}
          className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
            activeTab === 'circuit'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Circuit ({playerData?.runCount ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('workshop')}
          className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
            activeTab === 'workshop'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Workshop ({playerData?.workshop.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('daily')}
          className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
            activeTab === 'daily'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Daily ({playerData?.daily.length ?? 0})
        </button>
        {playerData && ((playerData.madeDetails?.length ?? 0) > 0 || playerData.made.length > 0) && (
          <button
            type="button"
            onClick={() => setActiveTab('made')}
            className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
              activeTab === 'made'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Maps Made ({(playerData.madeDetails?.length ?? 0) > 0 ? playerData.madeDetails!.length : playerData.made.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('saved')}
          className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
            activeTab === 'saved'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Saved ({user.savedMapPfids.length})
        </button>
      </div>

      {loadingStats && activeTab !== 'saved' ? (
        <div className="h-64 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
      ) : activeTab === 'circuit' && playerData ? (
        playerData.seasons.length === 0 ? (
          <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center text-sm text-slate-400">
            No Circuit runs recorded yet for this Steam account.
          </div>
        ) : (
          <div className="space-y-6">
            {playerData.seasons.map((season) => {
              let sAuthor = 0;
              let sGold = 0;
              let sSilver = 0;
              let sBronze = 0;
              for (const tier of season.tiers) {
                for (const tr of tier.tracks) {
                  const earned = tr.finish?.earned;
                  if (earned === 'author') sAuthor++;
                  else if (earned === 'gold') sGold++;
                  else if (earned === 'silver') sSilver++;
                  else if (earned === 'bronze') sBronze++;
                }
              }
              const medalSummaryParts: string[] = [];
              if (sAuthor > 0) medalSummaryParts.push(`${sAuthor} AT`);
              if (sGold > 0) medalSummaryParts.push(`${sGold} Gold`);
              if (sSilver > 0) medalSummaryParts.push(`${sSilver} Silver`);
              if (sBronze > 0) medalSummaryParts.push(`${sBronze} Bronze`);
              return (
              <section key={season.group} className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h2 className="font-display text-lg font-bold text-slate-100">{season.group}</h2>
                    {medalSummaryParts.length > 0 && (
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {medalSummaryParts.join(' · ')}
                      </span>
                    )}
                  </div>
                  {season.overall && (
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      Rank #{season.overall.rank.toLocaleString()} · {formatPoints(season.overall.score)} pts
                    </span>
                  )}
                </div>
                <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-slate-800/60">
                    {season.tiers.flatMap((tier) =>
                      tier.tracks.map((track) => {
                        const earned = track.finish?.earned;
                        const medalText =
                          earned === 'author'
                            ? 'Author'
                            : earned === 'gold'
                              ? 'Gold'
                              : earned === 'silver'
                                ? 'Silver'
                                : earned === 'bronze'
                                  ? 'Bronze'
                                  : null;
                        const medalClass =
                          earned === 'author'
                            ? 'text-emerald-400'
                            : earned === 'gold'
                              ? 'text-amber-400'
                              : earned === 'silver'
                                ? 'text-slate-200'
                                : 'text-orange-400';
                        return (
                        <div key={`m-${track.name}`} className="p-3.5 flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-sm text-slate-100 truncate">{track.display}</div>
                            <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span>
                                {track.finish
                                  ? `#${track.finish.rank.toLocaleString()} / ${track.field.toLocaleString()}`
                                  : 'Unranked'}
                              </span>
                              {track.finish && formatPercentile(track.finish.rank, track.field) && (
                                <span className="text-slate-500">
                                  ({formatPercentile(track.finish.rank, track.field)})
                                </span>
                              )}
                              {medalText && (
                                <span className={`font-sans font-medium ${medalClass}`}>· {medalText}</span>
                              )}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-sm font-semibold text-slate-100">
                              {track.finish ? formatTimeScore(track.finish.score) : '—'}
                            </div>
                            <div className="text-xs text-slate-400">
                              {track.finish ? formatDelta(track.finish.score, track.finish.lead) : '—'}
                              {track.points > 0 && (
                                <span className="text-amber-400 ml-1.5">· {track.points} pts</span>
                              )}
                            </div>
                          </div>
                        </div>
                        );
                      })
                    )}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                          <th className="py-2.5 pl-4 pr-3 text-left font-medium">Track</th>
                          <th className="py-2.5 px-3 text-left font-medium">Medal</th>
                          <th className="py-2.5 px-3 text-right font-medium">Rank</th>
                          <th className="py-2.5 px-3 text-right font-medium">Time</th>
                          <th className="py-2.5 px-3 text-right font-medium">Gap to WR</th>
                          <th className="py-2.5 pl-3 pr-4 text-right font-medium">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {season.tiers.flatMap((tier) =>
                          tier.tracks.map((track) => {
                            const earned = track.finish?.earned;
                            const medalText =
                              earned === 'author'
                                ? 'Author'
                                : earned === 'gold'
                                  ? 'Gold'
                                  : earned === 'silver'
                                    ? 'Silver'
                                    : earned === 'bronze'
                                      ? 'Bronze'
                                      : '—';
                            const medalClass =
                              earned === 'author'
                                ? 'text-emerald-400 font-semibold'
                                : earned === 'gold'
                                  ? 'text-amber-400 font-semibold'
                                  : earned === 'silver'
                                    ? 'text-slate-200 font-medium'
                                    : earned === 'bronze'
                                      ? 'text-orange-400 font-medium'
                                      : 'text-slate-500';
                            return (
                            <tr key={track.name} className="hover:bg-slate-800/40 h-10">
                              <td className="py-2 pl-4 pr-3 font-medium text-slate-100">{track.display}</td>
                              <td className={`py-2 px-3 text-xs ${medalClass}`}>{medalText}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-slate-300">
                                {track.finish ? (
                                  <span className="inline-flex items-baseline justify-end gap-1.5">
                                    <span>
                                      #{track.finish.rank.toLocaleString()} / {track.field.toLocaleString()}
                                    </span>
                                    {formatPercentile(track.finish.rank, track.field) && (
                                      <span className="text-[11px] text-slate-500">
                                        {formatPercentile(track.finish.rank, track.field)}
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100">
                                {track.finish ? formatTimeScore(track.finish.score) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-slate-400">
                                {track.finish ? formatDelta(track.finish.score, track.finish.lead) : '—'}
                              </td>
                              <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-amber-400">
                                {track.points > 0 ? track.points.toLocaleString() : '—'}
                              </td>
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
              );
            })}
          </div>
        )
      ) : activeTab === 'workshop' && playerData ? (
        <PlayerWorkshopSection
          steamId={user.steamId}
          finishes={playerData.workshop}
          stats={playerData.workshopStats}
          onSelectMap={onSelectMap}
          onSelectPlayer={onSelectPlayer}
          emptyMessage="No Workshop finishes recorded yet for this Steam account."
        />
      ) : activeTab === 'made' && playerData ? (
        <PlayerMadeSection
          maps={
            (playerData.madeDetails && playerData.madeDetails.length > 0
              ? playerData.madeDetails
              : playerData.made.map((m): PlayerMadeMap => ({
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
                })))
          }
          onSelectMap={onSelectMap}
          onSelectPlayer={onSelectPlayer}
        />
      ) : activeTab === 'daily' && playerData ? (
        <div className="space-y-4">
          <PlayerDailySummaryStrip dailySummary={playerData.dailySummary} daily={playerData.daily} />
          <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
          {playerData.daily.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No Daily challenge finishes recorded yet for this Steam account.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-800/60">
                {playerData.daily.map((d) => (
                  <button
                    key={`m-${d.date}-${d.pfid}`}
                    type="button"
                    onClick={() => onSelectMap(d.pfid)}
                    className="w-full min-h-[56px] p-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm text-slate-100 truncate">{d.title}</div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                        {d.date} · #{d.rank} / {d.field}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0 text-sm font-semibold text-slate-100">
                      {formatTimeScore(d.score)}
                    </div>
                  </button>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                      <th className="py-2.5 pl-4 pr-3 text-left font-medium">Date</th>
                      <th className="py-2.5 px-3 text-left font-medium">Map</th>
                      <th className="py-2.5 px-3 text-right font-medium">Rank</th>
                      <th className="py-2.5 pl-3 pr-4 text-right font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {playerData.daily.map((d) => (
                      <tr key={`${d.date}-${d.pfid}`} className="hover:bg-slate-800/40 h-10">
                        <td className="py-2 pl-4 pr-3 font-mono tabular-nums text-xs text-slate-400">{d.date}</td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => onSelectMap(d.pfid)}
                            className="font-medium text-slate-100 hover:text-amber-300 text-left"
                          >
                            {d.title}
                          </button>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-slate-300">
                          #{d.rank} / {d.field}
                        </td>
                        <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-slate-100">
                          {formatTimeScore(d.score)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          </div>
        </div>
      ) : (
        <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
          {savedMaps.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Bookmark className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">No saved maps yet</p>
              <p className="text-xs text-slate-500">
                Open any Workshop map and click Save Map to keep quick shortcuts here.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Saved Map Cards */}
              <div className="md:hidden divide-y divide-slate-800/60">
                {savedMaps.map((m) => (
                  <div key={`m-${m.pfid}`} className="p-3.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectMap(m.pfid)}
                      className="min-w-0 flex-1 flex items-center gap-3 text-left py-1"
                    >
                      <div className="w-12 h-8 rounded overflow-hidden border border-slate-800 shrink-0">
                        <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm text-slate-100 truncate hover:text-amber-300">
                          {m.title}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 truncate">
                          by {m.creator} ·{' '}
                          <span className="font-mono tabular-nums text-amber-400">
                            {formatTimeScore(m.record)}
                          </span>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleSaveMap(m.pfid)}
                      aria-label={`Remove ${m.title} from saved maps`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-300 shrink-0 -mr-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                      <th className="py-2.5 pl-4 pr-3 text-left font-medium">Saved Workshop Map</th>
                      <th className="py-2.5 px-3 text-left font-medium">Creator</th>
                      <th className="py-2.5 px-3 text-right font-medium">World Record</th>
                      <th className="py-2.5 pl-3 pr-4 text-right font-medium w-20">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {savedMaps.map((m) => (
                      <tr key={m.pfid} className="hover:bg-slate-800/40 h-11">
                        <td className="py-2 pl-4 pr-3">
                          <button
                            type="button"
                            onClick={() => onSelectMap(m.pfid)}
                            className="flex items-center gap-3 font-medium text-slate-100 hover:text-amber-300 text-left"
                          >
                            <div className="w-11 h-7 rounded overflow-hidden border border-slate-800 shrink-0">
                              <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full" />
                            </div>
                            <span className="truncate max-w-[260px]">{m.title}</span>
                          </button>
                        </td>
                        <td className="py-2 px-3 text-xs text-slate-400">{m.creator}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-400">
                          {formatTimeScore(m.record)}
                        </td>
                        <td className="py-2 pl-3 pr-4 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleSaveMap(m.pfid)}
                            aria-label={`Remove ${m.title} from saved maps`}
                            className="p-1 text-slate-500 hover:text-red-300"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
