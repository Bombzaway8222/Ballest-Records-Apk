import { useEffect, useRef, useState } from 'react';
import { LogIn, Menu, RefreshCw, Search, X } from 'lucide-react';
import type { SteamAuthUser } from '../hooks/useSteamAuth';
import { fetchBallestJson } from '../lib/ballestClient';
import type { GlobalPlayerStat, WorkshopMapItem } from '../types/ballest';
import { formatTimeScore } from '../utils/format';
import { MarbleAvatar } from './MarbleAvatar';
import { SafeMapImage } from './SafeMapImage';

interface TopBarProps {
  sectionLabel: string;
  onOpenMobileNav: () => void;
  onOpenOverview: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer: (steamId: string) => void;
  user: SteamAuthUser | null;
  connecting: boolean;
  onSignInWithSteam: () => void;
  onOpenProfile: () => void;
}

export function TopBar({
  sectionLabel,
  onOpenMobileNav,
  onOpenOverview,
  onRefresh,
  refreshing,
  onSelectMap,
  onSelectPlayer,
  user,
  connecting,
  onSignInWithSteam,
  onOpenProfile,
}: TopBarProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{
    maps: WorkshopMapItem[];
    players: GlobalPlayerStat[];
  }>({ maps: [], players: [] });
  const containerRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isEditable =
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;
      if (e.key === '/' && !isEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setOpen(false);
        setMobileSearchOpen(false);
        inputRef.current?.blur();
        mobileInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideDesktop = containerRef.current?.contains(target);
      const insideMobile = mobileSearchRef.current?.contains(target);
      if (!insideDesktop && !insideMobile) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (mobileSearchOpen) {
      mobileInputRef.current?.focus();
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults({ maps: [], players: [] });
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await fetchBallestJson<{
          maps?: WorkshopMapItem[];
          players?: GlobalPlayerStat[];
        }>(`/api/search?q=${encodeURIComponent(trimmed)}`);
        setResults({ maps: data.maps || [], players: data.players || [] });
        setOpen(true);
      } catch {
        setResults({ maps: [], players: [] });
      } finally {
        setLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query]);

  const hasResults = results.maps.length > 0 || results.players.length > 0;

  const renderDropdown = () => {
    if (!open || query.trim().length < 2) return null;
    return (
      <div className="mt-2 bg-[#111827] border border-slate-700/80 rounded-lg shadow-xl overflow-hidden z-50 animate-dropdown-in">
        {loading && !hasResults ? (
          <div className="px-4 py-3 text-xs text-slate-400">Searching live index...</div>
        ) : !hasResults ? (
          <div className="px-4 py-3 text-xs text-slate-400">No matching maps or players found.</div>
        ) : (
          <div className="max-h-[min(70vh,34rem)] overflow-y-auto divide-y divide-slate-800/80">
            {results.players.length > 0 && (
              <div className="py-1.5">
                <div className="px-3 py-1 text-[11px] font-medium text-slate-500">Players</div>
                {results.players.map((p) => (
                  <button
                    key={p.steamId}
                    type="button"
                    onClick={() => {
                      onSelectPlayer(p.steamId);
                      setOpen(false);
                      setMobileSearchOpen(false);
                      setQuery('');
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-left hover:bg-slate-800/60 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MarbleAvatar
                        steamId={p.steamId}
                        persona={p.persona}
                        size={24}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">{p.persona}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums truncate">{p.steamId}</div>
                      </div>
                    </div>
                    <div className="text-xs text-amber-400/90 font-mono tabular-nums shrink-0">
                      {p.wrAll} WR
                    </div>
                  </button>
                ))}
              </div>
            )}

            {results.maps.length > 0 && (
              <div className="py-1.5">
                <div className="px-3 py-1 text-[11px] font-medium text-slate-500">Workshop Maps</div>
                {results.maps.map((m) => (
                  <button
                    key={m.pfid}
                    type="button"
                    onClick={() => {
                      onSelectMap(m.pfid);
                      setOpen(false);
                      setMobileSearchOpen(false);
                      setQuery('');
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-left hover:bg-slate-800/60 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-7 rounded overflow-hidden border border-slate-800 shrink-0">
                        <SafeMapImage src={m.preview} alt={m.title} className="w-full h-full" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">{m.title}</div>
                        <div className="text-xs text-slate-500 truncate">
                          by {m.creator} · {m.entryCount.toLocaleString()} runs
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-amber-400 font-mono tabular-nums shrink-0">
                      {m.top3?.[0] ? formatTimeScore(m.top3[0][2]) : '—'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <header className="border-b border-slate-800/80 bg-[#0E1420]/95 backdrop-blur-sm shrink-0 sticky top-0 z-30">
      <div className="h-14 sm:h-16 px-2.5 sm:px-4 lg:px-6 xl:px-8 flex items-center justify-between gap-2 sm:gap-3 lg:gap-5">
        {/* Zone 1: Brand Title matching menu header (never allowed to shrink under search) */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden min-h-[40px] min-w-[36px] -ml-1 flex items-center justify-center text-slate-400 hover:text-slate-100 rounded-md shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={onOpenOverview}
              className="flex items-center gap-1.5 sm:gap-2 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 shrink-0"
            >
              <img
                src="/logo-marble-v2.png"
                alt=""
                aria-hidden="true"
                className="w-5 h-5 rounded-full object-cover shrink-0 lg:hidden"
              />
              <span className="font-display text-[13px] min-[400px]:text-sm sm:text-[15px] font-bold tracking-tight text-slate-100 whitespace-nowrap leading-none">
                Ballest <span className="text-amber-400">Records</span>
              </span>
            </button>
            <span className="text-slate-600 hidden xl:inline" aria-hidden="true">/</span>
            <span className="text-xs font-medium text-slate-300 truncate max-w-[160px] hidden xl:inline">
              {sectionLabel}
            </span>
          </div>
        </div>

        {/* Zone 2: Desktop Global Search Input (min-w-0 prevents pushing over brand) */}
        <div ref={containerRef} className="relative flex-1 min-w-0 max-w-xs lg:max-w-sm xl:max-w-md hidden md:block">
          <div className="relative flex items-center min-w-0">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none shrink-0" />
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
              placeholder="Search players, maps, or IDs..."
              aria-label="Search players or maps"
              className="w-full min-w-0 h-9 pl-9 pr-9 bg-[#111827] border border-slate-800 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 transition-colors"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setOpen(false);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 text-slate-500 hover:text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden lg:inline-flex absolute right-2.5 text-[11px] font-mono text-slate-500 border border-slate-700/80 rounded px-1.5 py-0.5 pointer-events-none">
                /
              </kbd>
            )}
          </div>
          {open && query.trim().length >= 2 && (
            <div className="absolute left-0 right-0">{renderDropdown()}</div>
          )}
        </div>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label={mobileSearchOpen ? 'Close search' : 'Search players or maps'}
            aria-expanded={mobileSearchOpen}
            className="md:hidden min-h-[38px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-800 bg-[#111827] text-slate-300 hover:text-slate-100 hover:border-slate-700 transition-colors shrink-0"
          >
            {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Refresh live data"
            className="min-h-[38px] min-w-[36px] xl:min-w-0 inline-flex items-center justify-center gap-1.5 px-2 xl:px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-[#111827] text-slate-300 hover:text-slate-100 hover:border-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden xl:inline">{refreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="min-h-[38px] inline-flex items-center gap-2 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 bg-[#111827] text-slate-100 hover:border-amber-500/70 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <MarbleAvatar
                steamId={user.steamId}
                persona={user.persona}
                avatar={user.avatar}
                size={20}
              />
              <span className="hidden min-[400px]:inline max-w-[78px] sm:max-w-[110px] truncate">{user.persona}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignInWithSteam}
              disabled={connecting}
              aria-label="Sign in with Steam"
              className="min-h-[38px] min-w-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden min-[400px]:inline xl:hidden">
                {connecting ? '...' : 'Sign In'}
              </span>
              <span className="hidden xl:inline">
                {connecting ? 'Connecting...' : 'Sign In with Steam'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Mobile Search Bar */}
      {mobileSearchOpen && (
        <div ref={mobileSearchRef} className="md:hidden px-3 pb-3 pt-1 border-t border-slate-800/60 bg-[#0E1420] animate-dropdown-in">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none" />
            <input
              ref={mobileInputRef}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (e.target.value.trim().length >= 2) setOpen(true);
              }}
              onFocus={() => {
                if (query.trim().length >= 2) setOpen(true);
              }}
              placeholder="Search players, Workshop maps, or IDs..."
              aria-label="Search players or maps on mobile"
              className="w-full h-11 pl-9 pr-10 bg-[#111827] border border-slate-800 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setOpen(false);
                }}
                aria-label="Clear mobile search"
                className="absolute right-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {renderDropdown()}
        </div>
      )}
    </header>
  );
}
