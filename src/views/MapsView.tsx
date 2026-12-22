import { useEffect, useState } from 'react';
import { Search, Shuffle, X } from 'lucide-react';
import { SafeMapImage } from '../components/SafeMapImage';
import { fetchBallestJson } from '../lib/ballestClient';
import type { WorkshopMapItem } from '../types/ballest';
import { formatRelativeTimestamp, formatSeconds, formatTimeScore } from '../utils/format';

interface MapsViewProps {
  refreshSignal: number;
  selfSteamId?: string | null;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer: (steamId: string) => void;
}

const FILTER_TABS = [
  { id: 'all', label: 'All Maps' },
  { id: 'unbeaten', label: 'Unbeaten Author' },
  { id: 'tight', label: 'Tight Top 3' },
  { id: 'quiet', label: 'Quiet Maps' },
];

const STATUS_TABS = [
  { id: 'all', label: 'Any Status' },
  { id: 'unplayed', label: 'Unplayed' },
  { id: 'completed', label: 'Completed' },
  { id: 'needAuthor', label: 'Need Author' },
];

const MIN_RUNS_OPTIONS = [
  { id: '0', label: 'All runs' },
  { id: '10', label: '10+ runs' },
  { id: '50', label: '50+ runs' },
  { id: '100', label: '100+ runs' },
  { id: '500', label: '500+ runs' },
];

const SORT_OPTIONS = [
  { id: 'plays', label: 'Most Played' },
  { id: 'runs', label: 'Most Runs' },
  { id: 'newest', label: 'Newest First' },
  { id: 'tight', label: 'Closest Top 3' },
  { id: 'crowd', label: 'Most Competitive' },
];

export function MapsView({ refreshSignal, selfSteamId, onSelectMap, onSelectPlayer }: MapsViewProps) {
  const [query, setQuery] = useState('');
  const [creator, setCreator] = useState('');
  const [minRuns, setMinRuns] = useState('0');
  const [filter, setFilter] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('plays');
  const [limit, setLimit] = useState(48);
  const [items, setItems] = useState<WorkshopMapItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalCatalog, setTotalCatalog] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickingRandom, setPickingRandom] = useState(false);
  const [randomNotice, setRandomNotice] = useState<string | null>(null);

  const effectiveStatus = selfSteamId ? status : 'all';

  const buildFilterParams = (extra?: Record<string, string>) => {
    const params = new URLSearchParams({
      q: query,
      filter,
      sort,
      ...(creator.trim() ? { creator: creator.trim() } : {}),
      ...(Number(minRuns) > 0 ? { minRuns } : {}),
      ...(selfSteamId && effectiveStatus !== 'all'
        ? { steamId: selfSteamId, status: effectiveStatus }
        : {}),
      ...(refreshSignal > 0 ? { refresh: '1' } : {}),
      ...(extra ?? {}),
    });
    return params;
  };

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      setRandomNotice(null);
      try {
        const params = buildFilterParams({ limit: String(limit) });
        const json = await fetchBallestJson<{
          items?: WorkshopMapItem[];
          total?: number;
          totalCatalog?: number;
        }>(`/api/maps?${params.toString()}`);
        if (active) {
          setItems(json.items || []);
          setTotal(json.total || 0);
          setTotalCatalog(json.totalCatalog || 0);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load maps');
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, creator, minRuns, filter, effectiveStatus, selfSteamId, sort, limit, refreshSignal]);

  const handleRandomMap = async () => {
    setPickingRandom(true);
    setRandomNotice(null);
    try {
      const params = buildFilterParams({ random: '1' });
      const json = await fetchBallestJson<{ item?: WorkshopMapItem | null; total?: number }>(
        `/api/maps?${params.toString()}`,
      );
      if (json.item?.pfid) {
        onSelectMap(json.item.pfid);
      } else {
        setRandomNotice('No maps match your current filters.');
      }
    } catch (err) {
      setRandomNotice(err instanceof Error ? err.message : 'Could not pick a random map.');
    } finally {
      setPickingRandom(false);
    }
  };

  const resetAllFilters = () => {
    setQuery('');
    setCreator('');
    setMinRuns('0');
    setFilter('all');
    setStatus('all');
    setLimit(48);
    setRandomNotice(null);
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(creator.trim()) ||
    minRuns !== '0' ||
    filter !== 'all' ||
    effectiveStatus !== 'all';

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-slate-100">Workshop Map Catalog</h1>
          <p className="text-sm text-slate-400 mt-1">
            Showing{' '}
            <span className="font-mono tabular-nums text-slate-200">{items.length}</span> of{' '}
            <span className="font-mono tabular-nums text-slate-200">{total.toLocaleString()}</span> matching maps (
            {totalCatalog.toLocaleString()} total indexed)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleRandomMap}
            disabled={pickingRandom}
            className="h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 text-xs font-medium whitespace-nowrap transition-colors shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>{pickingRandom ? 'Picking...' : 'Random Map'}</span>
          </button>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort maps"
            className="h-10 sm:h-9 px-3 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-amber-500/70 flex-1 sm:flex-initial"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto] gap-2.5">
        <div className="relative min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(48);
            }}
            placeholder="Search map title or ID..."
            className="h-10 sm:h-9 pl-8 pr-8 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 w-full"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setLimit(48);
              }}
              aria-label="Clear map search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="relative min-w-0">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={creator}
            onChange={(e) => {
              setCreator(e.target.value);
              setLimit(48);
            }}
            placeholder="Filter by creator..."
            aria-label="Filter by creator"
            className="h-10 sm:h-9 pl-8 pr-8 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 w-full"
          />
          {creator && (
            <button
              type="button"
              onClick={() => {
                setCreator('');
                setLimit(48);
              }}
              aria-label="Clear creator filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={minRuns}
          onChange={(e) => {
            setMinRuns(e.target.value);
            setLimit(48);
          }}
          aria-label="Minimum runs"
          className="h-10 sm:h-9 px-3 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-amber-500/70 w-full lg:w-auto"
        >
          {MIN_RUNS_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetAllFilters}
            className="h-10 sm:h-9 px-3 rounded-lg border border-slate-800 bg-[#111827] text-xs font-medium text-slate-400 hover:text-slate-100 hover:border-slate-600 transition-colors whitespace-nowrap"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Segmented Filter Tabs + Signed-In Status Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setLimit(48);
                }}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {selfSteamId && (
          <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
            {STATUS_TABS.map((tab) => {
              const active = effectiveStatus === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatus(tab.id);
                    setLimit(48);
                  }}
                  className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                    active
                      ? 'bg-slate-700 text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {randomNotice && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-lg bg-slate-900 border border-slate-700/80 text-xs text-slate-300 flex items-center justify-between gap-3"
        >
          <span>{randomNotice}</span>
          <button
            type="button"
            onClick={() => setRandomNotice(null)}
            aria-label="Dismiss notice"
            className="text-slate-500 hover:text-slate-200 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error ? (
        <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
          {error}
        </div>
      ) : loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-64 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm text-slate-400">No Workshop maps match your current search and filters.</p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((m) => (
              <div
                key={m.pfid}
                className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden flex flex-col hover:border-slate-600 hover:bg-[#131C2E] transition-all"
              >
                <button
                  type="button"
                  onClick={() => onSelectMap(m.pfid)}
                  className="h-36 w-full overflow-hidden text-left group"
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
                      {' · '}
                      <span className="font-mono tabular-nums">{m.entryCount.toLocaleString()} runs</span>
                      {' · '}
                      <span>{formatRelativeTimestamp(m.created)}</span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs gap-3">
                    <div className="min-w-0">
                      <div className="text-slate-500">World Record</div>
                      {m.top3?.[0] ? (
                        <button
                          type="button"
                          onClick={() => onSelectPlayer(m.top3[0][0])}
                          className="font-medium text-amber-400 hover:text-amber-300 truncate block max-w-[150px] text-left"
                        >
                          {m.top3[0][1]}
                        </button>
                      ) : (
                        <span className="text-slate-500">Unclaimed</span>
                      )}
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-slate-100 font-semibold">
                        {m.top3?.[0] ? formatTimeScore(m.top3[0][2]) : '—'}
                      </div>
                      <div className="text-slate-500">
                        AT {m.author ? formatSeconds(m.author) : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {items.length < total && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + 48)}
                className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#111827] border border-slate-700 text-slate-200 hover:border-amber-500/70 hover:text-amber-300 transition-colors"
              >
                Load More Maps ({(total - items.length).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
