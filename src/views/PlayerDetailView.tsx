import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Pin, Swords } from 'lucide-react';
import { MarbleAvatar } from '../components/MarbleAvatar';
import { PlayerCampaignsStrip } from '../components/PlayerCampaignsStrip';
import { PlayerDailySummaryStrip } from '../components/PlayerDailySummaryStrip';
import { PlayerMadeSection } from '../components/PlayerMadeSection';
import { PlayerStatsStrip } from '../components/PlayerStatsStrip';
import { PlayerWorkshopSection } from '../components/PlayerWorkshopSection';
import { fetchBallestJson } from '../lib/ballestClient';
import type { PlayerDetailData, PlayerMadeMap } from '../types/ballest';
import { formatDelta, formatPercentile, formatPoints, formatTimeScore } from '../utils/format';

interface PlayerDetailViewProps {
  steamId: string;
  refreshSignal: number;
  selfSteamId?: string | null;
  isRival?: boolean;
  rivalsFull?: boolean;
  onToggleRival?: (player: { steamId: string; persona: string; avatar?: string | null }) => void;
  onBack: () => void;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer?: (steamId: string) => void;
  onSelectCampaign?: (slug: string) => void;
  onCompare?: (steamId: string) => void;
}

export function PlayerDetailView({
  steamId,
  refreshSignal,
  selfSteamId,
  isRival = false,
  rivalsFull = false,
  onToggleRival,
  onBack,
  onSelectMap,
  onSelectPlayer,
  onSelectCampaign,
  onCompare,
}: PlayerDetailViewProps) {
  const [data, setData] = useState<PlayerDetailData | null>(null);
  const [tab, setTab] = useState<'circuit' | 'workshop' | 'daily' | 'made'>('circuit');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    setTab('circuit');

    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetchBallestJson<PlayerDetailData>(`/api/player/${encodeURIComponent(steamId)}${qs}`)
      .then((json) => {
        if (active) {
          setData(json);
          if (json.runCount === 0 && json.workshop.length > 0) {
            setTab('workshop');
          }
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load player');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [steamId, refreshSignal]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 rounded-lg bg-[#111827] border border-slate-800/80" />
        <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100 py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
          {error}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const madeMaps: PlayerMadeMap[] =
    data.madeDetails && data.madeDetails.length > 0
      ? data.madeDetails
      : data.made.map((m) => ({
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

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors self-start py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-xs">
          {onToggleRival && selfSteamId !== data.steamId && (
            <button
              type="button"
              disabled={!isRival && rivalsFull}
              onClick={() =>
                onToggleRival({
                  steamId: data.steamId,
                  persona: data.persona,
                  avatar: data.avatar,
                })
              }
              title={!isRival && rivalsFull ? 'Remove a pinned rival to add another' : undefined}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border font-medium transition-colors disabled:opacity-50 ${
                isRival
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-slate-700 bg-[#111827] text-slate-300 hover:border-amber-500/60 hover:text-amber-300'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
              <span>{isRival ? 'Pinned Rival' : 'Pin Rival'}</span>
            </button>
          )}
          {onCompare && (
            <button
              type="button"
              onClick={() => onCompare(data.steamId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 font-medium transition-colors"
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Compare</span>
            </button>
          )}
          <a
            href={data.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1 py-1"
          >
            <span>Steam Profile</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Player Header */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <MarbleAvatar
            steamId={data.steamId}
            persona={data.persona}
            avatar={data.avatar}
            size={60}
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-100 truncate">
              {data.persona}
            </h1>
            <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5 break-words">
              Steam ID {data.steamId}
              {data.allSeasons && (
                <>
                  {' · '}#{data.allSeasons.rank.toLocaleString()} all seasons ({formatPoints(data.allSeasons.score)} pts)
                </>
              )}
              {data.holds > 0 && (
                <>
                  {' · '}
                  <span className="text-amber-400">
                    {data.holds} Circuit WR{data.holds === 1 ? '' : 's'} held
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5 font-mono tabular-nums text-left md:text-right border-t border-slate-800/80 pt-4 md:border-t-0 md:pt-0">
          <div>
            <div className="text-xs text-slate-500">Circuit Tracks</div>
            <div className="text-lg font-bold text-slate-100">
              {data.runCount}/{data.totalTracks}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500" title="Circuit 1st place podium finishes">Circuit 1st</div>
            <div className="text-lg font-bold text-amber-400">{data.medals.gold}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500" title="Circuit 2nd place podium finishes">Circuit 2nd</div>
            <div className="text-lg font-bold text-slate-200">{data.medals.silver}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500" title="Circuit 3rd place podium finishes">Circuit 3rd</div>
            <div className="text-lg font-bold text-orange-400">{data.medals.bronze}</div>
          </div>
        </div>
      </div>

      {/* Individual Player Stats Breakdown */}
      <PlayerStatsStrip data={data} />

      {/* Campaign Standings */}
      {data.campaigns && data.campaigns.length > 0 && onSelectCampaign && (
        <PlayerCampaignsStrip campaigns={data.campaigns} onSelectCampaign={onSelectCampaign} />
      )}

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
        <button
          type="button"
          onClick={() => setTab('circuit')}
          className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
            tab === 'circuit' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Circuit ({data.runCount})
        </button>
        <button
          type="button"
          onClick={() => setTab('workshop')}
          className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
            tab === 'workshop' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Workshop ({data.workshop.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
            tab === 'daily' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Daily ({data.daily.length})
        </button>
        {madeMaps.length > 0 && (
          <button
            type="button"
            onClick={() => setTab('made')}
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'made' ? 'bg-amber-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Maps Made ({madeMaps.length})
          </button>
        )}
      </div>

      {tab === 'circuit' && (
        <div className="space-y-6">
          {data.seasons.map((season) => {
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
                              {tier.tier} ·{' '}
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
                        <th className="py-2.5 px-3 text-left font-medium">Tier</th>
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
                            <td className="py-2 px-3 text-xs text-slate-400">{tier.tier}</td>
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
      )}

      {tab === 'workshop' && (
        <PlayerWorkshopSection
          steamId={data.steamId}
          finishes={data.workshop}
          stats={data.workshopStats}
          onSelectMap={onSelectMap}
          onSelectPlayer={onSelectPlayer}
        />
      )}

      {tab === 'daily' && (
        <div className="space-y-4">
          <PlayerDailySummaryStrip dailySummary={data.dailySummary} daily={data.daily} />
          <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
          {data.daily.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No Daily challenge finishes recorded.</div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-800/60">
                {data.daily.map((d) => (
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
                    {data.daily.map((d) => (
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
      )}

      {tab === 'made' && (
        <PlayerMadeSection
          maps={madeMaps}
          onSelectMap={onSelectMap}
          onSelectPlayer={onSelectPlayer}
        />
      )}
    </div>
  );
}
