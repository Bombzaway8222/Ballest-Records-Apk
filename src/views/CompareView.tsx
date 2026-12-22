import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Pin, Search, Swords, X } from 'lucide-react';
import { MarbleAvatar } from '../components/MarbleAvatar';
import { PlayerComparePicker } from '../components/PlayerComparePicker';
import { SafeMapImage } from '../components/SafeMapImage';
import { fetchBallestJson } from '../lib/ballestClient';
import type { GlobalPlayerStat, PinnedRival, PlayerDetailData } from '../types/ballest';
import {
  buildCircuitMatchup,
  buildDailyMatchup,
  buildWorkshopMatchup,
  countCircuitTrackMedals,
  formatDurationGap,
  formatSignedTimeDiff,
  type WorkshopMapMatchup,
} from '../utils/compareStats';
import { formatPoints, formatTimeScore } from '../utils/format';

interface CompareViewProps {
  initialPlayerA: string | null;
  initialPlayerB: string | null;
  selfSteamId?: string | null;
  rivals?: PinnedRival[];
  refreshSignal: number;
  onChangePair: (a: string | null, b: string | null) => void;
  onSelectPlayer: (steamId: string) => void;
  onSelectMap: (pfid: string) => void;
}

type CompareTab = 'overview' | 'circuit' | 'workshop' | 'daily';
type CircuitFilter = 'all' | 'shared' | 'a' | 'b' | 'single';
type WorkshopFilter = 'all' | 'a' | 'b' | 'tie';
type WorkshopSort = 'closest' | 'biggest' | 'aLead' | 'bLead' | 'newest' | 'az';

const MEDAL_BADGE_MAP: Record<string, { label: string; className: string }> = {
  author: { label: 'AT', className: 'text-emerald-400' },
  gold: { label: 'G', className: 'text-amber-400' },
  silver: { label: 'S', className: 'text-slate-200' },
  bronze: { label: 'B', className: 'text-orange-400' },
};

function EarnedBadge({ earned }: { earned: string | null | undefined }) {
  if (!earned) return null;
  const info = MEDAL_BADGE_MAP[earned];
  if (!info) return null;
  return <span className={`font-semibold ${info.className}`}>{info.label}</span>;
}

interface StatRowSpec {
  label: string;
  aVal: number | null;
  bVal: number | null;
  aDisplay?: string;
  bDisplay?: string;
  lowerIsBetter?: boolean;
  suffix?: string;
}

function StatComparisonRow({ row }: { row: StatRowSpec }) {
  const { label, aVal, bVal, aDisplay, bDisplay, lowerIsBetter = false, suffix = '' } = row;
  const hasA = aVal !== null && Number.isFinite(aVal);
  const hasB = bVal !== null && Number.isFinite(bVal);

  let winner: 'a' | 'b' | 'tie' | 'none' = 'none';
  if (hasA && hasB) {
    if (aVal === bVal) winner = 'tie';
    else if (lowerIsBetter) winner = aVal < bVal ? 'a' : 'b';
    else winner = aVal > bVal ? 'a' : 'b';
  } else if (hasA) {
    winner = 'a';
  } else if (hasB) {
    winner = 'b';
  }

  let aPct = 50;
  let bPct = 50;
  if (hasA && hasB) {
    if (lowerIsBetter) {
      if (aVal === bVal) {
        aPct = 50;
        bPct = 50;
      } else if (aVal > 0 && bVal > 0) {
        const invA = 1 / aVal;
        const invB = 1 / bVal;
        const sum = invA + invB;
        aPct = (invA / sum) * 100;
        bPct = (invB / sum) * 100;
      } else {
        aPct = winner === 'a' ? 75 : 25;
        bPct = 100 - aPct;
      }
    } else {
      const safeA = Math.max(0, aVal);
      const safeB = Math.max(0, bVal);
      const sum = safeA + safeB;
      if (sum > 0) {
        aPct = (safeA / sum) * 100;
        bPct = (safeB / sum) * 100;
      }
    }
  } else if (hasA) {
    aPct = 100;
    bPct = 0;
  } else if (hasB) {
    aPct = 0;
    bPct = 100;
  }

  const aText = aDisplay ?? (hasA ? `${aVal.toLocaleString()}${suffix}` : '—');
  const bText = bDisplay ?? (hasB ? `${bVal.toLocaleString()}${suffix}` : '—');

  return (
    <div className="px-4 py-3 space-y-1.5">
      <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-3 text-xs sm:text-sm font-mono tabular-nums">
        <div
          className={`text-left truncate ${
            winner === 'a'
              ? 'text-amber-400 font-bold'
              : winner === 'tie'
                ? 'text-slate-200 font-medium'
                : 'text-slate-400'
          }`}
        >
          {aText}
        </div>
        <div className="text-[11px] font-sans font-medium text-slate-400 text-center whitespace-nowrap">
          {label}
        </div>
        <div
          className={`text-right truncate ${
            winner === 'b'
              ? 'text-sky-400 font-bold'
              : winner === 'tie'
                ? 'text-slate-200 font-medium'
                : 'text-slate-400'
          }`}
        >
          {bText}
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden flex gap-0.5">
        <div
          className={`h-full transition-all duration-300 ${
            winner === 'a'
              ? 'bg-amber-400'
              : winner === 'tie'
                ? 'bg-amber-400/50'
                : 'bg-amber-500/25'
          }`}
          style={{ width: `${aPct}%` }}
        />
        <div
          className={`h-full transition-all duration-300 ${
            winner === 'b'
              ? 'bg-sky-400'
              : winner === 'tie'
                ? 'bg-sky-400/50'
                : 'bg-sky-500/25'
          }`}
          style={{ width: `${bPct}%` }}
        />
      </div>
    </div>
  );
}

export function CompareView({
  initialPlayerA,
  initialPlayerB,
  selfSteamId,
  rivals = [],
  refreshSignal,
  onChangePair,
  onSelectPlayer,
  onSelectMap,
}: CompareViewProps) {
  const [playerAId, setPlayerAId] = useState<string | null>(initialPlayerA);
  const [playerBId, setPlayerBId] = useState<string | null>(initialPlayerB);

  const [dataA, setDataA] = useState<PlayerDetailData | null>(null);
  const [dataB, setDataB] = useState<PlayerDetailData | null>(null);
  const [loadingA, setLoadingA] = useState(false);
  const [loadingB, setLoadingB] = useState(false);
  const [errorA, setErrorA] = useState<string | null>(null);
  const [errorB, setErrorB] = useState<string | null>(null);

  const [topPlayers, setTopPlayers] = useState<GlobalPlayerStat[]>([]);
  const [activeTab, setActiveTab] = useState<CompareTab>('overview');

  // Circuit tab state
  const [circuitFilter, setCircuitFilter] = useState<CircuitFilter>('all');

  // Workshop tab state
  const [wsQuery, setWsQuery] = useState('');
  const [wsFilter, setWsFilter] = useState<WorkshopFilter>('all');
  const [wsSort, setWsSort] = useState<WorkshopSort>('closest');
  const [wsLimit, setWsLimit] = useState(50);

  // Sync incoming route pair changes
  useEffect(() => {
    setPlayerAId(initialPlayerA);
    setPlayerBId(initialPlayerB);
  }, [initialPlayerA, initialPlayerB]);

  // Fetch suggested top players for quick matchups
  useEffect(() => {
    let active = true;
    fetchBallestJson<{ players?: GlobalPlayerStat[] }>('/api/players?sort=wrAll&limit=6')
      .then((json) => {
        if (active && json?.players) {
          setTopPlayers(json.players);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Load Player A
  useEffect(() => {
    if (!playerAId) {
      setDataA(null);
      setErrorA(null);
      setLoadingA(false);
      return;
    }
    let active = true;
    setLoadingA(true);
    setErrorA(null);
    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetchBallestJson<PlayerDetailData>(`/api/player/${encodeURIComponent(playerAId)}${qs}`)
      .then((json) => {
        if (active) setDataA(json);
      })
      .catch((err) => {
        if (active) {
          setDataA(null);
          setErrorA(err instanceof Error ? err.message : 'Failed to load player');
        }
      })
      .finally(() => {
        if (active) setLoadingA(false);
      });
    return () => {
      active = false;
    };
  }, [playerAId, refreshSignal]);

  // Load Player B
  useEffect(() => {
    if (!playerBId) {
      setDataB(null);
      setErrorB(null);
      setLoadingB(false);
      return;
    }
    let active = true;
    setLoadingB(true);
    setErrorB(null);
    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetchBallestJson<PlayerDetailData>(`/api/player/${encodeURIComponent(playerBId)}${qs}`)
      .then((json) => {
        if (active) setDataB(json);
      })
      .catch((err) => {
        if (active) {
          setDataB(null);
          setErrorB(err instanceof Error ? err.message : 'Failed to load player');
        }
      })
      .finally(() => {
        if (active) setLoadingB(false);
      });
    return () => {
      active = false;
    };
  }, [playerBId, refreshSignal]);

  const setPair = (a: string | null, b: string | null) => {
    setPlayerAId(a);
    setPlayerBId(b);
    onChangePair(a, b);
    setWsLimit(50);
  };

  const handleSwap = () => {
    setPair(playerBId, playerAId);
  };

  const samePlayer = Boolean(playerAId && playerBId && playerAId === playerBId);
  const ready = Boolean(dataA && dataB && !samePlayer);

  const circuitMatchup = useMemo(
    () => (ready && dataA && dataB ? buildCircuitMatchup(dataA, dataB) : null),
    [ready, dataA, dataB]
  );

  const workshopMatchup = useMemo(
    () => (ready && dataA && dataB ? buildWorkshopMatchup(dataA, dataB) : null),
    [ready, dataA, dataB]
  );

  const dailyMatchup = useMemo(
    () => (ready && dataA && dataB ? buildDailyMatchup(dataA, dataB) : null),
    [ready, dataA, dataB]
  );

  const medalsA = useMemo(() => (dataA ? countCircuitTrackMedals(dataA) : null), [dataA]);
  const medalsB = useMemo(() => (dataB ? countCircuitTrackMedals(dataB) : null), [dataB]);

  const filteredWorkshop = useMemo<WorkshopMapMatchup[]>(() => {
    if (!workshopMatchup) return [];
    const q = wsQuery.trim().toLowerCase();
    const list = workshopMatchup.shared.filter((m) => {
      if (wsFilter === 'a' && m.winner !== 'a') return false;
      if (wsFilter === 'b' && m.winner !== 'b') return false;
      if (wsFilter === 'tie' && m.winner !== 'tie') return false;
      if (q) {
        const matchesTitle = m.title.toLowerCase().includes(q);
        const matchesCreator = m.creator.toLowerCase().includes(q);
        if (!matchesTitle && !matchesCreator) return false;
      }
      return true;
    });

    list.sort((x, y) => {
      switch (wsSort) {
        case 'biggest':
          return y.absDiff - x.absDiff;
        case 'aLead':
          // Most negative diff (A fastest by largest margin) first
          return x.diff - y.diff;
        case 'bLead':
          // Most positive diff (B fastest by largest margin) first
          return y.diff - x.diff;
        case 'newest':
          return (y.created || 0) - (x.created || 0);
        case 'az':
          return x.title.localeCompare(y.title);
        case 'closest':
        default:
          return x.absDiff - y.absDiff;
      }
    });

    return list;
  }, [workshopMatchup, wsQuery, wsFilter, wsSort]);

  const filteredCircuitTracks = useMemo(() => {
    if (!circuitMatchup) return [];
    return circuitMatchup.tracks.filter((t) => {
      if (circuitFilter === 'shared') return Boolean(t.a && t.b);
      if (circuitFilter === 'a') return t.winner === 'a';
      if (circuitFilter === 'b') return t.winner === 'b';
      if (circuitFilter === 'single') return (t.a && !t.b) || (!t.a && t.b);
      return true;
    });
  }, [circuitMatchup, circuitFilter]);

  const quickMatchups = useMemo(() => {
    const pairs: Array<{ label: string; a: GlobalPlayerStat; b: GlobalPlayerStat }> = [];
    if (topPlayers.length >= 2) {
      pairs.push({ label: '#1 vs #2', a: topPlayers[0], b: topPlayers[1] });
    }
    if (topPlayers.length >= 3) {
      pairs.push({ label: '#1 vs #3', a: topPlayers[0], b: topPlayers[2] });
      pairs.push({ label: '#2 vs #3', a: topPlayers[1], b: topPlayers[2] });
    }
    if (topPlayers.length >= 5) {
      pairs.push({ label: '#1 vs #5', a: topPlayers[0], b: topPlayers[4] });
    }
    return pairs;
  }, [topPlayers]);

  const totalSharedWinsA =
    (circuitMatchup?.aWins ?? 0) + (workshopMatchup?.aWins ?? 0) + (dailyMatchup?.aWins ?? 0);
  const totalSharedWinsB =
    (circuitMatchup?.bWins ?? 0) + (workshopMatchup?.bWins ?? 0) + (dailyMatchup?.bWins ?? 0);
  const totalSharedTies =
    (circuitMatchup?.ties ?? 0) + (workshopMatchup?.ties ?? 0) + (dailyMatchup?.ties ?? 0);
  const totalSharedAll = totalSharedWinsA + totalSharedWinsB + totalSharedTies;
  const heroPctA =
    totalSharedAll > 0 ? Math.round((totalSharedWinsA / totalSharedAll) * 100) : 50;
  const heroPctB =
    totalSharedAll > 0 ? Math.round((totalSharedWinsB / totalSharedAll) * 100) : 50;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Swords className="w-5 h-5 text-amber-400 shrink-0" />
            <span>Head-to-Head</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Compare any two players side-by-side across overall stats, Circuit tracks, Workshop maps, and Daily challenges.
          </p>
        </div>
      </div>

      {/* Picker Slots */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-3">
        <PlayerComparePicker
          side="a"
          selectedSteamId={playerAId}
          playerData={dataA}
          loading={loadingA}
          error={errorA}
          otherSteamId={playerBId}
          selfSteamId={selfSteamId}
          onSelect={(id) => setPair(id, playerBId)}
          onClear={() => setPair(null, playerBId)}
          onOpenPlayer={onSelectPlayer}
        />

        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={handleSwap}
            disabled={!playerAId && !playerBId}
            aria-label="Swap players"
            title="Swap Player 1 and Player 2"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#111827] text-slate-400 hover:text-amber-300 hover:border-amber-500/60 disabled:opacity-40 transition-colors"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>

        <PlayerComparePicker
          side="b"
          selectedSteamId={playerBId}
          playerData={dataB}
          loading={loadingB}
          error={errorB}
          otherSteamId={playerAId}
          selfSteamId={selfSteamId}
          onSelect={(id) => setPair(playerAId, id)}
          onClear={() => setPair(playerAId, null)}
          onOpenPlayer={onSelectPlayer}
        />
      </div>

      {samePlayer && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200"
        >
          Pick two different players to compare head-to-head stats.
        </div>
      )}

      {rivals.length > 0 && (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg px-3.5 py-3 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Pin className="w-3 h-3 text-amber-400" />
            <span>Pinned Rivals</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {rivals.map((r) => {
              const selected = r.steamId === playerAId || r.steamId === playerBId;
              return (
                <button
                  key={r.steamId}
                  type="button"
                  onClick={() => {
                    if (selected) return;
                    if (playerAId && !playerBId) {
                      setPair(playerAId, r.steamId);
                    } else if (!playerAId && playerBId) {
                      setPair(r.steamId, playerBId);
                    } else if (playerAId && playerBId) {
                      setPair(playerAId, r.steamId);
                    } else {
                      setPair(
                        selfSteamId && selfSteamId !== r.steamId ? selfSteamId : r.steamId,
                        selfSteamId && selfSteamId !== r.steamId ? r.steamId : null,
                      );
                    }
                  }}
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs transition-colors max-w-full ${
                    selected
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                      : 'border-slate-800 bg-[#0E1420] text-slate-200 hover:border-amber-500/60 hover:text-amber-300'
                  }`}
                >
                  <MarbleAvatar steamId={r.steamId} persona={r.persona} avatar={r.avatar} size={18} />
                  <span className="truncate max-w-[140px]">{r.persona}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Matchups (shown when incomplete) */}
      {(!playerAId || !playerBId) && (
        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-slate-100">
              {playerAId || playerBId ? 'Pick an opponent to compare' : 'Quick Matchups'}
            </h2>
            <p className="text-xs text-slate-400">
              {playerAId || playerBId
                ? 'Search for a rival above or jump straight into one of these top players.'
                : 'Jump into a popular live rivalry from the global rankings.'}
            </p>
          </div>

          {playerAId || playerBId ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {topPlayers
                .filter((p) => p.steamId !== playerAId && p.steamId !== playerBId)
                .slice(0, 6)
                .map((p) => (
                  <button
                    key={p.steamId}
                    type="button"
                    onClick={() =>
                      playerAId ? setPair(playerAId, p.steamId) : setPair(p.steamId, playerBId)
                    }
                    className="p-3 rounded-lg border border-slate-800 bg-[#0E1420] hover:border-amber-500/60 hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MarbleAvatar steamId={p.steamId} persona={p.persona} size={28} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {p.persona}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {p.mapsFinished.toLocaleString()} maps · {p.podiumAll.toLocaleString()} pod
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-amber-400 shrink-0">
                      {p.wrAll} WR
                    </span>
                  </button>
                ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {quickMatchups.map((m) => (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => setPair(m.a.steamId, m.b.steamId)}
                  className="p-3.5 rounded-lg border border-slate-800 bg-[#0E1420] hover:border-amber-500/60 hover:bg-slate-800/40 transition-colors flex items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <MarbleAvatar steamId={m.a.steamId} persona={m.a.persona} size={26} />
                    <span className="text-sm font-medium text-amber-300 truncate">{m.a.persona}</span>
                  </div>
                  <span className="text-[11px] font-mono uppercase text-slate-500 shrink-0 px-1.5">
                    vs
                  </span>
                  <div className="flex items-center justify-end gap-2 min-w-0 flex-1">
                    <span className="text-sm font-medium text-sky-300 truncate">{m.b.persona}</span>
                    <MarbleAvatar steamId={m.b.steamId} persona={m.b.persona} size={26} />
                  </div>
                </button>
              ))}
              {selfSteamId && topPlayers[0] && selfSteamId !== topPlayers[0].steamId && (
                <button
                  type="button"
                  onClick={() => setPair(selfSteamId, topPlayers[0].steamId)}
                  className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/5 hover:border-amber-500/70 transition-colors sm:col-span-2 flex items-center justify-center gap-2 text-xs font-semibold text-amber-300"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>Compare your profile vs {topPlayers[0].persona}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Loading skeleton when both IDs set but still fetching */}
      {!samePlayer && playerAId && playerBId && !ready && (loadingA || loadingB) && (
        <div className="space-y-4 animate-pulse">
          <div className="h-36 rounded-xl bg-[#111827] border border-slate-800/80" />
          <div className="h-80 rounded-xl bg-[#111827] border border-slate-800/80" />
        </div>
      )}

      {/* Full Head-to-Head Comparison */}
      {ready && dataA && dataB && circuitMatchup && workshopMatchup && dailyMatchup && medalsA && medalsB && (
        <>
          {/* Hero Scoreboard */}
          <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
              <div className="min-w-0 space-y-1">
                <button
                  type="button"
                  onClick={() => onSelectPlayer(dataA.steamId)}
                  className="font-display text-lg sm:text-2xl font-bold text-amber-400 hover:underline truncate block max-w-full text-left"
                >
                  {dataA.persona}
                </button>
                <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-100">
                  {totalSharedWinsA.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400">
                  shared wins ({totalSharedAll > 0 ? `${heroPctA}%` : '—'})
                </div>
              </div>

              <div className="text-center px-2 space-y-1 shrink-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Shared H2H
                </div>
                <div className="text-sm sm:text-base font-mono tabular-nums font-bold text-slate-200">
                  {totalSharedAll.toLocaleString()}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {totalSharedTies} {totalSharedTies === 1 ? 'tie' : 'ties'}
                </div>
              </div>

              <div className="min-w-0 text-right space-y-1">
                <button
                  type="button"
                  onClick={() => onSelectPlayer(dataB.steamId)}
                  className="font-display text-lg sm:text-2xl font-bold text-sky-400 hover:underline truncate block max-w-full ml-auto text-right"
                >
                  {dataB.persona}
                </button>
                <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-100">
                  {totalSharedWinsB.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400">
                  shared wins ({totalSharedAll > 0 ? `${heroPctB}%` : '—'})
                </div>
              </div>
            </div>

            {totalSharedAll > 0 && (
              <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden flex gap-0.5">
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${(totalSharedWinsA / totalSharedAll) * 100}%` }}
                />
                {totalSharedTies > 0 && (
                  <div
                    className="h-full bg-slate-500 transition-all duration-300"
                    style={{ width: `${(totalSharedTies / totalSharedAll) * 100}%` }}
                  />
                )}
                <div
                  className="h-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${(totalSharedWinsB / totalSharedAll) * 100}%` }}
                />
              </div>
            )}
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg w-full sm:w-auto">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'circuit', label: `Circuit (${circuitMatchup.sharedCount})` },
                { id: 'workshop', label: `Workshop (${workshopMatchup.sharedCount})` },
                { id: 'daily', label: `Daily (${dailyMatchup.sharedCount})` },
              ] as Array<{ id: CompareTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  activeTab === t.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Quick-jump Shared Battles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('circuit')}
                  className="bg-[#111827] border border-slate-800/80 hover:border-amber-500/50 rounded-lg p-4 text-left transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">Circuit H2H</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {circuitMatchup.sharedCount} shared
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-lg font-bold text-amber-400">{circuitMatchup.aWins}</span>
                    <span className="text-xs text-slate-500">{circuitMatchup.ties} ties</span>
                    <span className="text-lg font-bold text-sky-400">{circuitMatchup.bWins}</span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                    {circuitMatchup.sharedCount === 0
                      ? 'No shared Circuit tracks'
                      : circuitMatchup.netGapForA === 0
                        ? 'Dead even on total time'
                        : `${circuitMatchup.netGapForA > 0 ? dataA.persona : dataB.persona} ${formatDurationGap(circuitMatchup.netGapForA)} faster overall`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('workshop')}
                  className="bg-[#111827] border border-slate-800/80 hover:border-amber-500/50 rounded-lg p-4 text-left transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">Workshop H2H</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {workshopMatchup.sharedCount} shared
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-lg font-bold text-amber-400">{workshopMatchup.aWins}</span>
                    <span className="text-xs text-slate-500">{workshopMatchup.ties} ties</span>
                    <span className="text-lg font-bold text-sky-400">{workshopMatchup.bWins}</span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                    {workshopMatchup.sharedCount === 0
                      ? 'No shared Workshop maps'
                      : workshopMatchup.avgGapForA === 0
                        ? 'Even average time'
                        : `Avg ${formatDurationGap(workshopMatchup.avgGapForA)} faster: ${workshopMatchup.avgGapForA > 0 ? dataA.persona : dataB.persona}`}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('daily')}
                  className="bg-[#111827] border border-slate-800/80 hover:border-amber-500/50 rounded-lg p-4 text-left transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">Daily H2H</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {dailyMatchup.sharedCount} shared
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-lg font-bold text-amber-400">{dailyMatchup.aWins}</span>
                    <span className="text-xs text-slate-500">{dailyMatchup.ties} ties</span>
                    <span className="text-lg font-bold text-sky-400">{dailyMatchup.bWins}</span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                    {dailyMatchup.sharedCount === 0
                      ? 'No shared Daily challenges'
                      : `${dailyMatchup.onlyA} only ${dataA.persona} · ${dailyMatchup.onlyB} only ${dataB.persona}`}
                  </div>
                </button>
              </div>

              {/* Overall Stat Bars */}
              <section className="bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0F1623] flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Overall Standings
                  </span>
                  <div className="flex items-center gap-3 text-[11px] font-medium truncate">
                    <span className="text-amber-400 truncate max-w-[110px]">{dataA.persona}</span>
                    <span className="text-slate-600">vs</span>
                    <span className="text-sky-400 truncate max-w-[110px]">{dataB.persona}</span>
                  </div>
                </div>
                <div className="divide-y divide-slate-800/50">
                  {[
                    {
                      label: 'All-Seasons Rank',
                      aVal: dataA.allSeasons?.rank ?? null,
                      bVal: dataB.allSeasons?.rank ?? null,
                      aDisplay: dataA.allSeasons ? `#${dataA.allSeasons.rank.toLocaleString()}` : '—',
                      bDisplay: dataB.allSeasons ? `#${dataB.allSeasons.rank.toLocaleString()}` : '—',
                      lowerIsBetter: true,
                    },
                    {
                      label: 'All-Seasons Points',
                      aVal: dataA.allSeasons?.score ?? 0,
                      bVal: dataB.allSeasons?.score ?? 0,
                      aDisplay: dataA.allSeasons ? formatPoints(dataA.allSeasons.score) : '0',
                      bDisplay: dataB.allSeasons ? formatPoints(dataB.allSeasons.score) : '0',
                    },
                    {
                      label: 'World Records',
                      aVal: dataA.globalStats?.wrAll ?? dataA.workshopStats.medals.wr + dataA.medals.gold,
                      bVal: dataB.globalStats?.wrAll ?? dataB.workshopStats.medals.wr + dataB.medals.gold,
                    },
                    {
                      label: 'Author Medals',
                      aVal: dataA.workshopStats.medals.author + medalsA.author,
                      bVal: dataB.workshopStats.medals.author + medalsB.author,
                    },
                    {
                      label: 'Total Podiums',
                      aVal:
                        dataA.globalStats?.podiumAll ??
                        dataA.workshopStats.podiums + dataA.medals.gold + dataA.medals.silver + dataA.medals.bronze,
                      bVal:
                        dataB.globalStats?.podiumAll ??
                        dataB.workshopStats.podiums + dataB.medals.gold + dataB.medals.silver + dataB.medals.bronze,
                    },
                    {
                      label: 'Top 5 Finishes',
                      aVal: dataA.globalStats?.top5All ?? dataA.workshop.filter((w) => w.rank <= 5).length,
                      bVal: dataB.globalStats?.top5All ?? dataB.workshop.filter((w) => w.rank <= 5).length,
                    },
                  ].map((row) => (
                    <StatComparisonRow key={row.label} row={row} />
                  ))}
                </div>
              </section>

              {/* Circuit Stat Bars */}
              <section className="bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0F1623]">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Circuit Breakdown
                  </span>
                </div>
                <div className="divide-y divide-slate-800/50">
                  {[
                    {
                      label: 'Tracks Finished',
                      aVal: dataA.runCount,
                      bVal: dataB.runCount,
                      aDisplay: `${dataA.runCount}/${dataA.totalTracks}`,
                      bDisplay: `${dataB.runCount}/${dataB.totalTracks}`,
                    },
                    {
                      label: 'Author Medals',
                      aVal: medalsA.author,
                      bVal: medalsB.author,
                    },
                    {
                      label: 'Gold Medals',
                      aVal: medalsA.gold,
                      bVal: medalsB.gold,
                    },
                    {
                      label: 'Silver Medals',
                      aVal: medalsA.silver,
                      bVal: medalsB.silver,
                    },
                    {
                      label: 'Bronze Medals',
                      aVal: medalsA.bronze,
                      bVal: medalsB.bronze,
                    },
                    {
                      label: 'Circuit 1st (Podium)',
                      aVal: dataA.medals.gold,
                      bVal: dataB.medals.gold,
                    },
                    {
                      label: 'Circuit 2nd (Podium)',
                      aVal: dataA.medals.silver,
                      bVal: dataB.medals.silver,
                    },
                    {
                      label: 'Circuit 3rd (Podium)',
                      aVal: dataA.medals.bronze,
                      bVal: dataB.medals.bronze,
                    },
                    {
                      label: 'Total Podiums',
                      aVal: dataA.medals.gold + dataA.medals.silver + dataA.medals.bronze,
                      bVal: dataB.medals.gold + dataB.medals.silver + dataB.medals.bronze,
                    },
                    {
                      label: 'Holds',
                      aVal: dataA.holds,
                      bVal: dataB.holds,
                    },
                  ].map((row) => (
                    <StatComparisonRow key={row.label} row={row} />
                  ))}
                </div>
              </section>

              {/* Workshop Stat Bars */}
              <section className="bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0F1623]">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Workshop Breakdown
                  </span>
                </div>
                <div className="divide-y divide-slate-800/50">
                  {[
                    {
                      label: 'Maps Finished',
                      aVal: dataA.workshopStats.mapsFinished,
                      bVal: dataB.workshopStats.mapsFinished,
                    },
                    {
                      label: 'World Records',
                      aVal: dataA.workshopStats.medals.wr,
                      bVal: dataB.workshopStats.medals.wr,
                    },
                    {
                      label: 'Author Medals',
                      aVal: dataA.workshopStats.medals.author,
                      bVal: dataB.workshopStats.medals.author,
                    },
                    {
                      label: 'Gold Medals',
                      aVal: dataA.workshopStats.medals.gold,
                      bVal: dataB.workshopStats.medals.gold,
                    },
                    {
                      label: 'Silver Medals',
                      aVal: dataA.workshopStats.medals.silver,
                      bVal: dataB.workshopStats.medals.silver,
                    },
                    {
                      label: 'Bronze Medals',
                      aVal: dataA.workshopStats.medals.bronze,
                      bVal: dataB.workshopStats.medals.bronze,
                    },
                    {
                      label: 'Podiums',
                      aVal: dataA.workshopStats.podiums,
                      bVal: dataB.workshopStats.podiums,
                    },
                    {
                      label: 'Within 1s of WR',
                      aVal: dataA.workshopStats.near,
                      bVal: dataB.workshopStats.near,
                    },
                    {
                      label: 'Maps Made',
                      aVal: dataA.made.length,
                      bVal: dataB.made.length,
                    },
                  ].map((row) => (
                    <StatComparisonRow key={row.label} row={row} />
                  ))}
                </div>
              </section>

              {/* Daily Stat Bars */}
              <section className="bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0F1623]">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Daily Challenge
                  </span>
                </div>
                <div className="divide-y divide-slate-800/50">
                  {[
                    {
                      label: 'Dailies Played',
                      aVal: dataA.dailySummary?.played ?? dataA.daily.length,
                      bVal: dataB.dailySummary?.played ?? dataB.daily.length,
                    },
                    {
                      label: 'Daily Podiums',
                      aVal: dataA.dailySummary?.podiums ?? dataA.daily.filter((d) => d.rank <= 3).length,
                      bVal: dataB.dailySummary?.podiums ?? dataB.daily.filter((d) => d.rank <= 3).length,
                    },
                    {
                      label: 'Daily 1st Place',
                      aVal: dataA.dailySummary?.gold ?? dataA.daily.filter((d) => d.rank === 1).length,
                      bVal: dataB.dailySummary?.gold ?? dataB.daily.filter((d) => d.rank === 1).length,
                    },
                    {
                      label: 'Daily Top 10s',
                      aVal: dataA.dailySummary?.top10 ?? dataA.daily.filter((d) => d.rank <= 10).length,
                      bVal: dataB.dailySummary?.top10 ?? dataB.daily.filter((d) => d.rank <= 10).length,
                    },
                    {
                      label: 'Play Streak',
                      aVal: dataA.dailySummary?.playedRun ?? 0,
                      bVal: dataB.dailySummary?.playedRun ?? 0,
                      suffix: 'd',
                    },
                    {
                      label: 'Win Streak',
                      aVal: dataA.dailySummary?.winRun ?? 0,
                      bVal: dataB.dailySummary?.winRun ?? 0,
                    },
                  ].map((row) => (
                    <StatComparisonRow key={row.label} row={row} />
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* CIRCUIT TAB */}
          {activeTab === 'circuit' && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                  <div className="text-[11px] font-sans text-slate-400">Shared Tracks</div>
                  <div className="text-lg font-bold text-slate-100 mt-0.5">
                    {circuitMatchup.sharedCount}
                  </div>
                </div>
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                  <div className="text-[11px] font-sans text-slate-400 truncate">
                    {dataA.persona} Wins
                  </div>
                  <div className="text-lg font-bold text-amber-400 mt-0.5">
                    {circuitMatchup.aWins}
                  </div>
                </div>
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                  <div className="text-[11px] font-sans text-slate-400">Ties</div>
                  <div className="text-lg font-bold text-slate-200 mt-0.5">
                    {circuitMatchup.ties}
                  </div>
                </div>
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                  <div className="text-[11px] font-sans text-slate-400 truncate">
                    {dataB.persona} Wins
                  </div>
                  <div className="text-lg font-bold text-sky-400 mt-0.5">
                    {circuitMatchup.bWins}
                  </div>
                </div>
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3 col-span-2 sm:col-span-1">
                  <div className="text-[11px] font-sans text-slate-400">Net Time Gap</div>
                  <div
                    className={`text-base font-bold mt-0.5 truncate ${
                      circuitMatchup.netGapForA > 0
                        ? 'text-amber-400'
                        : circuitMatchup.netGapForA < 0
                          ? 'text-sky-400'
                          : 'text-slate-300'
                    }`}
                  >
                    {circuitMatchup.sharedCount === 0
                      ? '—'
                      : circuitMatchup.netGapForA === 0
                        ? '0.000s'
                        : formatDurationGap(circuitMatchup.netGapForA)}
                  </div>
                  {circuitMatchup.sharedCount > 0 && circuitMatchup.netGapForA !== 0 && (
                    <div className="text-[10px] font-sans text-slate-500 truncate">
                      {circuitMatchup.netGapForA > 0 ? dataA.persona : dataB.persona} faster
                    </div>
                  )}
                </div>
              </div>

              {/* Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${circuitMatchup.totalTracks})` },
                    { id: 'shared', label: `Shared (${circuitMatchup.sharedCount})` },
                    { id: 'a', label: `${dataA.persona} leads (${circuitMatchup.aWins})` },
                    { id: 'b', label: `${dataB.persona} leads (${circuitMatchup.bWins})` },
                    {
                      id: 'single',
                      label: `One finished (${circuitMatchup.onlyA + circuitMatchup.onlyB})`,
                    },
                  ] as Array<{ id: CircuitFilter; label: string }>
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCircuitFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      circuitFilter === chip.id
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                        : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {filteredCircuitTracks.length === 0 ? (
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center text-sm text-slate-400">
                  No Circuit tracks match this filter.
                </div>
              ) : (
                <div className="space-y-5">
                  {circuitMatchup.seasons.map((seasonName) => {
                    const rows = filteredCircuitTracks.filter((t) => t.season === seasonName);
                    if (rows.length === 0) return null;
                    return (
                      <section key={seasonName} className="space-y-2.5">
                        <h3 className="font-display text-base font-bold text-slate-100">
                          {seasonName}
                        </h3>

                        <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
                          {/* Mobile Cards */}
                          <div className="md:hidden divide-y divide-slate-800/60">
                            {rows.map((t) => (
                              <div key={`cm-${t.name}`} className="p-3.5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-sm font-medium text-slate-100 truncate">
                                      {t.display}
                                    </div>
                                    <div className="text-[11px] text-slate-500">{t.tier}</div>
                                  </div>
                                  {t.diff !== null && (
                                    <span
                                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                                        t.winner === 'a'
                                          ? 'text-amber-400'
                                          : t.winner === 'b'
                                            ? 'text-sky-400'
                                            : 'text-slate-400'
                                      }`}
                                    >
                                      {t.winner === 'tie'
                                        ? 'Tie'
                                        : `${t.winner === 'a' ? dataA.persona : dataB.persona} -${formatDurationGap(t.absDiff)}`}
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                                  <div
                                    className={`p-2 rounded-md border ${
                                      t.winner === 'a'
                                        ? 'bg-amber-500/[0.06] border-amber-500/30'
                                        : 'bg-[#0E1420] border-slate-800/80'
                                    }`}
                                  >
                                    <div className="text-[10px] font-sans text-amber-400/90 truncate">
                                      {dataA.persona}
                                    </div>
                                    <div className="text-sm font-semibold text-slate-100 mt-0.5">
                                      {t.a ? formatTimeScore(t.a.score) : '—'}
                                    </div>
                                    {t.a && (
                                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                                        <span>#{t.a.rank.toLocaleString()}</span>
                                        <EarnedBadge earned={t.a.earned} />
                                      </div>
                                    )}
                                  </div>

                                  <div
                                    className={`p-2 rounded-md border text-right ${
                                      t.winner === 'b'
                                        ? 'bg-sky-500/[0.06] border-sky-500/30'
                                        : 'bg-[#0E1420] border-slate-800/80'
                                    }`}
                                  >
                                    <div className="text-[10px] font-sans text-sky-400/90 truncate">
                                      {dataB.persona}
                                    </div>
                                    <div className="text-sm font-semibold text-slate-100 mt-0.5">
                                      {t.b ? formatTimeScore(t.b.score) : '—'}
                                    </div>
                                    {t.b && (
                                      <div className="text-[11px] text-slate-400 flex items-center justify-end gap-1.5">
                                        <EarnedBadge earned={t.b.earned} />
                                        <span>#{t.b.rank.toLocaleString()}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Desktop Table */}
                          <div className="hidden md:block overflow-x-auto">
                            <table className="w-full border-collapse text-sm">
                              <thead>
                                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                                  <th className="py-2.5 pl-4 pr-3 text-left font-medium">Track</th>
                                  <th className="py-2.5 px-3 text-left font-medium">Tier</th>
                                  <th className="py-2.5 px-3 text-right font-medium text-amber-400">
                                    {dataA.persona}
                                  </th>
                                  <th className="py-2.5 px-3 text-center font-medium">Delta</th>
                                  <th className="py-2.5 pl-3 pr-4 text-right font-medium text-sky-400">
                                    {dataB.persona}
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/60">
                                {rows.map((t) => (
                                  <tr key={t.name} className="hover:bg-slate-800/40 h-11">
                                    <td className="py-2 pl-4 pr-3 font-medium text-slate-100">
                                      {t.display}
                                    </td>
                                    <td className="py-2 px-3 text-xs text-slate-400">{t.tier}</td>
                                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                                      {t.a ? (
                                        <div className="inline-flex items-baseline gap-2">
                                          <span className="text-[11px] text-slate-500">
                                            #{t.a.rank.toLocaleString()}
                                          </span>
                                          <span className="text-[11px]">
                                            <EarnedBadge earned={t.a.earned} />
                                          </span>
                                          <span
                                            className={
                                              t.winner === 'a'
                                                ? 'text-amber-400 font-semibold'
                                                : 'text-slate-200'
                                            }
                                          >
                                            {formatTimeScore(t.a.score)}
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-slate-600">—</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3 text-center font-mono tabular-nums text-xs">
                                      {t.diff === null ? (
                                        <span className="text-slate-600">—</span>
                                      ) : t.winner === 'tie' ? (
                                        <span className="text-slate-400">0.000s</span>
                                      ) : (
                                        <span
                                          className={
                                            t.winner === 'a'
                                              ? 'text-amber-400 font-semibold'
                                              : 'text-sky-400 font-semibold'
                                          }
                                        >
                                          {formatSignedTimeDiff(t.diff)}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums">
                                      {t.b ? (
                                        <div className="inline-flex items-baseline gap-2">
                                          <span
                                            className={
                                              t.winner === 'b'
                                                ? 'text-sky-400 font-semibold'
                                                : 'text-slate-200'
                                            }
                                          >
                                            {formatTimeScore(t.b.score)}
                                          </span>
                                          <span className="text-[11px]">
                                            <EarnedBadge earned={t.b.earned} />
                                          </span>
                                          <span className="text-[11px] text-slate-500">
                                            #{t.b.rank.toLocaleString()}
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-slate-600">—</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* WORKSHOP TAB */}
          {activeTab === 'workshop' && (
            <div className="space-y-4">
              {workshopMatchup.sharedCount === 0 ? (
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center space-y-1.5">
                  <p className="text-sm text-slate-300">No shared Workshop maps finished yet.</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {dataA.persona}: {dataA.workshop.length.toLocaleString()} maps ·{' '}
                    {dataB.persona}: {dataB.workshop.length.toLocaleString()} maps
                  </p>
                </div>
              ) : (
                <>
                  {/* Summary Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400">Shared Maps</div>
                      <div className="text-lg font-bold text-slate-100 mt-0.5">
                        {workshopMatchup.sharedCount.toLocaleString()}
                      </div>
                      <div className="text-[10px] font-sans text-slate-500 truncate">
                        {workshopMatchup.onlyA} only {dataA.persona} · {workshopMatchup.onlyB} only {dataB.persona}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400 truncate">
                        {dataA.persona} Faster
                      </div>
                      <div className="text-lg font-bold text-amber-400 mt-0.5">
                        {workshopMatchup.aWins.toLocaleString()}
                      </div>
                      <div className="text-[10px] font-sans text-slate-500">
                        {workshopMatchup.ties} ties
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400 truncate">
                        {dataB.persona} Faster
                      </div>
                      <div className="text-lg font-bold text-sky-400 mt-0.5">
                        {workshopMatchup.bWins.toLocaleString()}
                      </div>
                      <div className="text-[10px] font-sans text-slate-500">
                        {workshopMatchup.ties} ties
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400">Avg Gap</div>
                      <div
                        className={`text-base font-bold mt-0.5 truncate ${
                          workshopMatchup.avgGapForA > 0
                            ? 'text-amber-400'
                            : workshopMatchup.avgGapForA < 0
                              ? 'text-sky-400'
                              : 'text-slate-300'
                        }`}
                      >
                        {formatDurationGap(workshopMatchup.avgGapForA)}
                      </div>
                      <div className="text-[10px] font-sans text-slate-500 truncate">
                        {workshopMatchup.avgGapForA > 0
                          ? `${dataA.persona} faster`
                          : workshopMatchup.avgGapForA < 0
                            ? `${dataB.persona} faster`
                            : 'Even'}
                      </div>
                    </div>
                  </div>

                  {/* Highlight Cards (Biggest Leads) */}
                  {(workshopMatchup.biggestALead || workshopMatchup.biggestBLead) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {workshopMatchup.biggestALead && (
                        <button
                          type="button"
                          onClick={() => onSelectMap(workshopMatchup.biggestALead!.pfid)}
                          className="bg-[#111827] border border-amber-500/25 hover:border-amber-500/60 rounded-lg p-3 flex items-center justify-between gap-3 text-left transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                              Biggest {dataA.persona} lead
                            </div>
                            <div className="text-sm font-medium text-slate-100 truncate mt-0.5">
                              {workshopMatchup.biggestALead.title}
                            </div>
                          </div>
                          <div className="font-mono tabular-nums text-sm font-bold text-amber-400 shrink-0">
                            -{formatDurationGap(workshopMatchup.biggestALead.absDiff)}
                          </div>
                        </button>
                      )}
                      {workshopMatchup.biggestBLead && (
                        <button
                          type="button"
                          onClick={() => onSelectMap(workshopMatchup.biggestBLead!.pfid)}
                          className="bg-[#111827] border border-sky-500/25 hover:border-sky-500/60 rounded-lg p-3 flex items-center justify-between gap-3 text-left transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                              Biggest {dataB.persona} lead
                            </div>
                            <div className="text-sm font-medium text-slate-100 truncate mt-0.5">
                              {workshopMatchup.biggestBLead.title}
                            </div>
                          </div>
                          <div className="font-mono tabular-nums text-sm font-bold text-sky-400 shrink-0">
                            -{formatDurationGap(workshopMatchup.biggestBLead.absDiff)}
                          </div>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Search, Filter, Sort */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: `All (${workshopMatchup.sharedCount})` },
                          { id: 'a', label: `${dataA.persona} (${workshopMatchup.aWins})` },
                          { id: 'b', label: `${dataB.persona} (${workshopMatchup.bWins})` },
                          { id: 'tie', label: `Ties (${workshopMatchup.ties})` },
                        ] as Array<{ id: WorkshopFilter; label: string }>
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => {
                            setWsFilter(chip.id);
                            setWsLimit(50);
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                            wsFilter === chip.id
                              ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                              : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative flex-1 sm:w-52">
                        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={wsQuery}
                          onChange={(e) => {
                            setWsQuery(e.target.value);
                            setWsLimit(50);
                          }}
                          placeholder="Filter shared maps..."
                          className="w-full h-9 pl-8 pr-7 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
                        />
                        {wsQuery && (
                          <button
                            type="button"
                            onClick={() => setWsQuery('')}
                            aria-label="Clear shared map search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <select
                        value={wsSort}
                        onChange={(e) => setWsSort(e.target.value as WorkshopSort)}
                        aria-label="Sort shared Workshop maps"
                        className="h-9 px-3 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
                      >
                        <option value="closest">Closest battle</option>
                        <option value="biggest">Biggest gap</option>
                        <option value="aLead">{dataA.persona} biggest leads</option>
                        <option value="bLead">{dataB.persona} biggest leads</option>
                        <option value="newest">Newest maps</option>
                        <option value="az">A to Z</option>
                      </select>
                    </div>
                  </div>

                  {/* Table / Mobile Cards */}
                  <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
                    {filteredWorkshop.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-400">
                        No shared Workshop maps match your filters.
                      </div>
                    ) : (
                      <>
                        {/* Mobile Cards */}
                        <div className="md:hidden divide-y divide-slate-800/60">
                          {filteredWorkshop.slice(0, wsLimit).map((m) => (
                            <div key={`wm-${m.pfid}`} className="p-3.5 space-y-2">
                              <button
                                type="button"
                                onClick={() => onSelectMap(m.pfid)}
                                className="w-full flex items-center gap-2.5 text-left"
                              >
                                <div className="w-11 h-7 rounded overflow-hidden border border-slate-800 shrink-0">
                                  <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-medium text-slate-100 truncate">
                                    {m.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    by {m.creator}
                                  </div>
                                </div>
                                <span
                                  className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                                    m.winner === 'a'
                                      ? 'text-amber-400'
                                      : m.winner === 'b'
                                        ? 'text-sky-400'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {m.winner === 'tie' ? 'Tie' : formatSignedTimeDiff(m.diff)}
                                </span>
                              </button>

                              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                                <div
                                  className={`px-2.5 py-1.5 rounded border ${
                                    m.winner === 'a'
                                      ? 'bg-amber-500/[0.06] border-amber-500/30'
                                      : 'bg-[#0E1420] border-slate-800/70'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-100 font-semibold">
                                      {formatTimeScore(m.a.score)}
                                    </span>
                                    <span className="text-[11px] text-slate-400">
                                      #{m.a.rank.toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                                <div
                                  className={`px-2.5 py-1.5 rounded border ${
                                    m.winner === 'b'
                                      ? 'bg-sky-500/[0.06] border-sky-500/30'
                                      : 'bg-[#0E1420] border-slate-800/70'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] text-slate-400">
                                      #{m.b.rank.toLocaleString()}
                                    </span>
                                    <span className="text-slate-100 font-semibold">
                                      {formatTimeScore(m.b.score)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full border-collapse text-sm">
                            <thead>
                              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                                <th className="py-2.5 pl-4 pr-3 text-left font-medium">Map</th>
                                <th className="py-2.5 px-3 text-right font-medium text-amber-400">
                                  {dataA.persona}
                                </th>
                                <th className="py-2.5 px-3 text-center font-medium">Delta</th>
                                <th className="py-2.5 pl-3 pr-4 text-right font-medium text-sky-400">
                                  {dataB.persona}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60">
                              {filteredWorkshop.slice(0, wsLimit).map((m) => (
                                <tr key={m.pfid} className="hover:bg-slate-800/40 h-11">
                                  <td className="py-2 pl-4 pr-3">
                                    <button
                                      type="button"
                                      onClick={() => onSelectMap(m.pfid)}
                                      className="flex items-center gap-2.5 text-left group"
                                    >
                                      <div className="w-10 h-6 rounded overflow-hidden border border-slate-800 shrink-0">
                                        <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full" />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="font-medium text-slate-100 group-hover:text-amber-300 truncate max-w-[260px]">
                                          {m.title}
                                        </div>
                                        <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                                          by {m.creator}
                                        </div>
                                      </div>
                                    </button>
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                    <span className="text-[11px] text-slate-500 mr-2">
                                      #{m.a.rank.toLocaleString()}
                                    </span>
                                    <span className="text-[11px] mr-2">
                                      <EarnedBadge earned={m.a.earned} />
                                    </span>
                                    <span
                                      className={
                                        m.winner === 'a'
                                          ? 'text-amber-400 font-semibold'
                                          : 'text-slate-200'
                                      }
                                    >
                                      {formatTimeScore(m.a.score)}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono tabular-nums text-xs whitespace-nowrap">
                                    {m.winner === 'tie' ? (
                                      <span className="text-slate-400">0.000s</span>
                                    ) : (
                                      <span
                                        className={
                                          m.winner === 'a'
                                            ? 'text-amber-400 font-semibold'
                                            : 'text-sky-400 font-semibold'
                                        }
                                      >
                                        {formatSignedTimeDiff(m.diff)}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                                    <span
                                      className={
                                        m.winner === 'b'
                                          ? 'text-sky-400 font-semibold'
                                          : 'text-slate-200'
                                      }
                                    >
                                      {formatTimeScore(m.b.score)}
                                    </span>
                                    <span className="text-[11px] ml-2">
                                      <EarnedBadge earned={m.b.earned} />
                                    </span>
                                    <span className="text-[11px] text-slate-500 ml-2">
                                      #{m.b.rank.toLocaleString()}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>

                  {filteredWorkshop.length > wsLimit && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setWsLimit((n) => n + 50)}
                        className="min-h-[40px] px-5 py-2 text-xs font-semibold rounded-lg bg-[#111827] border border-slate-700 text-slate-200 hover:border-amber-500/70 hover:text-amber-300 transition-colors"
                      >
                        Load More ({(filteredWorkshop.length - wsLimit).toLocaleString()} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* DAILY TAB */}
          {activeTab === 'daily' && (
            <div className="space-y-4">
              {dailyMatchup.sharedCount === 0 ? (
                <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center space-y-1.5">
                  <p className="text-sm text-slate-300">No shared Daily challenges finished yet.</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {dataA.persona}: {dataA.daily.length} dailies · {dataB.persona}: {dataB.daily.length} dailies
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400">Shared Dailies</div>
                      <div className="text-lg font-bold text-slate-100 mt-0.5">
                        {dailyMatchup.sharedCount}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400 truncate">
                        {dataA.persona} Wins
                      </div>
                      <div className="text-lg font-bold text-amber-400 mt-0.5">
                        {dailyMatchup.aWins}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400">Ties</div>
                      <div className="text-lg font-bold text-slate-200 mt-0.5">
                        {dailyMatchup.ties}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                      <div className="text-[11px] font-sans text-slate-400 truncate">
                        {dataB.persona} Wins
                      </div>
                      <div className="text-lg font-bold text-sky-400 mt-0.5">
                        {dailyMatchup.bWins}
                      </div>
                    </div>
                  </div>

                  <div className="border border-slate-800/80 rounded-lg bg-[#111827] overflow-hidden">
                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-slate-800/60">
                      {dailyMatchup.shared.map((d) => (
                        <div key={`dm-${d.key}`} className="p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => d.pfid && onSelectMap(d.pfid)}
                              className="min-w-0 text-left"
                            >
                              <div className="text-sm font-medium text-slate-100 truncate">
                                {d.title}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                {d.date}
                              </div>
                            </button>
                            <span
                              className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                                d.winner === 'a'
                                  ? 'text-amber-400'
                                  : d.winner === 'b'
                                    ? 'text-sky-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {d.diff !== null
                                ? d.winner === 'tie'
                                  ? 'Tie'
                                  : formatSignedTimeDiff(d.diff)
                                : d.winner === 'tie'
                                  ? 'Tie'
                                  : `${d.winner === 'a' ? dataA.persona : dataB.persona} higher`}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                            <div
                              className={`px-2.5 py-1.5 rounded border ${
                                d.winner === 'a'
                                  ? 'bg-amber-500/[0.06] border-amber-500/30'
                                  : 'bg-[#0E1420] border-slate-800/70'
                              }`}
                            >
                              <div className="text-[10px] font-sans text-amber-400/90 truncate">
                                {dataA.persona}
                              </div>
                              <div className="text-slate-100 font-semibold">
                                #{d.a.rank} / {d.a.field}
                              </div>
                              {d.a.score > 0 && (
                                <div className="text-[11px] text-slate-400">
                                  {formatTimeScore(d.a.score)}
                                </div>
                              )}
                            </div>
                            <div
                              className={`px-2.5 py-1.5 rounded border text-right ${
                                d.winner === 'b'
                                  ? 'bg-sky-500/[0.06] border-sky-500/30'
                                  : 'bg-[#0E1420] border-slate-800/70'
                              }`}
                            >
                              <div className="text-[10px] font-sans text-sky-400/90 truncate">
                                {dataB.persona}
                              </div>
                              <div className="text-slate-100 font-semibold">
                                #{d.b.rank} / {d.b.field}
                              </div>
                              {d.b.score > 0 && (
                                <div className="text-[11px] text-slate-400">
                                  {formatTimeScore(d.b.score)}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-800 text-xs font-medium text-slate-400 bg-[#0F1623]">
                            <th className="py-2.5 pl-4 pr-3 text-left font-medium">Date</th>
                            <th className="py-2.5 px-3 text-left font-medium">Map</th>
                            <th className="py-2.5 px-3 text-right font-medium text-amber-400">
                              {dataA.persona}
                            </th>
                            <th className="py-2.5 px-3 text-center font-medium">Result</th>
                            <th className="py-2.5 pl-3 pr-4 text-right font-medium text-sky-400">
                              {dataB.persona}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {dailyMatchup.shared.map((d) => (
                            <tr key={d.key} className="hover:bg-slate-800/40 h-10">
                              <td className="py-2 pl-4 pr-3 font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                                {d.date}
                              </td>
                              <td className="py-2 px-3">
                                {d.pfid ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectMap(d.pfid)}
                                    className="font-medium text-slate-100 hover:text-amber-300 text-left truncate max-w-[260px] block"
                                  >
                                    {d.title}
                                  </button>
                                ) : (
                                  <span className="font-medium text-slate-100">{d.title}</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    d.winner === 'a'
                                      ? 'text-amber-400 font-semibold'
                                      : 'text-slate-200'
                                  }
                                >
                                  #{d.a.rank} / {d.a.field}
                                </span>
                                {d.a.score > 0 && (
                                  <span className="text-[11px] text-slate-400 ml-2">
                                    {formatTimeScore(d.a.score)}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center font-mono tabular-nums text-xs whitespace-nowrap">
                                {d.winner === 'tie' ? (
                                  <span className="text-slate-400">Tie</span>
                                ) : d.diff !== null ? (
                                  <span
                                    className={
                                      d.winner === 'a'
                                        ? 'text-amber-400 font-semibold'
                                        : 'text-sky-400 font-semibold'
                                    }
                                  >
                                    {formatSignedTimeDiff(d.diff)}
                                  </span>
                                ) : (
                                  <span
                                    className={
                                      d.winner === 'a'
                                        ? 'text-amber-400 font-semibold'
                                        : 'text-sky-400 font-semibold'
                                    }
                                  >
                                    +{Math.abs(d.a.rank - d.b.rank)} rank
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {d.b.score > 0 && (
                                  <span className="text-[11px] text-slate-400 mr-2">
                                    {formatTimeScore(d.b.score)}
                                  </span>
                                )}
                                <span
                                  className={
                                    d.winner === 'b'
                                      ? 'text-sky-400 font-semibold'
                                      : 'text-slate-200'
                                  }
                                >
                                  #{d.b.rank} / {d.b.field}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
