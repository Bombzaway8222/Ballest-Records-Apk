import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { PlayerWorkshopEntry, PlayerWorkshopStats } from '../types/ballest';
import { formatDelta, formatTimeScore } from '../utils/format';
import { SafeMapImage } from './SafeMapImage';

export type WorkshopSortKey = 'best' | 'rank' | 'close' | 'runs' | 'newest' | 'az';
export type WorkshopMedalFilter = 'wr' | 'author' | 'gold' | 'silver' | 'bronze' | 'none' | null;

const SORT_OPTIONS: Array<{ id: WorkshopSortKey; label: string }> = [
  { id: 'best', label: 'Best placing' },
  { id: 'rank', label: 'Highest rank' },
  { id: 'close', label: 'Closest to record' },
  { id: 'runs', label: 'Most runs' },
  { id: 'newest', label: 'Newest maps' },
  { id: 'az', label: 'A to Z' },
];

const MEDAL_TILES: Array<{
  key: Exclude<WorkshopMedalFilter, null>;
  label: string;
  colorClass: string;
  activeBorder: string;
}> = [
  { key: 'wr', label: 'World Record', colorClass: 'text-amber-400', activeBorder: 'border-amber-500 bg-amber-500/10' },
  { key: 'author', label: 'Author', colorClass: 'text-emerald-400', activeBorder: 'border-emerald-500 bg-emerald-500/10' },
  { key: 'gold', label: 'Gold', colorClass: 'text-amber-300', activeBorder: 'border-amber-400 bg-amber-400/10' },
  { key: 'silver', label: 'Silver', colorClass: 'text-slate-200', activeBorder: 'border-slate-300 bg-slate-300/10' },
  { key: 'bronze', label: 'Bronze', colorClass: 'text-orange-400', activeBorder: 'border-orange-400 bg-orange-400/10' },
  { key: 'none', label: 'No Medal', colorClass: 'text-slate-400', activeBorder: 'border-slate-500 bg-slate-500/10' },
];

const PAGE_SIZE = 40;

interface PlayerWorkshopSectionProps {
  steamId: string;
  finishes: PlayerWorkshopEntry[];
  stats: PlayerWorkshopStats;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer?: (steamId: string) => void;
  emptyMessage?: string;
}

function getMedalLabel(entry: PlayerWorkshopEntry): { text: string; className: string } {
  if (entry.rank === 1) return { text: 'WR', className: 'text-amber-400 font-bold' };
  switch (entry.earned) {
    case 'author':
      return { text: 'Author', className: 'text-emerald-400 font-semibold' };
    case 'gold':
      return { text: 'Gold', className: 'text-amber-300 font-semibold' };
    case 'silver':
      return { text: 'Silver', className: 'text-slate-200 font-medium' };
    case 'bronze':
      return { text: 'Bronze', className: 'text-orange-400 font-medium' };
    default:
      return { text: '—', className: 'text-slate-500' };
  }
}

export function PlayerWorkshopSection({
  steamId,
  finishes,
  stats,
  onSelectMap,
  onSelectPlayer,
  emptyMessage = 'No Workshop finishes recorded yet.',
}: PlayerWorkshopSectionProps) {
  const [sort, setSort] = useState<WorkshopSortKey>('best');
  const [medalFilter, setMedalFilter] = useState<WorkshopMedalFilter>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);

  useEffect(() => {
    setSort('best');
    setMedalFilter(null);
    setQuery('');
    setShown(PAGE_SIZE);
  }, [steamId]);

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = finishes.filter((entry) => {
      if (medalFilter) {
        if (medalFilter === 'wr' && entry.rank !== 1) return false;
        if (medalFilter !== 'wr' && entry.earned !== medalFilter) return false;
      }
      if (q) {
        const hay = `${entry.title} ${entry.creator}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sort) {
        case 'rank':
          return a.rank - b.rank || b.field - a.field;
        case 'close':
          return (
            Number(a.rank === 1) - Number(b.rank === 1) ||
            a.gap / Math.max(1, a.score) - b.gap / Math.max(1, b.score)
          );
        case 'runs':
          return b.field - a.field || a.rank - b.rank;
        case 'newest':
          return b.created - a.created || a.rank - b.rank;
        case 'az':
          return a.title.localeCompare(b.title);
        case 'best':
        default:
          return (
            (a.rank - 1) / Math.max(1, a.field) - (b.rank - 1) / Math.max(1, b.field) ||
            b.field - a.field
          );
      }
    });
  }, [finishes, medalFilter, query, sort]);

  if (finishes.length === 0) {
    return (
      <div className="border border-slate-800/80 rounded-lg bg-[#111827] p-8 text-center text-sm text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  const visible = filteredAndSorted.slice(0, shown);

  return (
    <div className="space-y-4">
      {/* Medal Filter Breakdown */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        {MEDAL_TILES.map((tile) => {
          const count = stats.medals[tile.key] ?? 0;
          const active = medalFilter === tile.key;
          return (
            <button
              key={tile.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setMedalFilter((prev) => (prev === tile.key ? null : tile.key));
                setShown(PAGE_SIZE);
              }}
              className={`rounded-lg border p-3 text-left transition-all ${
                active
                  ? tile.activeBorder
                  : 'bg-[#111827] border-slate-800/80 hover:border-slate-600'
              } ${count === 0 && !active ? 'opacity-60' : ''}`}
            >
              <div className={`text-lg font-bold font-mono tabular-nums ${tile.colorClass}`}>
                {count.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">{tile.label}</div>
            </button>
          );
        })}
      </div>

      {/* Search & 6 Sort Filters */}
      <div className="space-y-3 bg-[#111827] border border-slate-800/80 rounded-lg p-3.5 sm:p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(PAGE_SIZE);
              }}
              placeholder="Filter maps or makers..."
              aria-label="Filter player Workshop maps or makers"
              className="h-10 sm:h-9 pl-8 pr-8 bg-[#0E1420] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 w-full"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setShown(PAGE_SIZE);
                }}
                aria-label="Clear map filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-400">
            {medalFilter && (
              <button
                type="button"
                onClick={() => {
                  setMedalFilter(null);
                  setShown(PAGE_SIZE);
                }}
                className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium"
              >
                <span>Clear {MEDAL_TILES.find((t) => t.key === medalFilter)?.label}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            <span className="font-mono tabular-nums">
              {filteredAndSorted.length.toLocaleString()}{' '}
              {filteredAndSorted.length === 1 ? 'map' : 'maps'}
            </span>
          </div>
        </div>

        <div
          className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#0E1420] border border-slate-800/80 rounded-lg w-full sm:w-auto"
          role="group"
          aria-label="Sort player Workshop maps"
        >
          {SORT_OPTIONS.map((opt) => {
            const active = sort === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSort(opt.id);
                  setShown(PAGE_SIZE);
                }}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results List */}
      <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
        {filteredAndSorted.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-400">No Workshop maps match your active filter.</p>
            <button
              type="button"
              onClick={() => {
                setMedalFilter(null);
                setQuery('');
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Cards (zero side scrolling) */}
            <div className="md:hidden divide-y divide-slate-800/60">
              {visible.map((w) => {
                const badge = getMedalLabel(w);
                return (
                  <button
                    key={`m-${w.pfid}`}
                    type="button"
                    onClick={() => onSelectMap(w.pfid)}
                    className={`w-full min-h-[64px] p-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 active:bg-slate-800/60 transition-colors ${
                      w.rank === 1 ? 'bg-amber-500/[0.03]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-9 rounded overflow-hidden border border-slate-800 shrink-0">
                        <SafeMapImage src={w.preview} alt={w.title} className="w-full h-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm text-slate-100 truncate">{w.title}</div>
                        <div className="text-[11px] text-slate-400 truncate">by {w.creator}</div>
                        <div className="text-xs font-mono tabular-nums mt-0.5 flex items-center gap-2">
                          <span>
                            <span className={w.rank === 1 ? 'text-amber-400 font-bold' : 'text-slate-300'}>
                              #{w.rank.toLocaleString()}
                            </span>{' '}
                            <span className="text-slate-500">/ {w.field.toLocaleString()}</span>
                          </span>
                          <span className={`text-[11px] font-sans ${badge.className}`}>{badge.text}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-sm font-semibold text-slate-100">{formatTimeScore(w.score)}</div>
                      <div className="text-[11px] text-slate-400">
                        {w.rank === 1 ? 'Record' : formatDelta(w.score, w.lead)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                    <th className="py-2.5 pl-4 pr-3 text-left font-medium">Workshop Map</th>
                    <th className="py-2.5 px-3 text-left font-medium w-24">Medal</th>
                    <th className="py-2.5 px-3 text-right font-medium w-28">Placing</th>
                    <th className="py-2.5 px-3 text-right font-medium w-28">Time</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium">Gap / Record</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {visible.map((w) => {
                    const badge = getMedalLabel(w);
                    return (
                      <tr
                        key={w.pfid}
                        className={`hover:bg-slate-800/40 h-12 transition-colors ${
                          w.rank === 1 ? 'bg-amber-500/[0.03]' : ''
                        }`}
                      >
                        <td className="py-2 pl-4 pr-3">
                          <button
                            type="button"
                            onClick={() => onSelectMap(w.pfid)}
                            className="flex items-center gap-3 text-left group min-w-0"
                          >
                            <div className="w-12 h-8 rounded overflow-hidden border border-slate-800 shrink-0">
                              <SafeMapImage src={w.preview} alt={w.title} className="w-full h-full" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate max-w-[280px]">
                                {w.title}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[280px]">
                                by {w.creator}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className={`py-2 px-3 text-xs ${badge.className}`}>{badge.text}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-xs">
                          <span className={w.rank === 1 ? 'text-amber-400 font-bold' : 'text-slate-200'}>
                            #{w.rank.toLocaleString()}
                          </span>{' '}
                          <span className="text-slate-500">/ {w.field.toLocaleString()}</span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100">
                          {formatTimeScore(w.score)}
                        </td>
                        <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-xs text-slate-400">
                          {w.rank === 1 ? (
                            <span className="text-amber-400 font-medium">WR</span>
                          ) : (
                            <div className="flex flex-col items-end">
                              <span>{formatDelta(w.score, w.lead)}</span>
                              {w.holder && (
                                <span className="text-[10px] text-slate-500 font-sans truncate max-w-[140px]">
                                  WR:{' '}
                                  {onSelectPlayer ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectPlayer(w.holder!.steamId)}
                                      className="text-slate-400 hover:text-amber-300"
                                    >
                                      {w.holder.persona}
                                    </button>
                                  ) : (
                                    w.holder.persona
                                  )}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {filteredAndSorted.length > shown && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setShown((prev) => prev + PAGE_SIZE)}
            className="min-h-[42px] px-5 py-2 text-xs font-semibold rounded-lg bg-[#111827] border border-slate-700 text-slate-200 hover:border-amber-500/70 hover:text-amber-300 transition-colors"
          >
            Show {Math.min(PAGE_SIZE, filteredAndSorted.length - shown)} More (
            {(filteredAndSorted.length - shown).toLocaleString()} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
