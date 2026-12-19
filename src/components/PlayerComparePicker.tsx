import { useEffect, useRef, useState } from 'react';
import { Search, User, X } from 'lucide-react';
import { fetchBallestJson } from '../lib/ballestClient';
import type { GlobalPlayerStat, PlayerDetailData } from '../types/ballest';
import { formatPoints } from '../utils/format';
import { MarbleAvatar } from './MarbleAvatar';

interface PlayerComparePickerProps {
  side: 'a' | 'b';
  selectedSteamId: string | null;
  playerData: PlayerDetailData | null;
  loading: boolean;
  error: string | null;
  otherSteamId: string | null;
  selfSteamId?: string | null;
  onSelect: (steamId: string) => void;
  onClear: () => void;
  onOpenPlayer?: (steamId: string) => void;
}

export function PlayerComparePicker({
  side,
  selectedSteamId,
  playerData,
  loading,
  error,
  otherSteamId,
  selfSteamId,
  onSelect,
  onClear,
  onOpenPlayer,
}: PlayerComparePickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GlobalPlayerStat[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isA = side === 'a';
  const accentBorder = isA ? 'border-amber-500/40' : 'border-sky-500/40';
  const accentText = isA ? 'text-amber-400' : 'text-sky-400';
  const accentDot = isA ? 'bg-amber-400' : 'bg-sky-400';
  const accentFocus = isA ? 'focus:border-amber-500/80' : 'focus:border-sky-500/80';
  const slotLabel = isA ? 'Player 1' : 'Player 2';

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const json = await fetchBallestJson<{ players?: GlobalPlayerStat[] }>(
          `/api/players?q=${encodeURIComponent(trimmed)}&sort=wrAll&limit=8`
        );
        if (active) {
          setResults(json.players || []);
          setOpen(true);
        }
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const handlePick = (steamId: string) => {
    onSelect(steamId);
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (/^\d{17}$/.test(trimmed)) {
      handlePick(trimmed);
    } else if (results.length > 0) {
      handlePick(results[0].steamId);
    }
  };

  const showSelfShortcut =
    Boolean(selfSteamId) &&
    selfSteamId !== selectedSteamId &&
    selfSteamId !== otherSteamId;

  if (selectedSteamId) {
    return (
      <div
        className={`relative bg-[#111827] border ${accentBorder} rounded-xl p-4 flex flex-col justify-between gap-3 min-w-0`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <span className={`w-2 h-2 rounded-full ${accentDot}`} aria-hidden="true" />
            <span>{slotLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            {onOpenPlayer && (
              <button
                type="button"
                onClick={() => onOpenPlayer(selectedSteamId)}
                className="text-[11px] font-medium text-slate-400 hover:text-slate-100 transition-colors"
              >
                Profile
              </button>
            )}
            <button
              type="button"
              onClick={onClear}
              aria-label={`Remove ${slotLabel}`}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-red-300 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Change</span>
            </button>
          </div>
        </div>

        {loading && !playerData ? (
          <div className="flex items-center gap-3 animate-pulse py-1">
            <div className="w-11 h-11 rounded-full bg-slate-800 shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-32 bg-slate-800 rounded" />
              <div className="h-3 w-44 bg-slate-800/70 rounded" />
            </div>
          </div>
        ) : error ? (
          <div className="space-y-1.5 py-1">
            <div className="text-sm font-medium text-red-300">Could not load player</div>
            <div className="text-xs text-slate-400 font-mono truncate">{selectedSteamId}</div>
            <div className="text-xs text-red-200/80">{error}</div>
          </div>
        ) : playerData ? (
          <div className="flex items-center gap-3 min-w-0">
            <MarbleAvatar
              steamId={playerData.steamId}
              persona={playerData.persona}
              avatar={playerData.avatar}
              size={44}
            />
            <div className="min-w-0 flex-1">
              <div className={`font-display text-lg font-bold truncate ${accentText}`}>
                {playerData.persona}
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                {playerData.allSeasons
                  ? `#${playerData.allSeasons.rank.toLocaleString()} all seasons · ${formatPoints(playerData.allSeasons.score)} pts`
                  : `Steam ID ${playerData.steamId}`}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative bg-[#111827] border border-dashed border-slate-700/90 rounded-xl p-4 space-y-3 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span className={`w-2 h-2 rounded-full ${accentDot}`} aria-hidden="true" />
          <span>{slotLabel}</span>
        </div>
        {showSelfShortcut && selfSteamId && (
          <button
            type="button"
            onClick={() => handlePick(selfSteamId)}
            className={`inline-flex items-center gap-1 text-[11px] font-medium ${accentText} hover:underline`}
          >
            <User className="w-3 h-3" />
            <span>Use my profile</span>
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length >= 2) setOpen(true);
          }}
          onFocus={() => {
            if (query.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Search player or paste Steam ID..."
          aria-label={`Search ${slotLabel}`}
          className={`w-full h-11 pl-9 pr-9 bg-[#0E1420] border border-slate-800 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none ${accentFocus} transition-colors`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            aria-label={`Clear ${slotLabel} search`}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>

      {open && query.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-[calc(100%-6px)] z-30 bg-[#111827] border border-slate-700/90 rounded-lg shadow-2xl overflow-hidden">
          {searching && results.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-400">Searching players...</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-400 space-y-2">
              <div>No matching players found.</div>
              {/^\d{17}$/.test(query.trim()) && (
                <button
                  type="button"
                  onClick={() => handlePick(query.trim())}
                  className={`text-xs font-semibold ${accentText} hover:underline`}
                >
                  Load Steam ID {query.trim()} directly
                </button>
              )}
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
              {results.map((p) => {
                const isOther = p.steamId === otherSteamId;
                return (
                  <button
                    key={p.steamId}
                    type="button"
                    disabled={isOther}
                    onClick={() => handlePick(p.steamId)}
                    className={`w-full min-h-[46px] px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                      isOther
                        ? 'opacity-45 cursor-not-allowed'
                        : 'hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MarbleAvatar steamId={p.steamId} persona={p.persona} size={26} />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {p.persona}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                          {p.mapsFinished.toLocaleString()} maps · {p.podiumAll.toLocaleString()} pod
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-amber-400/90 shrink-0">
                      {isOther ? 'Selected' : `${p.wrAll} WR`}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
