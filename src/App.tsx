import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Sidebar, type NavSection } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useRivals } from './hooks/useRivals';
import { useSteamAuth } from './hooks/useSteamAuth';
import { fetchBallestJson } from './lib/ballestClient';
import type { OverviewData } from './types/ballest';
import { buildHashUrl, parseHashState, type AppRoute } from './utils/hashRoute';
import { CampaignsView } from './views/CampaignsView';
import { CircuitView } from './views/CircuitView';
import { CompareView } from './views/CompareView';
import { DailyView } from './views/DailyView';
import { MapDetailView } from './views/MapDetailView';
import { MapsView } from './views/MapsView';
import { OverviewView } from './views/OverviewView';
import { PlayerDetailView } from './views/PlayerDetailView';
import { PlayersView } from './views/PlayersView';
import { ProfileView } from './views/ProfileView';
import { StatsView } from './views/StatsView';

export default function App() {
  const initialHashRef = useRef<ReturnType<typeof parseHashState> | null>(null);
  if (initialHashRef.current === null) {
    initialHashRef.current = parseHashState(
      typeof window !== 'undefined' ? window.location.hash : ''
    );
  }
  const initial = initialHashRef.current;

  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [campaignSlug, setCampaignSlug] = useState<string | null>(initial.campaignSlug);
  const [comparePair, setComparePair] = useState<{ a: string | null; b: string | null }>(
    initial.comparePair
  );
  const [circuitBoardId, setCircuitBoardId] = useState<string | null>(initial.circuitBoardId);
  const skipNextHashPushRef = useRef(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [statsInitialScope, setStatsInitialScope] = useState<'community' | 'mine'>('community');

  const {
    user,
    connecting,
    authError,
    clearAuthError,
    signInWithSteam,
    signOut,
    toggleSaveMap,
  } = useSteamAuth();

  const { rivals, isRival, toggleRival, removeRival, maxRivals } = useRivals();

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const loadOverview = useCallback(async (forceRefresh = false) => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const json = await fetchBallestJson<OverviewData>(
        forceRefresh ? '/api/overview?refresh=1' : '/api/overview'
      );
      setOverview(json);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Failed to fetch live overview');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route, campaignSlug]);

  useEffect(() => {
    const nextHash = buildHashUrl({ route, campaignSlug, comparePair, circuitBoardId });
    if (skipNextHashPushRef.current) {
      skipNextHashPushRef.current = false;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
      return;
    }
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, [route, campaignSlug, comparePair, circuitBoardId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashState(window.location.hash);
      skipNextHashPushRef.current = true;
      setRoute(parsed.route);
      setCampaignSlug(parsed.campaignSlug);
      setComparePair(parsed.comparePair);
      setCircuitBoardId(parsed.circuitBoardId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(window.scrollY > 360);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleBackToTop = () => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const handleRefresh = () => {
    setRefreshSignal((prev) => prev + 1);
    loadOverview(true);
  };

  const currentSection: NavSection =
    route.kind === 'section' ? route.section : route.returnTo;

  const handleSelectSection = (section: NavSection) => {
    if (section !== 'campaigns') setCampaignSlug(null);
    if (section === 'stats') setStatsInitialScope('community');
    setRoute({ kind: 'section', section });
  };

  const handleOpenMyStats = () => {
    setStatsInitialScope('mine');
    setRoute({ kind: 'section', section: 'stats' });
  };

  const handleSelectMap = (pfid: string) => {
    setRoute({ kind: 'map', pfid, returnTo: currentSection });
  };

  const handleSelectPlayer = (steamId: string) => {
    setRoute({ kind: 'player', steamId, returnTo: currentSection });
  };

  const handleSelectCampaign = (slug: string | null) => {
    setCampaignSlug(slug);
    setRoute({ kind: 'section', section: 'campaigns' });
  };

  const handleComparePlayers = (playerA?: string | null, playerB?: string | null) => {
    if (playerA !== undefined || playerB !== undefined) {
      setComparePair({
        a: playerA ?? null,
        b: playerB ?? null,
      });
    }
    setRoute({ kind: 'section', section: 'compare' });
  };

  const sectionLabel = (() => {
    if (route.kind === 'map') return `Map #${route.pfid}`;
    if (route.kind === 'player') return `Player ${route.steamId}`;
    switch (route.section) {
      case 'overview':
        return 'Overview';
      case 'maps':
        return 'Workshop Maps';
      case 'circuit':
        return 'Circuit';
      case 'daily':
        return 'Daily Challenge';
      case 'players':
        return 'Players';
      case 'compare':
        return 'Head-to-Head';
      case 'campaigns':
        return campaignSlug ? `Campaigns · ${campaignSlug}` : 'Campaigns';
      case 'stats':
        return 'Player Stats';
      case 'profile':
        return 'Profile';
    }
  })();

  const totals = overview?.totals ?? { tracks: 20, maps: 2706, players: 8544 };

  return (
    <div className="min-h-screen flex bg-[#0B0F17] text-slate-100 overflow-x-clip">
      <Sidebar
        activeSection={currentSection}
        onSelectSection={handleSelectSection}
        totals={totals}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          sectionLabel={sectionLabel}
          onOpenMobileNav={() => setMobileOpen(true)}
          onOpenOverview={() => handleSelectSection('overview')}
          onRefresh={handleRefresh}
          refreshing={overviewLoading}
          onSelectMap={handleSelectMap}
          onSelectPlayer={handleSelectPlayer}
          user={user}
          connecting={connecting}
          onSignInWithSteam={signInWithSteam}
          onOpenProfile={() => handleSelectSection('profile')}
        />

        {authError && !(route.kind === 'section' && route.section === 'profile') && (
          <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div
              role="alert"
              className="px-4 py-2.5 rounded-lg bg-red-950/40 border border-red-900/60 text-xs text-red-200 flex items-center justify-between gap-4"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Dismiss auth error"
                className="text-red-300 hover:text-red-100 p-1.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          {route.kind === 'map' ? (
            <MapDetailView
              pfid={route.pfid}
              refreshSignal={refreshSignal}
              highlightSteamId={user?.steamId ?? null}
              onBack={() => setRoute({ kind: 'section', section: route.returnTo })}
              onSelectPlayer={handleSelectPlayer}
              isSaved={user?.savedMapPfids.includes(route.pfid) ?? false}
              onToggleSave={toggleSaveMap}
            />
          ) : route.kind === 'player' ? (
            <PlayerDetailView
              steamId={route.steamId}
              refreshSignal={refreshSignal}
              selfSteamId={user?.steamId ?? null}
              isRival={isRival(route.steamId)}
              rivalsFull={rivals.length >= maxRivals}
              onToggleRival={toggleRival}
              onBack={() => setRoute({ kind: 'section', section: route.returnTo })}
              onSelectMap={handleSelectMap}
              onSelectPlayer={handleSelectPlayer}
              onSelectCampaign={handleSelectCampaign}
              onCompare={(id) =>
                handleComparePlayers(
                  id,
                  user?.steamId && user.steamId !== id ? user.steamId : null
                )
              }
            />
          ) : route.section === 'overview' ? (
            <OverviewView
              data={overview}
              loading={overviewLoading}
              error={overviewError}
              onNavigate={handleSelectSection}
              onSelectMap={handleSelectMap}
              onSelectPlayer={handleSelectPlayer}
              onSelectCampaign={handleSelectCampaign}
            />
          ) : route.section === 'maps' ? (
            <MapsView
              refreshSignal={refreshSignal}
              selfSteamId={user?.steamId ?? null}
              onSelectMap={handleSelectMap}
              onSelectPlayer={handleSelectPlayer}
            />
          ) : route.section === 'circuit' ? (
            <CircuitView
              refreshSignal={refreshSignal}
              initialBoardId={circuitBoardId}
              highlightSteamId={user?.steamId ?? null}
              onBoardChange={setCircuitBoardId}
              onSelectPlayer={handleSelectPlayer}
            />
          ) : route.section === 'daily' ? (
            <DailyView
              refreshSignal={refreshSignal}
              highlightSteamId={user?.steamId ?? null}
              onSelectMap={handleSelectMap}
              onSelectPlayer={handleSelectPlayer}
            />
          ) : route.section === 'players' ? (
            <PlayersView
              refreshSignal={refreshSignal}
              highlightSteamId={user?.steamId ?? null}
              rivals={rivals}
              onRemoveRival={removeRival}
              onSelectPlayer={handleSelectPlayer}
              onSelectMap={handleSelectMap}
              onOpenCompare={(playerA, playerB) => handleComparePlayers(playerA, playerB)}
            />
          ) : route.section === 'compare' ? (
            <CompareView
              initialPlayerA={comparePair.a}
              initialPlayerB={comparePair.b}
              selfSteamId={user?.steamId ?? null}
              rivals={rivals}
              refreshSignal={refreshSignal}
              onChangePair={(a, b) => setComparePair({ a, b })}
              onSelectPlayer={handleSelectPlayer}
              onSelectMap={handleSelectMap}
            />
          ) : route.section === 'stats' ? (
            <StatsView
              refreshSignal={refreshSignal}
              highlightSteamId={user?.steamId ?? null}
              currentUser={user}
              initialScope={statsInitialScope}
              connecting={connecting}
              onSignInWithSteam={signInWithSteam}
              onSelectPlayer={handleSelectPlayer}
              onSelectMap={handleSelectMap}
              onSelectCircuit={(boardId) => {
                setCircuitBoardId(boardId);
                setRoute({ kind: 'section', section: 'circuit' });
              }}
              onSelectCampaign={handleSelectCampaign}
              onCompare={(id) => handleComparePlayers(id, null)}
              onBrowseMaps={() => handleSelectSection('maps')}
            />
          ) : route.section === 'profile' ? (
            <ProfileView
              user={user}
              connecting={connecting}
              authError={authError}
              refreshSignal={refreshSignal}
              rivals={rivals}
              onRemoveRival={removeRival}
              onSignInWithSteam={signInWithSteam}
              onSignOut={signOut}
              onSelectMap={handleSelectMap}
              onSelectPlayer={handleSelectPlayer}
              onSelectCampaign={handleSelectCampaign}
              onCompare={(id, rivalId) => handleComparePlayers(id, rivalId ?? null)}
              onOpenMyStats={handleOpenMyStats}
              onToggleSaveMap={toggleSaveMap}
            />
          ) : (
            <CampaignsView
              selectedSlug={campaignSlug}
              refreshSignal={refreshSignal}
              highlightSteamId={user?.steamId ?? null}
              onSelectCampaign={handleSelectCampaign}
              onSelectMap={handleSelectMap}
              onSelectPlayer={handleSelectPlayer}
            />
          )}
        </main>

        <footer className="border-t border-slate-800/80 bg-[#0B0F17]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 space-y-2 text-xs text-slate-500">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <p>Disclaimer: This interface was made with AI.</p>
              <p>
                Original site by <span className="text-slate-300 font-medium">Will</span> · Credit to{' '}
                <span className="text-slate-300 font-medium">Bombzaway</span>
              </p>
            </div>
            <div className="pt-2 border-t border-slate-800/60">
              <p>
                Source:{' '}
                <a
                  href="https://steamcommunity.com/app/3339810/workshop/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-400 hover:text-amber-300 transition-colors"
                >
                  Steam (App ID 3339810) ↗
                </a>
              </p>
            </div>
          </div>
        </footer>
      </div>

      <button
        type="button"
        onClick={handleBackToTop}
        aria-label="Back to top"
        aria-hidden={!showBackToTop}
        tabIndex={showBackToTop ? 0 : -1}
        className={`fixed bottom-11 right-4 sm:right-6 z-40 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#111827]/95 backdrop-blur-sm border border-slate-700/80 text-slate-200 hover:text-amber-300 hover:border-amber-500/70 shadow-lg transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
          showBackToTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-3 h-3 text-amber-400" />
        <span>Back to top</span>
      </button>
      <OfflineIndicator />
    </div>
  );
}
