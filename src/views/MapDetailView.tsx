import { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, ExternalLink } from 'lucide-react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { SafeMapImage } from '../components/SafeMapImage';
import type { MapDetail } from '../types/ballest';
import { formatSeconds, formatTimeScore } from '../utils/format';

interface MapDetailViewProps {
  pfid: string;
  refreshSignal: number;
  highlightSteamId?: string | null;
  onBack: () => void;
  onSelectPlayer: (steamId: string) => void;
  isSaved?: boolean;
  onToggleSave?: (pfid: string) => void;
}

export function MapDetailView({
  pfid,
  refreshSignal,
  highlightSteamId = null,
  onBack,
  onSelectPlayer,
  isSaved = false,
  onToggleSave,
}: MapDetailViewProps) {
  const [data, setData] = useState<MapDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);

    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetch(`/api/map/${encodeURIComponent(pfid)}${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: MapDetail) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load map');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [pfid, refreshSignal]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-44 rounded-lg bg-[#111827] border border-slate-800/80" />
        <div className="h-96 rounded-lg bg-[#111827] border border-slate-800/80" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>
        <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
          {error}
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors self-start py-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 text-xs">
          {onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(data.pfid)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border transition-colors ${
                isSaved
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span>{isSaved ? 'Saved' : 'Save Map'}</span>
            </button>
          )}
          <a
            href={`https://ballestrecords.com/map/${data.pfid}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 py-1.5"
          >
            <span>ballestrecords.com</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={data.steamWorkshopUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1 py-1.5"
          >
            <span>Steam Workshop</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Map Header Card */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-5 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="h-48 lg:h-auto rounded-md overflow-hidden border border-slate-800">
          <SafeMapImage src={data.preview} alt={data.title} className="w-full h-full" />
        </div>

        <div className="lg:col-span-2 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400 font-mono tabular-nums">
              Workshop Map #{data.pfid}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100 mt-1">
              {data.title}
            </h1>
            <div className="text-sm text-slate-400 mt-1">
              Created by{' '}
              {data.creatorId ? (
                <button
                  type="button"
                  onClick={() => onSelectPlayer(data.creatorId!)}
                  className="text-slate-200 hover:text-amber-300 font-medium"
                >
                  {data.creator}
                </button>
              ) : (
                <span className="text-slate-200 font-medium">{data.creator}</span>
              )}
              {data.published && <> · Published {data.published}</>}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-800/80 font-mono tabular-nums">
            <div>
              <div className="text-xs text-slate-500">World Record</div>
              <div className="text-lg font-bold text-amber-400 mt-0.5">
                {formatTimeScore(data.record)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Runs</div>
              <div className="text-lg font-semibold text-slate-100 mt-0.5">
                {data.runs || data.rows.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Plays</div>
              <div className="text-lg font-semibold text-slate-100 mt-0.5">
                {data.plays || '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Author Medal</div>
              <div className="text-lg font-semibold text-emerald-400 mt-0.5">
                {data.medals && data.medals.length >= 4 ? formatSeconds(data.medals[3]) : '—'}
              </div>
            </div>
          </div>

          {data.medals && data.medals.length >= 3 && (
            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400 font-mono tabular-nums">
              <span className="text-amber-400">Gold: {formatSeconds(data.medals[2])}</span>
              <span className="text-slate-200">Silver: {formatSeconds(data.medals[1])}</span>
              <span className="text-orange-400">Bronze: {formatSeconds(data.medals[0])}</span>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-bold text-slate-100">
          Top {data.rows.length} Recorded Times
        </h2>
        <LeaderboardTable
          rows={data.rows}
          mode="time"
          highlightSteamId={highlightSteamId}
          onSelectPlayer={onSelectPlayer}
        />
      </div>
    </div>
  );
}
