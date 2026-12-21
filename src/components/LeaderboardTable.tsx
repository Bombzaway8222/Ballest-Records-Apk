import { useEffect, useState } from 'react';
import type { CircuitPodiumCounts, LeaderboardRow } from '../types/ballest';
import { formatBallSkin, formatDelta, formatPoints, formatTimeScore } from '../utils/format';
import { MarbleAvatar } from './MarbleAvatar';

interface LeaderboardTableProps {
  rows: LeaderboardRow[];
  mode: 'time' | 'points';
  onSelectPlayer: (steamId: string) => void;
  showSkin?: boolean;
  pods?: Record<string, CircuitPodiumCounts> | null;
  highlightSteamId?: string | null;
  emptyMessage?: string;
}

function renderMedalCounts(pod: CircuitPodiumCounts | undefined) {
  if (!pod || (pod.gold === 0 && pod.silver === 0 && pod.bronze === 0)) {
    return <span className="text-slate-600">—</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-xs">
      {pod.gold > 0 && (
        <span className="inline-flex items-center gap-0.5 text-amber-400 font-semibold" title={`${pod.gold} × 1st place`}>
          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
          {pod.gold}
        </span>
      )}
      {pod.silver > 0 && (
        <span className="inline-flex items-center gap-0.5 text-slate-200 font-medium" title={`${pod.silver} × 2nd place`}>
          <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" aria-hidden="true" />
          {pod.silver}
        </span>
      )}
      {pod.bronze > 0 && (
        <span className="inline-flex items-center gap-0.5 text-orange-400 font-medium" title={`${pod.bronze} × 3rd place`}>
          <span className="w-2 h-2 rounded-full bg-orange-400 shrink-0" aria-hidden="true" />
          {pod.bronze}
        </span>
      )}
    </span>
  );
}

export function LeaderboardTable({
  rows,
  mode,
  onSelectPlayer,
  showSkin = true,
  pods = null,
  highlightSteamId = null,
  emptyMessage = 'No leaderboard entries recorded yet.',
}: LeaderboardTableProps) {
  const [visibleCount, setVisibleCount] = useState(100);
  const firstKey = rows[0] ? `${rows[0].rank}-${rows[0].steamId}-${rows.length}` : 'empty';
  useEffect(() => {
    setVisibleCount(100);
  }, [firstKey]);

  if (rows.length === 0) {
    return (
      <div className="border border-slate-800/80 rounded-lg bg-[#111827] p-8 text-center text-sm text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  const leadScore = rows[0]?.score ?? null;
  const showMedals = Boolean(pods && Object.keys(pods).length > 0 && mode === 'points');
  const selfRow = highlightSteamId
    ? rows.find((r) => r.steamId === highlightSteamId) ?? null
    : null;
  const visibleRows = rows.slice(0, visibleCount);
  const remaining = Math.max(0, rows.length - visibleRows.length);

  return (
    <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
      {selfRow && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 flex items-center justify-between gap-3 text-xs">
          <span className="text-amber-300 font-medium truncate">
            Where you stand: <span className="font-mono tabular-nums font-bold">#{selfRow.rank}</span> ({selfRow.persona})
          </span>
          <span className="font-mono tabular-nums text-amber-200 shrink-0">
            {mode === 'points' ? `${formatPoints(selfRow.score)} pts` : formatTimeScore(selfRow.score)}
          </span>
        </div>
      )}
      {/* Mobile Stacked List (no horizontal scrolling) */}
      <div className="md:hidden divide-y divide-slate-800/60">
        {visibleRows.map((row) => {
          const rankColor =
            row.rank === 1
              ? 'text-amber-400 font-bold'
              : row.rank === 2
                ? 'text-slate-200 font-semibold'
                : row.rank === 3
                  ? 'text-orange-400 font-semibold'
                  : 'text-slate-500';
          const pod = showMedals ? pods?.[row.steamId] : undefined;
          const hasPod = Boolean(pod && (pod.gold > 0 || pod.silver > 0 || pod.bronze > 0));

          const isSelf = Boolean(highlightSteamId && row.steamId === highlightSteamId);

          return (
            <button
              key={`m-${row.rank}-${row.steamId}`}
              type="button"
              onClick={() => onSelectPlayer(row.steamId)}
              className={`w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 active:bg-slate-800/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400 ${
                isSelf
                  ? 'bg-amber-500/10 shadow-[inset_2px_0_0_0_#F59E0B]'
                  : row.rank === 1
                    ? 'bg-amber-500/[0.03]'
                    : ''
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className={`font-mono tabular-nums text-xs w-8 shrink-0 ${rankColor}`}>
                  #{row.rank}
                </span>
                <MarbleAvatar
                  steamId={row.steamId}
                  persona={row.persona}
                  avatar={row.avatar}
                  size={28}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-100 truncate">
                    {row.persona}
                  </div>
                  {showSkin && mode === 'time' && row.skin && (
                    <div className="text-[11px] text-slate-400 truncate">
                      {formatBallSkin(row.skin)}
                    </div>
                  )}
                  {hasPod && (
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {renderMedalCounts(pod)}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-sm font-semibold text-slate-100">
                  {mode === 'points' ? formatPoints(row.score) : formatTimeScore(row.score)}
                </div>
                <div className="text-[11px] text-slate-400">
                  {row.rank === 1
                    ? 'Lead'
                    : formatDelta(row.score, leadScore, mode === 'points')}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop Data Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
              <th className="py-2.5 pl-4 pr-3 text-right w-14 font-medium">Rank</th>
              <th className="py-2.5 px-3 text-left font-medium">Player</th>
              {showSkin && mode === 'time' && (
                <th className="py-2.5 px-3 text-left font-medium">Ball</th>
              )}
              {showMedals && (
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Podiums</th>
              )}
              <th className="py-2.5 px-3 text-right font-medium">
                {mode === 'points' ? 'Points' : 'Time'}
              </th>
              <th className="py-2.5 pl-3 pr-4 text-right font-medium w-28">
                {mode === 'points' ? 'Behind #1' : 'Gap'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {visibleRows.map((row) => {
              const rankColor =
                row.rank === 1
                  ? 'text-amber-400 font-bold'
                  : row.rank === 2
                    ? 'text-slate-200 font-semibold'
                    : row.rank === 3
                      ? 'text-orange-400 font-semibold'
                      : 'text-slate-500';
              const pod = showMedals ? pods?.[row.steamId] : undefined;

              const isSelf = Boolean(highlightSteamId && row.steamId === highlightSteamId);

              return (
                <tr
                  key={`${row.rank}-${row.steamId}`}
                  className={`hover:bg-slate-800/40 transition-colors h-10 ${
                    isSelf
                      ? 'bg-amber-500/10 shadow-[inset_2px_0_0_0_#F59E0B]'
                      : row.rank === 1
                        ? 'bg-amber-500/[0.03]'
                        : ''
                  }`}
                >
                  <td className={`py-2 pl-4 pr-3 text-right font-mono tabular-nums text-xs ${rankColor}`}>
                    #{row.rank}
                  </td>
                  <td className="py-2 px-3 text-left">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(row.steamId)}
                      className="flex items-center gap-2.5 text-left group focus-visible:outline-none focus-visible:underline"
                    >
                      <MarbleAvatar
                        steamId={row.steamId}
                        persona={row.persona}
                        avatar={row.avatar}
                        size={24}
                      />
                      <span className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate max-w-[260px]">
                        {row.persona}
                      </span>
                    </button>
                  </td>
                  {showSkin && mode === 'time' && (
                    <td className="py-2 px-3 text-left text-xs text-slate-400 truncate max-w-[140px]">
                      {formatBallSkin(row.skin)}
                    </td>
                  )}
                  {showMedals && (
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {renderMedalCounts(pod)}
                    </td>
                  )}
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100 font-medium">
                    {mode === 'points' ? formatPoints(row.score) : formatTimeScore(row.score)}
                  </td>
                  <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-xs text-slate-400">
                    {row.rank === 1
                      ? 'Lead'
                      : formatDelta(row.score, leadScore, mode === 'points')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {remaining > 0 && (
        <div className="border-t border-slate-800/80 px-4 py-3 flex items-center justify-center bg-[#0F1623]">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 100)}
            className="px-4 py-1.5 text-xs font-medium text-slate-200 bg-slate-800/70 hover:bg-slate-700/80 rounded-md transition-colors"
          >
            Show more ({remaining.toLocaleString()} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
