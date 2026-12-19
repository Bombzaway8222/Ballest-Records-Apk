import { useEffect, useState } from 'react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { MarbleAvatar } from '../components/MarbleAvatar';
import { SafeMapImage } from '../components/SafeMapImage';
import type { DailyChallengeData, DailyStandingPlayer } from '../types/ballest';
import { formatSeconds, formatTimeScore } from '../utils/format';

interface DailyViewProps {
  refreshSignal: number;
  highlightSteamId?: string | null;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer: (steamId: string) => void;
}

export function DailyView({
  refreshSignal,
  highlightSteamId = null,
  onSelectMap,
  onSelectPlayer,
}: DailyViewProps) {
  const [tab, setTab] = useState<'board' | 'standings'>('board');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [dailyData, setDailyData] = useState<DailyChallengeData | null>(null);
  const [standings, setStandings] = useState<DailyStandingPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    if (tab === 'board') {
      const params = new URLSearchParams();
      if (selectedDate) params.set('date', selectedDate);
      if (refreshSignal > 0) params.set('refresh', '1');
      const qs = params.toString() ? `?${params.toString()}` : '';

      fetch(`/api/daily${qs}`)
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((json: DailyChallengeData) => {
          if (active) setDailyData(json);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load Daily');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      const qs = refreshSignal > 0 ? '?refresh=1' : '';
      fetch(`/api/daily/standings${qs}`)
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((json: { players: DailyStandingPlayer[] }) => {
          if (active) setStandings(json.players || []);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load standings');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [tab, selectedDate, refreshSignal]);

  const current = dailyData?.current;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">Daily Challenge</h1>
          <p className="text-sm text-slate-400 mt-1">
            One featured Workshop map each day with live leaderboards and historical archive
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setTab('board')}
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'board'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Daily Board
          </button>
          <button
            type="button"
            onClick={() => setTab('standings')}
            className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
              tab === 'standings'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            All-Time Standings
          </button>
        </div>
      </div>

      {error ? (
        <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
          {error}
        </div>
      ) : tab === 'board' ? (
        loading && !current ? (
          <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
        ) : current ? (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
            <div className="xl:col-span-2 space-y-5 min-w-0">
              {/* Current Daily Card */}
              <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:gap-5 items-stretch">
                <button
                  type="button"
                  onClick={() => onSelectMap(current.pfid)}
                  className="w-full sm:w-52 h-40 sm:h-36 rounded-md overflow-hidden border border-slate-800 shrink-0 text-left group"
                >
                  <SafeMapImage
                    src={current.preview}
                    alt={current.title}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-200"
                  />
                </button>
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono tabular-nums text-amber-400">
                      {current.date} · {current.final ? 'Finalized' : 'Active'}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectMap(current.pfid)}
                      className="font-display text-xl font-bold text-slate-100 hover:text-amber-300 transition-colors mt-1 text-left truncate block max-w-full"
                    >
                      {current.title}
                    </button>
                    <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                      {current.entryCount} runs recorded · Map #{current.pfid}
                    </div>
                  </div>

                  {current.medals && current.medals.length >= 4 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80 text-xs font-mono tabular-nums">
                      <div>
                        <div className="text-slate-500">Author</div>
                        <div className="text-emerald-400 font-semibold">{formatSeconds(current.medals[3])}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Gold</div>
                        <div className="text-amber-400 font-semibold">{formatSeconds(current.medals[2])}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Silver</div>
                        <div className="text-slate-200 font-semibold">{formatSeconds(current.medals[1])}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Bronze</div>
                        <div className="text-orange-400 font-semibold">{formatSeconds(current.medals[0])}</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <LeaderboardTable
                rows={current.rows}
                mode="time"
                highlightSteamId={highlightSteamId}
                onSelectPlayer={onSelectPlayer}
                emptyMessage="No runs recorded for this Daily date."
              />
            </div>

            {/* Historical Archive Column */}
            <aside className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">Past Daily Archive</span>
                <div className="flex items-center gap-3">
                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate('')}
                      className="text-xs font-medium text-amber-400 hover:text-amber-300"
                    >
                      Today
                    </button>
                  )}
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {dailyData?.archive.length || 0} days
                  </span>
                </div>
              </div>
              <div className="max-h-[420px] xl:max-h-[600px] overflow-y-auto divide-y divide-slate-800/60">
                {(dailyData?.archive || []).map((day) => {
                  const active = day.date === current.date;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={`w-full min-h-[52px] px-4 py-2.5 text-left hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-3 ${
                        active ? 'bg-amber-500/10' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className={`text-xs font-medium truncate ${active ? 'text-amber-300' : 'text-slate-200'}`}>
                          {day.title}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {day.date} · {day.entryCount} runs
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {day.winner ? (
                          <>
                            <div className="text-xs text-slate-300 truncate max-w-[100px]">{day.winner.persona}</div>
                            <div className="text-[11px] font-mono tabular-nums text-amber-400">
                              {day.winner.score ? formatTimeScore(day.winner.score) : 'Leading'}
                            </div>
                          </>
                        ) : (
                          <span className="text-[11px] text-slate-500">—</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        ) : null
      ) : loading && standings.length === 0 ? (
        <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
      ) : (
        <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
          {highlightSteamId && (() => {
            const selfIdx = standings.findIndex((p) => p.steamId === highlightSteamId);
            if (selfIdx < 0) return null;
            const self = standings[selfIdx];
            return (
              <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 flex items-center justify-between gap-3 text-xs">
                <span className="text-amber-300 font-medium truncate">
                  Where you stand: <span className="font-mono tabular-nums font-bold">#{selfIdx + 1}</span> ({self.persona})
                </span>
                <span className="font-mono tabular-nums text-amber-200 shrink-0">
                  {self.podiums} podiums · {self.played}d played
                </span>
              </div>
            );
          })()}
          {/* Mobile All-Time Standings Cards */}
          <div className="md:hidden divide-y divide-slate-800/60">
            {standings.slice(0, 100).map((p, idx) => {
              const isSelf = Boolean(highlightSteamId && p.steamId === highlightSteamId);
              const rankColor =
                idx === 0
                  ? 'text-amber-400 font-bold'
                  : idx === 1
                    ? 'text-slate-200 font-semibold'
                    : idx === 2
                      ? 'text-orange-400 font-semibold'
                      : 'text-slate-400';
              return (
              <button
                key={`m-${p.steamId}`}
                type="button"
                onClick={() => onSelectPlayer(p.steamId)}
                className={`w-full p-3.5 text-left hover:bg-slate-800/40 active:bg-slate-800/60 transition-colors space-y-2.5 ${
                  isSelf
                    ? 'bg-amber-500/10 shadow-[inset_2px_0_0_0_#F59E0B]'
                    : idx === 0
                      ? 'bg-amber-500/[0.03]'
                      : ''
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className={`font-mono tabular-nums text-xs w-8 shrink-0 ${rankColor}`}>
                      #{idx + 1}
                    </span>
                    <MarbleAvatar
                      steamId={p.steamId}
                      persona={p.persona}
                      avatar={p.avatar}
                      size={28}
                    />
                    <span className="font-medium text-sm text-slate-100 truncate">
                      {p.persona}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs font-semibold text-slate-100">{p.podiums} podiums</div>
                    <div className="text-[11px] text-slate-400">{p.played}d · {p.playedRun}d streak</div>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 pl-10 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-slate-500">G </span>
                    <span className="text-amber-400 font-semibold">{p.gold}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">S </span>
                    <span className="text-slate-200">{p.silver}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">B </span>
                    <span className="text-orange-400">{p.bronze}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500">T10 </span>
                    <span className="text-slate-300">{p.top10}</span>
                  </div>
                </div>
              </button>
              );
            })}
          </div>

          {/* Desktop Standings Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                  <th className="py-2.5 pl-4 pr-3 text-right w-14 font-medium">Rank</th>
                  <th className="py-2.5 px-3 text-left font-medium">Player</th>
                  <th className="py-2.5 px-3 text-right font-medium">Gold</th>
                  <th className="py-2.5 px-3 text-right font-medium">Silver</th>
                  <th className="py-2.5 px-3 text-right font-medium">Bronze</th>
                  <th className="py-2.5 px-3 text-right font-medium">Podiums</th>
                  <th className="py-2.5 px-3 text-right font-medium">Top 10</th>
                  <th className="py-2.5 px-3 text-right font-medium">Played</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-medium">Best Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {standings.slice(0, 100).map((p, idx) => {
                  const rankColor =
                    idx === 0
                      ? 'text-amber-400 font-bold'
                      : idx === 1
                        ? 'text-slate-200 font-semibold'
                        : idx === 2
                          ? 'text-orange-400 font-semibold'
                          : 'text-slate-400';
                  const isSelf = Boolean(highlightSteamId && p.steamId === highlightSteamId);
                  return (
                  <tr
                    key={p.steamId}
                    className={`hover:bg-slate-800/40 h-10 transition-colors ${
                      isSelf
                        ? 'bg-amber-500/10 shadow-[inset_2px_0_0_0_#F59E0B]'
                        : idx === 0
                          ? 'bg-amber-500/[0.03]'
                          : ''
                    }`}
                  >
                    <td className={`py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs ${rankColor}`}>
                      #{idx + 1}
                    </td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(p.steamId)}
                        className="flex items-center gap-2.5 text-left hover:text-amber-300 transition-colors"
                      >
                        <MarbleAvatar
                          steamId={p.steamId}
                          persona={p.persona}
                          avatar={p.avatar}
                          size={24}
                        />
                        <span className="font-medium text-slate-100 truncate max-w-[200px]">
                          {p.persona}
                        </span>
                      </button>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-400 font-semibold">
                      {p.gold}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-200">
                      {p.silver}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-orange-400">
                      {p.bronze}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100">
                      {p.podiums}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                      {p.top10}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                      {p.played}
                    </td>
                    <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-slate-400">
                      {p.playedRun}d
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
