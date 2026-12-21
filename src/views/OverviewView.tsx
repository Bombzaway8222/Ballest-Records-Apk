import { ArrowRight, Calendar, ExternalLink, Flag, Layers, Map as MapIcon, Trophy, Users } from 'lucide-react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { SafeMapImage } from '../components/SafeMapImage';
import type { OverviewData } from '../types/ballest';
import { formatCompactNumber, formatSeconds, formatTimeScore } from '../utils/format';
import type { NavSection } from '../components/Sidebar';

interface OverviewViewProps {
  data: OverviewData | null;
  loading: boolean;
  error: string | null;
  onNavigate: (section: NavSection) => void;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer: (steamId: string) => void;
  onSelectCampaign: (slug: string) => void;
}

export function OverviewView({
  data,
  loading,
  error,
  onNavigate,
  onSelectMap,
  onSelectPlayer,
  onSelectCampaign,
}: OverviewViewProps) {
  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-lg bg-[#111827] border border-slate-800/80" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80" />
          <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
        Unable to load direct Steam data: {error}
      </div>
    );
  }

  if (!data) return null;

  const daily = data.daily;
  const circuit = data.circuit;
  const snapshotMissing = !data.asOf && !circuit && !daily;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-100 text-balance">
            Direct Steam Telemetry — Ballest of Them All
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Reading straight from{' '}
            <a
              href="https://steamcommunity.com/app/3339810/workshop/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-200 hover:text-amber-300 underline decoration-slate-700 underline-offset-4 inline-flex items-center gap-1"
            >
              Steam (App ID 3339810)
              <ExternalLink className="w-3 h-3" />
            </a>
            {data.asOf ? (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-slate-400">
                  Snapshot updated {new Date(data.asOf).toLocaleString()}
                </span>
              </>
            ) : (
              <>
                {' · '}
                <span className="text-slate-400">Live public Workshop mode</span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('players')}
          className="bg-[#111827] border border-slate-800/80 hover:border-slate-700 hover:bg-[#131C2E] rounded-lg p-4 text-left transition-all group"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>{data.asOf ? 'Ranked Players' : 'Players Online'}</span>
            <Users className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 transition-colors" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(data.totals.players)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data.asOf ? 'Steam global index' : 'Live on Steam right now'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('maps')}
          className="bg-[#111827] border border-slate-800/80 hover:border-slate-700 hover:bg-[#131C2E] rounded-lg p-4 text-left transition-all group"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Workshop Maps</span>
            <MapIcon className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 transition-colors" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {formatCompactNumber(data.totals.maps)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data.asOf ? 'Maps with recorded runs' : 'Live from Steam Workshop'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('circuit')}
          className="bg-[#111827] border border-slate-800/80 hover:border-slate-700 hover:bg-[#131C2E] rounded-lg p-4 text-left transition-all group"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Official Circuit Tracks</span>
            <Flag className="w-3.5 h-3.5 text-slate-500 group-hover:text-amber-400 transition-colors" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-slate-100 font-mono tabular-nums">
            {data.totals.tracks}
          </div>
          <div className="mt-1 text-xs text-slate-500">Seasons 1 &amp; 2 combined</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('daily')}
          className="bg-[#111827] border border-slate-800/80 hover:border-slate-700 hover:bg-[#131C2E] rounded-lg p-4 text-left transition-all group"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Today&apos;s Daily Entries</span>
            <Calendar className="w-3.5 h-3.5 text-amber-400/80 group-hover:text-amber-400 transition-colors" />
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold text-amber-400 font-mono tabular-nums">
            {daily ? formatCompactNumber(daily.entryCount) : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {daily ? `${daily.title} · ${daily.date}` : 'Daily board'}
          </div>
        </button>
      </div>

      {snapshotMissing && (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg px-4 py-3 text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            Live Steam Workshop maps, collections, and online player count are active with zero API key. Leaderboard
            times &amp; Circuit ranks appear once <span className="font-mono text-slate-100">collector/data/snapshot.json</span> is
            generated.
          </span>
          <span className="font-mono text-[11px] text-amber-300 whitespace-nowrap">
            Steam-only mode · App ID 3339810
          </span>
        </div>
      )}

      {/* 2-Column Live Split: Daily Spotlight + Season 2 Circuit */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        {/* Daily Spotlight */}
        {daily && (
          <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 min-w-0">
                  <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">Today&apos;s Daily Challenge</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('daily')}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1"
                >
                  <span>Full Daily</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 items-stretch">
                <button
                  type="button"
                  onClick={() => onSelectMap(daily.pfid)}
                  className="w-full sm:w-44 h-36 sm:h-28 rounded-md overflow-hidden border border-slate-800 shrink-0 text-left group"
                >
                  <SafeMapImage
                    src={daily.preview}
                    alt={daily.title}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-200"
                  />
                </button>
                <div className="min-w-0 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectMap(daily.pfid)}
                      className="font-display text-lg font-bold text-slate-100 hover:text-amber-300 transition-colors text-left truncate block max-w-full"
                    >
                      {daily.title}
                    </button>
                    <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                      {daily.date} · {daily.entryCount} runs · #{daily.pfid}
                    </div>
                  </div>

                  {daily.medals && daily.medals.length >= 4 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-800/80 text-xs font-mono tabular-nums">
                      <div>
                        <div className="text-slate-500">Author</div>
                        <div className="text-emerald-400 font-medium">{formatSeconds(daily.medals[3])}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Gold</div>
                        <div className="text-amber-400 font-medium">{formatSeconds(daily.medals[2])}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Silver</div>
                        <div className="text-slate-200 font-medium">{formatSeconds(daily.medals[1])}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Bronze</div>
                        <div className="text-orange-400 font-medium">{formatSeconds(daily.medals[0])}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <LeaderboardTable
                rows={daily.rows.slice(0, 6)}
                mode="time"
                showSkin={false}
                onSelectPlayer={onSelectPlayer}
              />
            </div>
          </section>
        )}

        {/* Season 2 Circuit Standings */}
        {circuit && (
          <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 min-w-0">
                  <Flag className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">{circuit.title}</span>
                  <span className="text-xs font-normal text-slate-400 hidden sm:inline shrink-0">
                    · {circuit.countText}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('circuit')}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1"
                >
                  <span>All Tracks</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Top 5 Visual Bar Comparison */}
              {circuit.topBars.length > 0 && (
                <div className="space-y-2 py-1">
                  {circuit.topBars.slice(0, 5).map((bar, idx) => (
                    <div key={`${bar.persona}-${idx}`} className="flex items-center gap-2.5 sm:gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => bar.steamId && onSelectPlayer(bar.steamId)}
                        className="w-24 sm:w-28 truncate text-left text-slate-300 hover:text-amber-300 font-medium shrink-0 transition-colors"
                      >
                        {bar.persona}
                      </button>
                      <div className="flex-1 h-2 bg-slate-800/90 rounded-sm overflow-hidden min-w-0">
                        <div
                          className={`h-full rounded-sm ${
                            idx === 0
                              ? 'bg-amber-400'
                              : idx === 1
                                ? 'bg-slate-300'
                                : idx === 2
                                  ? 'bg-orange-400/80'
                                  : 'bg-slate-500/80'
                          }`}
                          style={{ width: `${Math.max(4, bar.widthPct)}%` }}
                        />
                      </div>
                      <span className="w-16 text-right font-mono tabular-nums text-slate-200 shrink-0">
                        {bar.scoreText}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <LeaderboardTable
                rows={circuit.rows.slice(0, 6)}
                mode="points"
                showSkin={false}
                pods={circuit.pods}
                onSelectPlayer={onSelectPlayer}
              />
            </div>
          </section>
        )}
      </div>

      {/* Trending Workshop Maps */}
      {data.trending.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-100">Featured Workshop Maps</h2>
              <p className="text-xs text-slate-400">
                Active community maps with live world records and author beat counts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('maps')}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Browse {formatCompactNumber(data.totals.maps)} Maps</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {data.trending.slice(0, 6).map((m) => (
              <div
                key={m.pfid}
                className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden flex flex-col hover:border-slate-600 hover:bg-[#131C2E] transition-all"
              >
                <button
                  type="button"
                  onClick={() => onSelectMap(m.pfid)}
                  className="h-40 w-full overflow-hidden text-left group relative"
                >
                  <SafeMapImage
                    src={m.preview}
                    alt={m.title}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-200"
                  />
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectMap(m.pfid)}
                      className="font-display text-base font-bold text-slate-100 hover:text-amber-300 transition-colors text-left line-clamp-1"
                    >
                      {m.title}
                    </button>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      by{' '}
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(m.cid)}
                        className="text-slate-300 hover:text-amber-300"
                      >
                        {m.creator}
                      </button>
                      {m.entryCount > 0 && (
                        <>
                          {' · '}
                          <span className="font-mono tabular-nums">{m.entryCount.toLocaleString()} runs</span>
                        </>
                      )}
                      {' · '}
                      <span className="font-mono tabular-nums">
                        {m.sessions.toLocaleString()} {m.entryCount > 0 ? 'plays' : 'subs'}
                      </span>
                    </div>
                  </div>

                  {m.top3 && m.top3.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-800/80 space-y-1 text-xs">
                      {m.top3.slice(0, 3).map(([sid, name, score], idx) => (
                        <div key={`${m.pfid}-${sid}-${idx}`} className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectPlayer(sid)}
                            className="flex items-center gap-2 min-w-0 text-left hover:text-amber-300 transition-colors"
                          >
                            <span
                              className={`font-mono tabular-nums w-4 ${
                                idx === 0 ? 'text-amber-400 font-bold' : 'text-slate-500'
                              }`}
                            >
                              {idx + 1}.
                            </span>
                            <span className="truncate text-slate-200">{name}</span>
                          </button>
                          <span className="font-mono tabular-nums text-slate-300 shrink-0">
                            {formatTimeScore(score)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Featured Campaigns */}
      {data.campaigns.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <h2 className="font-display text-lg font-bold text-slate-100">Active Campaigns</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('campaigns')}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>All Campaigns</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.campaigns.slice(0, 3).map((camp) => (
              <button
                key={camp.slug}
                type="button"
                onClick={() => onSelectCampaign(camp.slug)}
                className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 text-left hover:border-slate-600 hover:bg-[#131C2E] transition-all space-y-3"
              >
                <div className="grid grid-cols-3 gap-1.5 h-20 rounded-md overflow-hidden bg-slate-900">
                  {[0, 1, 2].map((idx) => (
                    <SafeMapImage
                      key={idx}
                      src={camp.previews[idx] || camp.previews[0]}
                      alt={camp.title}
                      className="w-full h-full"
                    />
                  ))}
                </div>
                <div>
                  <div className="font-display font-bold text-slate-100 text-base truncate">{camp.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    by {camp.creator} · {camp.mapCountText} · {camp.playerCountText}
                  </div>
                </div>
                {camp.leaderName && (
                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-slate-200 font-medium">{camp.leaderName}</span>
                    </span>
                    <span className="font-mono tabular-nums text-amber-400">{camp.leaderPointsText} pts</span>
                  </div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
