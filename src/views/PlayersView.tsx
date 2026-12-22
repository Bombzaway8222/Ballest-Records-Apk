import { useEffect, useState } from 'react';
import { ChevronDown, Hammer, Pin, Search, Swords, Users, X } from 'lucide-react';
import { MarbleAvatar } from '../components/MarbleAvatar';
import { SafeMapImage } from '../components/SafeMapImage';
import { fetchBallestJson } from '../lib/ballestClient';
import type { CreatorStat, GlobalPlayerStat, PinnedRival } from '../types/ballest';

interface PlayersViewProps {
  refreshSignal: number;
  highlightSteamId?: string | null;
  rivals?: PinnedRival[];
  onRemoveRival?: (steamId: string) => void;
  onSelectPlayer: (steamId: string) => void;
  onSelectMap?: (pfid: string) => void;
  onOpenCompare?: (playerA?: string | null, playerB?: string | null) => void;
}

const SORT_TABS = [
  { id: 'wrAll', label: 'All WRs' },
  { id: 'top5All', label: 'Top 5s' },
  { id: 'wrWorkshop', label: 'Workshop WRs' },
  { id: 'podiumAll', label: 'Total Podiums' },
  { id: 'wrCircuit', label: 'Circuit WRs' },
  { id: 'mapsFinished', label: 'Maps Finished' },
];

const CREATOR_SORT_TABS = [
  { id: 'maps', label: 'Most Maps' },
  { id: 'plays', label: 'Most Plays' },
  { id: 'runs', label: 'Most Runs' },
  { id: 'newest', label: 'Newest' },
];

export function PlayersView({
  refreshSignal,
  highlightSteamId,
  rivals = [],
  onRemoveRival,
  onSelectPlayer,
  onSelectMap,
  onOpenCompare,
}: PlayersViewProps) {
  const [mode, setMode] = useState<'players' | 'creators'>('players');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('wrAll');
  const [creatorSort, setCreatorSort] = useState('maps');
  const [limit, setLimit] = useState(100);

  const [players, setPlayers] = useState<GlobalPlayerStat[]>([]);
  const [meta, setMeta] = useState({ tracks: 20, maps: 0, totalPlayers: 0, filteredTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [creators, setCreators] = useState<CreatorStat[]>([]);
  const [creatorMeta, setCreatorMeta] = useState({ totalCreators: 0, filteredTotal: 0 });
  const [creatorLoading, setCreatorLoading] = useState(false);
  const [creatorError, setCreatorError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'players') return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          q: query,
          sort,
          limit: String(limit),
          ...(refreshSignal > 0 ? { refresh: '1' } : {}),
        });
        const json = await fetchBallestJson<{
          players?: GlobalPlayerStat[];
          tracks?: number;
          maps?: number;
          totalPlayers?: number;
          filteredTotal?: number;
        }>(`/api/players?${params.toString()}`);
        if (active) {
          setPlayers(json.players || []);
          setMeta({
            tracks: json.tracks || 20,
            maps: json.maps || 0,
            totalPlayers: json.totalPlayers || 0,
            filteredTotal: json.filteredTotal || 0,
          });
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load players');
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [mode, query, sort, limit, refreshSignal]);

  useEffect(() => {
    if (mode !== 'creators') return;
    let active = true;
    const timer = setTimeout(async () => {
      setCreatorLoading(true);
      setCreatorError(null);
      try {
        const params = new URLSearchParams({
          q: query,
          sort: creatorSort,
          limit: String(limit),
          ...(refreshSignal > 0 ? { refresh: '1' } : {}),
        });
        const json = await fetchBallestJson<{
          creators?: CreatorStat[];
          totalCreators?: number;
          filteredTotal?: number;
        }>(`/api/creators?${params.toString()}`);
        if (active) {
          setCreators(json.creators || []);
          setCreatorMeta({
            totalCreators: json.totalCreators || 0,
            filteredTotal: json.filteredTotal || 0,
          });
        }
      } catch (err) {
        if (active) {
          setCreatorError(err instanceof Error ? err.message : 'Failed to load map makers');
        }
      } finally {
        if (active) setCreatorLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [mode, query, creatorSort, limit, refreshSignal]);

  const getPrimaryStat = (p: GlobalPlayerStat): { label: string; value: string } => {
    switch (sort) {
      case 'wrCircuit':
        return { label: 'Circuit WRs', value: p.wrCircuit.toLocaleString() };
      case 'wrWorkshop':
        return { label: 'Workshop WRs', value: p.wrWorkshop.toLocaleString() };
      case 'podiumAll':
        return { label: 'Podiums', value: p.podiumAll.toLocaleString() };
      case 'top5All':
        return { label: 'Top 5s', value: p.top5All.toLocaleString() };
      case 'mapsFinished':
        return { label: 'Finished', value: p.mapsFinished.toLocaleString() };
      case 'wrAll':
      default:
        return { label: 'All WRs', value: p.wrAll.toLocaleString() };
    }
  };

  const getCreatorPrimaryStat = (c: CreatorStat): { label: string; value: string } => {
    switch (creatorSort) {
      case 'plays':
        return { label: 'Plays', value: c.totalPlays.toLocaleString() };
      case 'runs':
        return { label: 'Runs', value: c.totalRuns.toLocaleString() };
      case 'newest':
        return { label: 'Maps', value: c.mapsCount.toLocaleString() };
      case 'maps':
      default:
        return { label: 'Maps', value: c.mapsCount.toLocaleString() };
    }
  };

  const selfPlayerIndex =
    highlightSteamId && mode === 'players'
      ? players.findIndex((p) => p.steamId === highlightSteamId)
      : -1;
  const selfPlayer = selfPlayerIndex >= 0 ? players[selfPlayerIndex] : null;

  const selfCreatorIndex =
    highlightSteamId && mode === 'creators'
      ? creators.findIndex((c) => c.steamId === highlightSteamId)
      : -1;
  const selfCreator = selfCreatorIndex >= 0 ? creators[selfCreatorIndex] : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">
            {mode === 'players' ? 'Global Player Rankings' : 'Workshop Map Makers'}
          </h1>
          <p className="text-sm text-slate-400 mt-1 font-mono tabular-nums">
            {mode === 'players' ? (
              <>
                {meta.totalPlayers.toLocaleString()} players across {meta.tracks} Circuit tracks &amp;{' '}
                {meta.maps.toLocaleString()} Workshop maps
              </>
            ) : (
              <>
                {creatorMeta.totalCreators.toLocaleString()} creators ranked by published Workshop maps &amp; activity
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          {onOpenCompare && mode === 'players' && (
            <button
              type="button"
              onClick={() => onOpenCompare()}
              className="h-10 sm:h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-medium whitespace-nowrap transition-colors shrink-0"
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Head-to-Head</span>
            </button>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(100);
              }}
              placeholder={
                mode === 'players' ? 'Search player or Steam ID...' : 'Search creator or top map...'
              }
              className="h-10 sm:h-9 pl-8 pr-8 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 w-full"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setLimit(100);
                }}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mode Switcher + Sort Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg self-start">
          <button
            type="button"
            onClick={() => {
              setMode('players');
              setLimit(100);
            }}
            className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'players'
                ? 'bg-slate-800 text-amber-300 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Players</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('creators');
              setLimit(100);
            }}
            className={`min-h-[36px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'creators'
                ? 'bg-slate-800 text-amber-300 font-semibold'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>Map Makers</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
          {(mode === 'players' ? SORT_TABS : CREATOR_SORT_TABS).map((tab) => {
            const active = mode === 'players' ? sort === tab.id : creatorSort === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (mode === 'players') setSort(tab.id);
                  else setCreatorSort(tab.id);
                  setLimit(100);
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
      </div>

      {mode === 'players' && rivals.length > 0 && (
        <section className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Pin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Pinned Rivals ({rivals.length})</span>
            </div>
            <span className="text-[11px] text-slate-500">Quick shortcuts saved on this device</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {rivals.map((r) => (
              <div
                key={r.steamId}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0E1420] px-2.5 py-2 min-w-0"
              >
                <button
                  type="button"
                  onClick={() => onSelectPlayer(r.steamId)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left hover:text-amber-300 transition-colors"
                >
                  <MarbleAvatar steamId={r.steamId} persona={r.persona} avatar={r.avatar} size={24} />
                  <span className="text-xs font-medium text-slate-100 truncate">{r.persona}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {onOpenCompare && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCompare(
                          highlightSteamId && highlightSteamId !== r.steamId ? highlightSteamId : r.steamId,
                          highlightSteamId && highlightSteamId !== r.steamId ? r.steamId : null,
                        )
                      }
                      aria-label={`Compare with ${r.persona}`}
                      title={`Compare with ${r.persona}`}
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

      {mode === 'players' ? (
        <>
          {selfPlayer && (
            <div className="px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-200">
                Where you stand:{' '}
                <strong className="font-mono tabular-nums text-amber-300">
                  #{selfPlayerIndex + 1}
                </strong>{' '}
                ({selfPlayer.persona})
              </span>
              <span className="font-mono tabular-nums text-amber-300 font-semibold">
                {getPrimaryStat(selfPlayer).value} {getPrimaryStat(selfPlayer).label}
              </span>
            </div>
          )}

          {error ? (
            <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
              {error}
            </div>
          ) : loading && players.length === 0 ? (
            <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
          ) : players.length === 0 ? (
            <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-10 text-center space-y-3">
              <p className="text-sm text-slate-400">No players match &ldquo;{query}&rdquo;.</p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700"
              >
                Clear Search
              </button>
            </div>
          ) : (
            <>
              <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
                {/* Mobile Stacked Player Cards */}
                <div className="md:hidden divide-y divide-slate-800/60">
                  {players.map((p, idx) => {
                    const primary = getPrimaryStat(p);
                    const isSelf = !!highlightSteamId && p.steamId === highlightSteamId;
                    const rankColor =
                      idx === 0
                        ? 'text-amber-400 font-bold'
                        : idx === 1
                          ? 'text-slate-200 font-semibold'
                          : idx === 2
                            ? 'text-orange-400 font-semibold'
                            : 'text-slate-500';
                    return (
                      <button
                        key={`m-${p.steamId}`}
                        type="button"
                        onClick={() => onSelectPlayer(p.steamId)}
                        className={`w-full p-3.5 text-left hover:bg-slate-800/40 active:bg-slate-800/60 transition-colors space-y-2.5 ${
                          isSelf
                            ? 'bg-amber-500/10 ring-1 ring-inset ring-amber-500/35'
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
                            <MarbleAvatar steamId={p.steamId} persona={p.persona} size={28} />
                            <span className={`font-medium text-sm truncate ${isSelf ? 'text-amber-200' : 'text-slate-100'}`}>
                              {p.persona}
                            </span>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-sm font-bold text-amber-400">{primary.value}</div>
                            <div className="text-[10px] text-slate-500">{primary.label}</div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pl-10 text-xs font-mono tabular-nums text-slate-400">
                          <div>
                            <span className="text-slate-500">T5/WS </span>
                            <span className="text-slate-200">
                              {p.top5All.toLocaleString()}/{p.wrWorkshop.toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Pod/Circ </span>
                            <span className="text-slate-200">
                              {p.podiumAll.toLocaleString()}/{p.wrCircuit}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500">Maps </span>
                            <span className="text-slate-200">{p.mapsFinished.toLocaleString()}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Desktop Full Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                        <th className="py-2.5 pl-4 pr-3 text-right w-14 font-medium">Rank</th>
                        <th className="py-2.5 px-3 text-left font-medium">Player</th>
                        {(
                          [
                            { id: 'wrAll', label: 'All WRs' },
                            { id: 'top5All', label: 'Top 5' },
                            { id: 'wrWorkshop', label: 'Workshop WRs' },
                            { id: 'podiumAll', label: 'Podiums' },
                            { id: 'wrCircuit', label: 'Circuit WRs' },
                            { id: 'mapsFinished', label: 'Maps Finished', last: true },
                          ] as Array<{ id: string; label: string; last?: boolean }>
                        ).map((col) => {
                          const active = sort === col.id;
                          return (
                            <th
                              key={col.id}
                              className={`py-2.5 ${col.last ? 'pl-3 pr-4' : 'px-3'} text-right font-medium`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSort(col.id);
                                  setLimit(100);
                                }}
                                className={`inline-flex items-center justify-end gap-1 transition-colors ${
                                  active ? 'text-amber-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <span>{col.label}</span>
                                {active && <ChevronDown className="w-3 h-3" />}
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {players.map((p, idx) => {
                        const isSelf = !!highlightSteamId && p.steamId === highlightSteamId;
                        const rankColor =
                          idx === 0
                            ? 'text-amber-400 font-bold'
                            : idx === 1
                              ? 'text-slate-200 font-semibold'
                              : idx === 2
                                ? 'text-orange-400 font-semibold'
                                : 'text-slate-500';
                        return (
                          <tr
                            key={p.steamId}
                            className={`hover:bg-slate-800/40 h-10 transition-colors ${
                              isSelf
                                ? 'bg-amber-500/10'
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
                                <MarbleAvatar steamId={p.steamId} persona={p.persona} size={24} />
                                <span className={`font-medium truncate max-w-[220px] ${isSelf ? 'text-amber-200' : 'text-slate-100'}`}>
                                  {p.persona}
                                </span>
                                {isSelf && (
                                  <span className="text-[10px] font-semibold text-amber-400 uppercase tracking-wide">
                                    You
                                  </span>
                                )}
                              </button>
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${sort === 'wrAll' ? 'text-amber-400 font-semibold' : 'text-slate-200'}`}>
                              {p.wrAll.toLocaleString()}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${sort === 'top5All' ? 'text-amber-400 font-semibold' : 'text-slate-400'}`}>
                              {p.top5All.toLocaleString()}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${sort === 'wrWorkshop' ? 'text-amber-400 font-semibold' : 'text-slate-200'}`}>
                              {p.wrWorkshop.toLocaleString()}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${sort === 'podiumAll' ? 'text-amber-400 font-semibold' : 'text-slate-300'}`}>
                              {p.podiumAll.toLocaleString()}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${sort === 'wrCircuit' ? 'text-amber-400 font-semibold' : 'text-slate-200'}`}>
                              {p.wrCircuit}
                            </td>
                            <td className={`py-2 pl-3 pr-4 text-right font-mono tabular-nums ${sort === 'mapsFinished' ? 'text-amber-400 font-semibold' : 'text-slate-300'}`}>
                              {p.mapsFinished.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {players.length < meta.filteredTotal && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setLimit((prev) => prev + 100)}
                    className="min-h-[44px] px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#111827] border border-slate-700 text-slate-200 hover:border-amber-500/70 hover:text-amber-300 transition-colors"
                  >
                    Load More Players ({(meta.filteredTotal - players.length).toLocaleString()} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <>
          {selfCreator && (
            <div className="px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-200">
                Where you stand:{' '}
                <strong className="font-mono tabular-nums text-amber-300">
                  #{selfCreatorIndex + 1}
                </strong>{' '}
                ({selfCreator.persona})
              </span>
              <span className="font-mono tabular-nums text-amber-300 font-semibold">
                {getCreatorPrimaryStat(selfCreator).value} {getCreatorPrimaryStat(selfCreator).label}
              </span>
            </div>
          )}

          {creatorError ? (
            <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
              {creatorError}
            </div>
          ) : creatorLoading && creators.length === 0 ? (
            <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
          ) : creators.length === 0 ? (
            <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-10 text-center space-y-3">
              <p className="text-sm text-slate-400">No map makers match &ldquo;{query}&rdquo;.</p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700"
              >
                Clear Search
              </button>
            </div>
          ) : (
            <>
              <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
                {/* Mobile Stacked Creator Cards */}
                <div className="md:hidden divide-y divide-slate-800/60">
                  {creators.map((c, idx) => {
                    const primary = getCreatorPrimaryStat(c);
                    const isSelf = !!highlightSteamId && c.steamId === highlightSteamId;
                    const rankColor =
                      idx === 0
                        ? 'text-amber-400 font-bold'
                        : idx === 1
                          ? 'text-slate-200 font-semibold'
                          : idx === 2
                            ? 'text-orange-400 font-semibold'
                            : 'text-slate-500';
                    return (
                      <div
                        key={`mc-${c.steamId || c.persona}`}
                        className={`p-3.5 space-y-2.5 ${
                          isSelf
                            ? 'bg-amber-500/10 ring-1 ring-inset ring-amber-500/35'
                            : idx === 0
                              ? 'bg-amber-500/[0.03]'
                              : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => c.steamId && onSelectPlayer(c.steamId)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <span className={`font-mono tabular-nums text-xs w-8 shrink-0 ${rankColor}`}>
                              #{idx + 1}
                            </span>
                            <MarbleAvatar steamId={c.steamId} persona={c.persona} size={28} />
                            <span className={`font-medium text-sm truncate ${isSelf ? 'text-amber-200' : 'text-slate-100'}`}>
                              {c.persona}
                            </span>
                          </button>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-sm font-bold text-amber-400">{primary.value}</div>
                            <div className="text-[10px] text-slate-500">{primary.label}</div>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pl-10 text-xs font-mono tabular-nums text-slate-400">
                          <div>
                            <span className="text-slate-500">Plays </span>
                            <span className="text-slate-200">{c.totalPlays.toLocaleString()}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Runs </span>
                            <span className="text-slate-200">{c.totalRuns.toLocaleString()}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500">Unbeat </span>
                            <span className={c.unbeatenMaps > 0 ? 'text-emerald-400' : 'text-slate-300'}>
                              {c.unbeatenMaps}
                            </span>
                          </div>
                        </div>
                        {c.topMapPfid && onSelectMap && (
                          <button
                            type="button"
                            onClick={() => onSelectMap(c.topMapPfid)}
                            className="ml-10 flex items-center gap-2 text-left text-xs text-slate-400 hover:text-amber-300 transition-colors max-w-[calc(100%-2.5rem)]"
                          >
                            <div className="w-10 h-6 rounded overflow-hidden border border-slate-800 shrink-0">
                              <SafeMapImage src={c.topMapPreview} alt={c.topMapTitle} className="w-full h-full" />
                            </div>
                            <span className="truncate">Top: {c.topMapTitle}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Creators Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                        <th className="py-2.5 pl-4 pr-3 text-right w-14 font-medium">Rank</th>
                        <th className="py-2.5 px-3 text-left font-medium">Creator</th>
                        <th className="py-2.5 px-3 text-left font-medium">Most Played Map</th>
                        {(
                          [
                            { id: 'maps', label: 'Maps' },
                            { id: 'plays', label: 'Total Plays' },
                            { id: 'runs', label: 'Total Runs' },
                          ] as Array<{ id: string; label: string }>
                        ).map((col) => {
                          const active = creatorSort === col.id;
                          return (
                            <th key={col.id} className="py-2.5 px-3 text-right font-medium">
                              <button
                                type="button"
                                onClick={() => {
                                  setCreatorSort(col.id);
                                  setLimit(100);
                                }}
                                className={`inline-flex items-center justify-end gap-1 transition-colors ${
                                  active ? 'text-amber-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <span>{col.label}</span>
                                {active && <ChevronDown className="w-3 h-3" />}
                              </button>
                            </th>
                          );
                        })}
                        <th className="py-2.5 pl-3 pr-4 text-right font-medium">Unbeaten AT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {creators.map((c, idx) => {
                        const isSelf = !!highlightSteamId && c.steamId === highlightSteamId;
                        const rankColor =
                          idx === 0
                            ? 'text-amber-400 font-bold'
                            : idx === 1
                              ? 'text-slate-200 font-semibold'
                              : idx === 2
                                ? 'text-orange-400 font-semibold'
                                : 'text-slate-500';
                        return (
                          <tr
                            key={c.steamId || c.persona}
                            className={`hover:bg-slate-800/40 h-11 transition-colors ${
                              isSelf
                                ? 'bg-amber-500/10'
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
                                onClick={() => c.steamId && onSelectPlayer(c.steamId)}
                                className="flex items-center gap-2.5 text-left hover:text-amber-300 transition-colors"
                              >
                                <MarbleAvatar steamId={c.steamId} persona={c.persona} size={24} />
                                <span className={`font-medium truncate max-w-[180px] ${isSelf ? 'text-amber-200' : 'text-slate-100'}`}>
                                  {c.persona}
                                </span>
                                {isSelf && (
                                  <span className="text-[10px] font-semibold text-amber-400 uppercase tracking-wide">
                                    You
                                  </span>
                                )}
                              </button>
                            </td>
                            <td className="py-2 px-3">
                              {c.topMapPfid && onSelectMap ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectMap(c.topMapPfid)}
                                  className="flex items-center gap-2 text-left text-xs text-slate-300 hover:text-amber-300 transition-colors max-w-[220px]"
                                >
                                  <div className="w-10 h-6 rounded overflow-hidden border border-slate-800 shrink-0">
                                    <SafeMapImage src={c.topMapPreview} alt={c.topMapTitle} className="w-full h-full" />
                                  </div>
                                  <span className="truncate">{c.topMapTitle}</span>
                                </button>
                              ) : (
                                <span className="text-xs text-slate-500 truncate max-w-[200px] block">
                                  {c.topMapTitle || '—'}
                                </span>
                              )}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${creatorSort === 'maps' ? 'text-amber-400 font-semibold' : 'text-slate-200'}`}>
                              {c.mapsCount.toLocaleString()}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${creatorSort === 'plays' ? 'text-amber-400 font-semibold' : 'text-slate-300'}`}>
                              {c.totalPlays.toLocaleString()}
                            </td>
                            <td className={`py-2 px-3 text-right font-mono tabular-nums ${creatorSort === 'runs' ? 'text-amber-400 font-semibold' : 'text-slate-300'}`}>
                              {c.totalRuns.toLocaleString()}
                            </td>
                            <td className={`py-2 pl-3 pr-4 text-right font-mono tabular-nums ${c.unbeatenMaps > 0 ? 'text-emerald-400 font-medium' : 'text-slate-500'}`}>
                              {c.unbeatenMaps.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {creators.length < creatorMeta.filteredTotal && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setLimit((prev) => prev + 100)}
                    className="min-h-[44px] px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#111827] border border-slate-700 text-slate-200 hover:border-amber-500/70 hover:text-amber-300 transition-colors"
                  >
                    Load More Map Makers ({(creatorMeta.filteredTotal - creators.length).toLocaleString()} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
