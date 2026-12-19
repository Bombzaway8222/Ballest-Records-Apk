import { useEffect, useState } from 'react';
import { ArrowLeft, Trophy } from 'lucide-react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { SafeMapImage } from '../components/SafeMapImage';
import type { CampaignDetailData, CampaignSummary } from '../types/ballest';

interface CampaignsViewProps {
  selectedSlug: string | null;
  refreshSignal: number;
  highlightSteamId?: string | null;
  onSelectCampaign: (slug: string | null) => void;
  onSelectMap: (pfid: string) => void;
  onSelectPlayer: (steamId: string) => void;
}

export function CampaignsView({
  selectedSlug,
  refreshSignal,
  highlightSteamId = null,
  onSelectCampaign,
  onSelectMap,
  onSelectPlayer,
}: CampaignsViewProps) {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [detail, setDetail] = useState<CampaignDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    if (!selectedSlug) {
      setDetail(null);
      fetch(`/api/campaigns${qs}`)
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((json: { campaigns: CampaignSummary[] }) => {
          if (active) setCampaigns(json.campaigns || []);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load campaigns');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setDetail(null);
      fetch(`/api/campaign/${encodeURIComponent(selectedSlug)}${qs}`)
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((json: CampaignDetailData) => {
          if (active) setDetail(json);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load campaign');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [selectedSlug, refreshSignal]);

  if (loading && ((!selectedSlug && campaigns.length === 0) || (selectedSlug && !detail))) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-44 rounded-lg bg-[#111827] border border-slate-800/80" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
        {error}
      </div>
    );
  }

  if (selectedSlug && detail) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => onSelectCampaign(null)}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Campaigns</span>
        </button>

        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100">{detail.title}</h1>
          <p className="text-sm text-slate-400 mt-1">
            Created by{' '}
            {detail.creatorId ? (
              <button
                type="button"
                onClick={() => onSelectPlayer(detail.creatorId!)}
                className="text-slate-200 hover:text-amber-300 font-medium"
              >
                {detail.creator}
              </button>
            ) : (
              detail.creator
            )}
            {' · '}
            <span className="font-mono tabular-nums">{detail.maps.length} maps</span>
          </p>
        </div>

        {/* Campaign Map Sequence */}
        {detail.maps.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {detail.maps.map((m) => (
              <button
                key={m.pfid}
                type="button"
                onClick={() => onSelectMap(m.pfid)}
                className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden text-left hover:border-amber-500/70 transition-colors group"
              >
                <div className="h-20 w-full overflow-hidden">
                  <SafeMapImage
                    src={m.pic}
                    alt={m.name || `Map ${m.no}`}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
                <div className="p-2 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-amber-400 font-semibold">Stage {m.no}</span>
                  <span className="text-slate-500 truncate">#{m.pfid.slice(-4)}</span>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <h2 className="font-display text-lg font-bold text-slate-100">Campaign Standings</h2>
          <LeaderboardTable
            rows={detail.rows}
            mode="points"
            showSkin={false}
            highlightSteamId={highlightSteamId}
            onSelectPlayer={onSelectPlayer}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-100">Player Campaigns</h1>
        <p className="text-sm text-slate-400 mt-1">
          Curated Workshop map playlists scored by cumulative points across every stage
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {campaigns.map((camp) => (
          <button
            key={camp.slug}
            type="button"
            onClick={() => onSelectCampaign(camp.slug)}
            className="bg-[#111827] border border-slate-800/80 rounded-lg p-4 text-left hover:border-slate-600 hover:bg-[#131C2E] transition-all flex flex-col justify-between gap-3 min-w-0"
          >
            <div className="space-y-3 min-w-0 w-full">
              <div className="grid grid-cols-3 gap-1.5 h-24 rounded-md overflow-hidden bg-slate-900">
                {[0, 1, 2].map((idx) => (
                  <SafeMapImage
                    key={idx}
                    src={camp.previews[idx] || camp.previews[0]}
                    alt={camp.title}
                    className="w-full h-full"
                  />
                ))}
              </div>
              <div className="min-w-0">
                <div className="font-display text-base font-bold text-slate-100 truncate">
                  {camp.title}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 truncate">
                  by {camp.creator} · {camp.mapCountText} · {camp.playerCountText}
                </div>
              </div>
            </div>

            {camp.leaderName && (
              <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs w-full">
                <span className="text-slate-300 flex items-center gap-1.5 min-w-0">
                  <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate font-medium">{camp.leaderName}</span>
                </span>
                <span className="font-mono tabular-nums text-amber-400 shrink-0">
                  {camp.leaderPointsText} pts
                </span>
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
