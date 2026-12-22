import { useEffect } from 'react';
import { History, Trash2 } from 'lucide-react';
import { useProgressHistory } from '../hooks/useProgressHistory';
import type { PlayerDetailData, PlayerStatsData } from '../types/ballest';

interface ProgressHistorySectionProps {
  steamId: string;
  data: PlayerDetailData;
  communityStats: PlayerStatsData | null;
}

function formatSnapshotDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function renderDelta(current: number | null, prev: number | null, lowerIsBetter = false) {
  if (current === null || prev === null) return null;
  const diff = current - prev;
  if (diff === 0) return <span className="text-slate-500">0</span>;
  const improved = lowerIsBetter ? diff < 0 : diff > 0;
  const text = lowerIsBetter
    ? diff < 0
      ? `▲ ${Math.abs(diff)}`
      : `▼ ${diff}`
    : diff > 0
      ? `+${diff}`
      : `${diff}`;
  return (
    <span className={improved ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
      {text}
    </span>
  );
}

export function ProgressHistorySection({
  steamId,
  data,
  communityStats,
}: ProgressHistorySectionProps) {
  const { entries, latest, previous, recordSnapshot, clearHistory } = useProgressHistory(steamId);

  useEffect(() => {
    const asOf = communityStats?.asOf;
    if (!asOf) return;
    recordSnapshot({
      asOf,
      overallRank: data.allSeasons?.rank ?? null,
      overallScore: data.allSeasons?.score ?? null,
      wrAll: data.globalStats?.wrAll ?? data.workshopStats.medals.wr + data.medals.gold,
      authorMedals: data.workshopStats.medals.author,
      podiumAll:
        data.globalStats?.podiumAll ??
        data.workshopStats.podiums + data.medals.gold + data.medals.silver + data.medals.bronze,
      mapsFinished: data.workshopStats.mapsFinished ?? data.workshop.length,
      circuitRuns: data.runCount,
      wrRank: communityStats?.viewerRankings?.byWr?.rank ?? null,
      authorRank: communityStats?.viewerRankings?.byAuthor?.rank ?? null,
      podiumRank: communityStats?.viewerRankings?.byPodiums?.rank ?? null,
      activeRank: communityStats?.viewerRankings?.byActive?.rank ?? null,
    });
  }, [communityStats, data, recordSnapshot]);

  const ordered = [...entries].reverse();

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-100 flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Progress Snapshots</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Saved in this browser each time a new data snapshot is loaded — tracks your real changes over time
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={clearHistory}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-800 bg-[#111827] text-xs text-slate-400 hover:text-rose-300 hover:border-rose-900/60 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {!latest ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-6 text-sm text-slate-400">
          Your first snapshot baseline will be recorded once a leaderboard snapshot timestamp is available.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Delta Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
            {[
              {
                label: 'Overall Rank',
                value: latest.overallRank !== null ? `#${latest.overallRank.toLocaleString()}` : '—',
                delta: previous ? renderDelta(latest.overallRank, previous.overallRank, true) : null,
              },
              {
                label: 'World Records',
                value: latest.wrAll.toLocaleString(),
                delta: previous ? renderDelta(latest.wrAll, previous.wrAll) : null,
              },
              {
                label: 'Author Medals',
                value: latest.authorMedals.toLocaleString(),
                delta: previous ? renderDelta(latest.authorMedals, previous.authorMedals) : null,
              },
              {
                label: 'Total Podiums',
                value: latest.podiumAll.toLocaleString(),
                delta: previous ? renderDelta(latest.podiumAll, previous.podiumAll) : null,
              },
              {
                label: 'Maps Finished',
                value: latest.mapsFinished.toLocaleString(),
                delta: previous ? renderDelta(latest.mapsFinished, previous.mapsFinished) : null,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-[#111827] border border-slate-800/80 rounded-lg p-3 min-w-0"
              >
                <div className="text-[11px] font-sans text-slate-400 truncate">{item.label}</div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="text-lg font-bold text-slate-100">{item.value}</span>
                  <span className="text-[11px] shrink-0">{item.delta}</span>
                </div>
              </div>
            ))}
          </div>

          {!previous ? (
            <div className="bg-[#111827] border border-slate-800/80 rounded-lg px-4 py-3 text-xs text-slate-400">
              Baseline saved from{' '}
              <span className="font-mono text-slate-200">{formatSnapshotDate(latest.asOf)}</span>.
              Come back after the next leaderboard snapshot update to see your changes here.
            </div>
          ) : (
            <div className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden">
              {/* Mobile stacked rows */}
              <div className="sm:hidden divide-y divide-slate-800/60">
                {ordered.slice(0, 8).map((entry) => (
                  <div key={`m-${entry.asOf}`} className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-200">
                        {formatSnapshotDate(entry.asOf)}
                      </span>
                      <span className="font-mono tabular-nums text-amber-400 font-semibold">
                        {entry.overallRank !== null ? `#${entry.overallRank.toLocaleString()}` : '—'}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                      <div>
                        <div className="font-sans text-slate-500">WRs</div>
                        <div className="text-slate-200">{entry.wrAll}</div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Author</div>
                        <div className="text-emerald-300">{entry.authorMedals}</div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Pods</div>
                        <div className="text-slate-200">{entry.podiumAll}</div>
                      </div>
                      <div>
                        <div className="font-sans text-slate-500">Maps</div>
                        <div className="text-slate-200">{entry.mapsFinished}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden sm:block">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0F1623] text-slate-400">
                      <th className="py-2 pl-4 pr-3 text-left font-medium">Snapshot</th>
                      <th className="py-2 px-3 text-right font-medium">Rank</th>
                      <th className="py-2 px-3 text-right font-medium">WRs</th>
                      <th className="py-2 px-3 text-right font-medium">Author</th>
                      <th className="py-2 px-3 text-right font-medium">Podiums</th>
                      <th className="py-2 pl-3 pr-4 text-right font-medium">Maps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                    {ordered.slice(0, 10).map((entry) => (
                      <tr key={entry.asOf} className="hover:bg-slate-800/40 h-9">
                        <td className="py-1.5 pl-4 pr-3 text-slate-300">
                          {formatSnapshotDate(entry.asOf)}
                        </td>
                        <td className="py-1.5 px-3 text-right text-amber-400 font-semibold">
                          {entry.overallRank !== null ? `#${entry.overallRank.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right text-slate-200">{entry.wrAll}</td>
                        <td className="py-1.5 px-3 text-right text-emerald-300">{entry.authorMedals}</td>
                        <td className="py-1.5 px-3 text-right text-slate-200">{entry.podiumAll}</td>
                        <td className="py-1.5 pl-3 pr-4 text-right text-slate-200">{entry.mapsFinished}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
