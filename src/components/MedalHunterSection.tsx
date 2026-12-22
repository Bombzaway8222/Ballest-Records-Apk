import { useEffect, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { fetchBallestJson } from '../lib/ballestClient';
import type { MedalHunterItem, PlayerMedalHunterData } from '../types/ballest';
import { formatCompactNumber, formatDelta, formatTimeScore } from '../utils/format';
import { SafeMapImage } from './SafeMapImage';

interface MedalHunterSectionProps {
  steamId: string;
  refreshSignal: number;
  onSelectMap: (pfid: string) => void;
}

type HunterTab = 'closestAuthor' | 'closestWr' | 'unplayedPopular';

const HUNTER_TABS: Array<{ id: HunterTab; label: string; subtitle: string }> = [
  {
    id: 'closestAuthor',
    label: 'Next Author',
    subtitle: 'Played Workshop maps where you are closest to beating the Author medal time',
  },
  {
    id: 'closestWr',
    label: 'Next WR',
    subtitle: 'Workshop maps where you are closest to claiming #1 World Record',
  },
  {
    id: 'unplayedPopular',
    label: 'Unplayed Popular',
    subtitle: 'Most-run Workshop maps where you do not have a recorded time yet',
  },
];

function medalLabel(earned: string | null) {
  if (earned === 'author') return { text: 'Author', cls: 'text-emerald-400 font-semibold' };
  if (earned === 'gold') return { text: 'Gold', cls: 'text-amber-300 font-semibold' };
  if (earned === 'silver') return { text: 'Silver', cls: 'text-slate-200' };
  if (earned === 'bronze') return { text: 'Bronze', cls: 'text-orange-400' };
  return { text: '—', cls: 'text-slate-500' };
}

export function MedalHunterSection({
  steamId,
  refreshSignal,
  onSelectMap,
}: MedalHunterSectionProps) {
  const [data, setData] = useState<PlayerMedalHunterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<HunterTab>('closestAuthor');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetchBallestJson<PlayerMedalHunterData>(
      `/api/player/${encodeURIComponent(steamId)}/hunter${qs}`,
    )
      .then((json) => {
        if (active) {
          setData(json);
          if (
            json.closestAuthor.length === 0 &&
            json.closestWr.length > 0
          ) {
            setTab('closestWr');
          } else if (
            json.closestAuthor.length === 0 &&
            json.closestWr.length === 0 &&
            json.unplayedPopular.length > 0
          ) {
            setTab('unplayedPopular');
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load medal targets.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [steamId, refreshSignal]);

  const activeMeta = HUNTER_TABS.find((t) => t.id === tab)!;
  const rows: MedalHunterItem[] = data ? data[tab] : [];

  const targetColLabel =
    tab === 'closestAuthor' ? 'Author' : tab === 'closestWr' ? 'WR Time' : 'WR Time';

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-amber-400 shrink-0" />
            <span>WR &amp; Medal Hunter</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">{activeMeta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800/80 rounded-lg self-start sm:self-auto">
          {HUNTER_TABS.map((t) => {
            const count = data ? data[t.id].length : 0;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t.label}
                {data && (
                  <span className={`ml-1 font-mono ${active ? 'text-slate-900' : 'text-slate-500'}`}>
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div className="bg-[#111827] border border-red-900/60 rounded-lg p-5 text-xs text-red-200">
          {error}
        </div>
      ) : loading && !data ? (
        <div className="h-52 rounded-lg bg-[#111827] border border-slate-800/80 animate-pulse" />
      ) : rows.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center text-sm text-slate-400">
          {tab === 'closestAuthor'
            ? 'No remaining Workshop maps with a faster Author time to beat.'
            : tab === 'closestWr'
              ? 'No close non-WR Workshop finishes found in the current snapshot.'
              : 'You have a recorded run on every active Workshop map in this snapshot.'}
        </div>
      ) : (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg overflow-hidden">
          {/* Mobile stacked rows — zero horizontal scrolling */}
          <div className="sm:hidden divide-y divide-slate-800/60">
            {rows.map((item) => {
              const medal = medalLabel(item.earned);
              return (
                <button
                  key={`m-${tab}-${item.pfid}`}
                  type="button"
                  onClick={() => onSelectMap(item.pfid)}
                  className="w-full px-3.5 py-3 text-left space-y-2 hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-11 h-7 rounded overflow-hidden bg-slate-800 shrink-0">
                      <SafeMapImage
                        src={item.preview}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.creator}
                        {tab !== 'unplayedPopular' && item.rank !== null && ` · #${item.rank}`}
                        {tab === 'unplayedPopular' && item.holderPersona && ` · WR ${item.holderPersona}`}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0 text-xs">
                      {tab === 'unplayedPopular' ? (
                        <span className="text-slate-200 font-semibold">
                          {formatCompactNumber(item.field)} runs
                        </span>
                      ) : (
                        <span className="text-amber-300 font-semibold">
                          {item.score !== null && item.targetScore !== null
                            ? formatDelta(item.score, item.targetScore)
                            : '—'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pl-[54px] text-[11px] font-mono tabular-nums">
                    <div>
                      <div className="font-sans text-slate-500">{targetColLabel}</div>
                      <div className="text-slate-200">
                        {item.targetScore !== null ? formatTimeScore(item.targetScore) : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-500">
                        {tab === 'unplayedPopular' ? 'Status' : 'Your PB'}
                      </div>
                      <div className="text-slate-300">
                        {tab === 'unplayedPopular'
                          ? 'Unplayed'
                          : item.score !== null
                            ? formatTimeScore(item.score)
                            : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-slate-500">
                        {tab === 'unplayedPopular' ? 'Field' : 'Medal'}
                      </div>
                      <div className={tab === 'unplayedPopular' ? 'text-slate-300' : `font-sans ${medal.cls}`}>
                        {tab === 'unplayedPopular' ? formatCompactNumber(item.field) : medal.text}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop compact table — zero horizontal scrolling */}
          <div className="hidden sm:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0F1623] text-xs text-slate-400">
                  <th className="py-2.5 pl-4 pr-3 text-left font-medium">Map</th>
                  {tab !== 'unplayedPopular' && (
                    <th className="py-2.5 px-3 text-right font-medium w-20">Rank</th>
                  )}
                  <th className="py-2.5 px-3 text-right font-medium">
                    {tab === 'unplayedPopular' ? 'WR Holder' : 'Your PB'}
                  </th>
                  <th className="py-2.5 px-3 text-right font-medium">{targetColLabel}</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-medium">
                    {tab === 'unplayedPopular' ? 'Runs' : 'Gap'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {rows.map((item) => {
                  const medal = medalLabel(item.earned);
                  return (
                    <tr
                      key={`${tab}-${item.pfid}`}
                      className="hover:bg-slate-800/40 transition-colors h-12"
                    >
                      <td className="py-2 pl-4 pr-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectMap(item.pfid)}
                          className="flex items-center gap-2.5 text-left group min-w-0 max-w-full"
                        >
                          <div className="w-12 h-8 rounded overflow-hidden bg-slate-800 shrink-0">
                            <SafeMapImage
                              src={item.preview}
                              alt={item.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-100 group-hover:text-amber-300 transition-colors truncate max-w-[160px] md:max-w-[260px]">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[160px] md:max-w-[260px]">
                              {item.creator}
                              {tab !== 'unplayedPopular' && (
                                <>
                                  {' · '}
                                  <span className={medal.cls}>{medal.text}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>
                      </td>
                      {tab !== 'unplayedPopular' && (
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-slate-300">
                          {item.rank !== null ? `#${item.rank}` : '—'}
                        </td>
                      )}
                      <td className="py-2 px-3 text-right text-xs">
                        {tab === 'unplayedPopular' ? (
                          <span className="text-slate-300 truncate inline-block max-w-[120px] align-bottom">
                            {item.holderPersona || '—'}
                          </span>
                        ) : (
                          <span className="font-mono tabular-nums text-slate-100">
                            {item.score !== null ? formatTimeScore(item.score) : '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-slate-300">
                        {item.targetScore !== null ? formatTimeScore(item.targetScore) : '—'}
                      </td>
                      <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums text-xs font-semibold">
                        {tab === 'unplayedPopular' ? (
                          <span className="text-slate-200">{formatCompactNumber(item.field)}</span>
                        ) : (
                          <span className="text-amber-300">
                            {item.score !== null && item.targetScore !== null
                              ? formatDelta(item.score, item.targetScore)
                              : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
