import type { PlayerCampaignStanding } from '../types/ballest';
import { formatPoints } from '../utils/format';
import { SafeMapImage } from './SafeMapImage';

interface PlayerCampaignsStripProps {
  campaigns: PlayerCampaignStanding[];
  onSelectCampaign: (slug: string) => void;
}

export function PlayerCampaignsStrip({
  campaigns,
  onSelectCampaign,
}: PlayerCampaignsStripProps) {
  if (!campaigns || campaigns.length === 0) return null;

  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300">
          Campaign Standings ({campaigns.length})
        </h2>
        <span className="text-[11px] text-slate-500">Click any campaign to view full board</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {campaigns.map((camp) => {
          const rankColor =
            camp.rank === 1
              ? 'text-amber-400'
              : camp.rank === 2
                ? 'text-slate-200'
                : camp.rank === 3
                  ? 'text-orange-400'
                  : 'text-slate-100';

          return (
            <button
              key={camp.slug}
              type="button"
              onClick={() => onSelectCampaign(camp.slug)}
              className="bg-[#111827] border border-slate-800/80 hover:border-amber-500/50 rounded-lg p-3 flex items-center gap-3 text-left transition-colors min-w-0 group"
            >
              {camp.preview && (
                <div className="w-14 h-11 rounded overflow-hidden border border-slate-800 shrink-0">
                  <SafeMapImage
                    src={camp.preview}
                    alt={camp.title}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-sm font-medium text-slate-100 group-hover:text-amber-300 truncate transition-colors">
                  {camp.title}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center justify-between gap-2">
                  <span>
                    <span className={`font-semibold ${rankColor}`}>
                      #{camp.rank.toLocaleString()}
                    </span>{' '}
                    of {camp.players.toLocaleString()}
                  </span>
                  <span className="text-amber-400/90 shrink-0">
                    {formatPoints(camp.score)} pts
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                  {camp.finished}/{camp.totalMaps} maps completed
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
