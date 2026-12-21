import { useEffect } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  ChevronLeft,
  Compass,
  Flag,
  Layers,
  Map as MapIcon,
  Swords,
  User,
  Users,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type NavSection =
  | 'overview'
  | 'maps'
  | 'circuit'
  | 'daily'
  | 'players'
  | 'compare'
  | 'campaigns'
  | 'stats'
  | 'profile';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  totals: {
    tracks: number;
    maps: number;
    players: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof Compass;
}> = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'maps', label: 'Workshop Maps', icon: MapIcon },
  { id: 'circuit', label: 'Circuit', icon: Flag },
  { id: 'daily', label: 'Daily Challenge', icon: Calendar },
  { id: 'players', label: 'Players', icon: Users },
  { id: 'compare', label: 'Head-to-Head', icon: Swords },
  { id: 'campaigns', label: 'Campaigns', icon: Layers },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: User },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  totals,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [mobileOpen]);

  const navContent = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[#0E1420] border-r border-slate-800/80 w-64 sm:w-60 select-none">
      <div className="h-14 sm:h-16 px-3 sm:px-5 flex items-center gap-1.5 sm:gap-2.5 border-b border-slate-800/80 shrink-0">
        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="min-h-[40px] min-w-[36px] -ml-1 flex items-center justify-center text-slate-400 hover:text-slate-100 hover:-translate-x-0.5 transition-all duration-200 rounded-md shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onSelectSection('overview');
            onCloseMobile();
          }}
          className="group flex items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
        >
          {!isMobileDrawer && (
            <img
              src="/logo-marble-v2.png"
              alt=""
              aria-hidden="true"
              className="w-5 h-5 rounded-full object-cover shrink-0 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110"
            />
          )}
          <span className="font-display text-[15px] font-bold tracking-tight text-slate-100 whitespace-nowrap leading-none">
            Ballest <span className="text-amber-400">Records</span>
          </span>
        </button>
      </div>

      <nav
        className="flex-1 px-3 py-2.5 sm:py-3 space-y-1 overflow-y-auto overscroll-contain flex flex-col justify-start"
        aria-label="Primary navigation"
      >
        {NAV_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              style={isMobileDrawer ? { animationDelay: `${40 + idx * 24}ms` } : undefined}
              className={`group w-full min-h-[38px] sm:min-h-[40px] flex items-center gap-3 px-3.5 py-1.5 sm:py-2 text-sm font-medium rounded-lg transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                isMobileDrawer ? 'animate-nav-item-in' : ''
              } ${
                isActive
                  ? 'bg-amber-500/14 text-amber-300 shadow-[inset_2px_0_0_0_#F59E0B]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/55 hover:translate-x-0.5'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                  isActive ? 'text-amber-400' : 'text-slate-500 group-hover:text-slate-300'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-3 sm:py-3.5 border-t border-slate-800/80 space-y-2 text-xs shrink-0">
        <PWAInstallButton />
        <div className="flex items-center gap-2 text-slate-300 font-medium">
          <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Indexed Coverage</span>
        </div>
        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-slate-400">
          <div>
            <div className="text-slate-100 font-semibold">{totals.tracks}</div>
            <div className="text-[11px] text-slate-500">Tracks</div>
          </div>
          <div>
            <div className="text-slate-100 font-semibold">{totals.maps.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500">Maps</div>
          </div>
          <div>
            <div className="text-slate-100 font-semibold">{(totals.players / 1000).toFixed(1)}k</div>
            <div className="text-[11px] text-slate-500">Players</div>
          </div>
        </div>
        <div className="pt-0.5 space-y-0.5 text-[11px] text-slate-500">
          <p className="truncate">Original site by Will · Bombzaway</p>
          <p className="truncate text-slate-600">Made with AI</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent(false)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex touch-none overscroll-none">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px] animate-backdrop-in touch-none"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl animate-drawer-in touch-auto">
            {navContent(true)}
          </div>
        </div>
      )}
    </>
  );
}
