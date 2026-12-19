import { useEffect, useState } from 'react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { SafeMapImage } from '../components/SafeMapImage';
import type { CircuitBoardData } from '../types/ballest';
import { formatSeconds } from '../utils/format';

interface CircuitViewProps {
  refreshSignal: number;
  initialBoardId?: string | null;
  highlightSteamId?: string | null;
  onBoardChange?: (boardId: string) => void;
  onSelectPlayer: (steamId: string) => void;
}

export function CircuitView({
  refreshSignal,
  initialBoardId,
  highlightSteamId,
  onBoardChange,
  onSelectPlayer,
}: CircuitViewProps) {
  const [boardId, setBoardIdState] = useState(initialBoardId || 'OverallLeaderboard_EASeason2');
  const [data, setData] = useState<CircuitBoardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next = initialBoardId || 'OverallLeaderboard_EASeason2';
    setBoardIdState((prev) => (prev === next ? prev : next));
  }, [initialBoardId]);

  const setBoardId = (next: string) => {
    setBoardIdState(next);
    onBoardChange?.(next);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      board: boardId,
      ...(refreshSignal > 0 ? { refresh: '1' } : {}),
    });

    fetch(`/api/circuit?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: CircuitBoardData) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load circuit');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [boardId, refreshSignal]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-lg bg-[#111827] border border-slate-800/80" />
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            {data.title}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {data.group} · {data.countText}
          </p>
        </div>

        {/* Season Tabs */}
        {data.seasons.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
            {data.seasons.map((season) => (
              <button
                key={season.boardId}
                type="button"
                onClick={() => setBoardId(season.boardId)}
                className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  season.active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {season.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Track Strip Selector */}
      {data.tracks.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Select Circuit Track or Overall Standings</span>
            <div className="flex items-center gap-3">
              {data.group === 'Season 1' && (
                <div className="inline-flex items-center gap-1 p-0.5 bg-[#111827] border border-slate-800/80 rounded-md">
                  <button
                    type="button"
                    onClick={() => setBoardId('OverallLeaderboard_S1Current')}
                    className={`px-2 py-1 text-xs rounded transition-colors ${
                      boardId === 'OverallLeaderboard_S1Current'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Current
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardId('OverallLeaderboard')}
                    className={`px-2 py-1 text-xs rounded transition-colors ${
                      boardId === 'OverallLeaderboard'
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Final
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  const overallTab = data.seasons.find((s) => s.active) || data.seasons[0];
                  if (overallTab) setBoardId(overallTab.boardId);
                }}
                className={`font-medium transition-colors py-1 ${
                  data.isOverall ? 'text-amber-400' : 'text-slate-300 hover:text-amber-300'
                }`}
              >
                Overall Standings
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {data.tracks.map((track) => (
              <button
                key={track.boardId}
                type="button"
                onClick={() => setBoardId(track.boardId)}
                className={`bg-[#111827] border rounded-lg overflow-hidden text-left transition-all ${
                  track.active || boardId === track.boardId
                    ? 'border-amber-500 ring-1 ring-amber-500/40 bg-amber-500/[0.06]'
                    : 'border-slate-800/80 hover:border-slate-600'
                }`}
              >
                <div className="h-16 w-full overflow-hidden">
                  <SafeMapImage src={track.img} alt={track.name} className="w-full h-full" />
                </div>
                <div className="p-2">
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    {track.label}. {track.name}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5 flex items-center justify-between gap-1">
                    <span className="text-amber-400">{track.bestTime}</span>
                    <span className="truncate text-slate-500">{track.runs.replace(' runs', '')}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Individual Track Preview & Medal Targets */}
      {!data.isOverall && (data.preview || (data.medals && data.medals.length >= 3)) && (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:gap-5 items-stretch">
          {data.preview && (
            <div className="w-full sm:w-56 h-36 sm:h-32 rounded-md overflow-hidden border border-slate-800 shrink-0">
              <SafeMapImage src={data.preview} alt={data.title} className="w-full h-full" />
            </div>
          )}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs text-amber-400 font-medium">{data.group} · Circuit Track</div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-100 mt-0.5 truncate">
                {data.title}
              </h2>
              <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                {data.countText}
              </div>
            </div>
            {data.medals && data.medals.length >= 3 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80 text-xs font-mono tabular-nums">
                {data.medals.length >= 4 && (
                  <div>
                    <div className="text-slate-500">Author</div>
                    <div className="text-emerald-400 font-semibold">{formatSeconds(data.medals[3])}</div>
                  </div>
                )}
                <div>
                  <div className="text-slate-500">Gold</div>
                  <div className="text-amber-400 font-semibold">{formatSeconds(data.medals[2])}</div>
                </div>
                <div>
                  <div className="text-slate-500">Silver</div>
                  <div className="text-slate-200 font-semibold">{formatSeconds(data.medals[1])}</div>
                </div>
                <div>
                  <div className="text-slate-500">Bronze</div>
                  <div className="text-orange-400 font-semibold">{formatSeconds(data.medals[0])}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top 6 Visual Bars */}
      {data.topBars.length > 0 && (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 sm:p-5 space-y-2.5">
          <div className="text-xs font-medium text-slate-400 mb-2">Top Contenders</div>
          {data.topBars.map((bar, idx) => (
            <div key={`${bar.persona}-${idx}`} className="flex items-center gap-2.5 sm:gap-3 text-xs">
              <button
                type="button"
                onClick={() => bar.steamId && onSelectPlayer(bar.steamId)}
                className="w-24 sm:w-32 truncate text-left text-slate-200 hover:text-amber-300 font-medium shrink-0 py-1"
              >
                {bar.persona}
              </button>
              <div className="flex-1 h-2.5 bg-slate-800/90 rounded-sm overflow-hidden min-w-0">
                <div
                  className={`h-full rounded-sm transition-all duration-300 ${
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
              <span className="w-16 sm:w-20 text-right font-mono tabular-nums text-slate-200 shrink-0">
                {bar.scoreText}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className={`space-y-2 transition-opacity ${loading ? 'opacity-70' : ''}`}>
        <div className="text-xs text-slate-400">
          Top {data.rows.length} ranked entries {loading ? '(updating...)' : ''}
        </div>
        <LeaderboardTable
          rows={data.rows}
          mode={data.isOverall ? 'points' : 'time'}
          showSkin={!data.isOverall}
          pods={data.isOverall ? data.pods : null}
          highlightSteamId={highlightSteamId}
          onSelectPlayer={onSelectPlayer}
        />
      </div>
    </div>
  );
}
