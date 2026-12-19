import type { PlayerMadeMap } from '../types/ballest';
import { formatSeconds, formatTimeScore } from '../utils/format';
import { SafeMapImage } from './SafeMapImage';

interface PlayerMadeSectionProps {
  maps: PlayerMadeMap[];
  onSelectMap: (pfid: string) => void;
  onSelectPlayer?: (steamId: string) => void;
}

export function PlayerMadeSection({
  maps,
  onSelectMap,
  onSelectPlayer,
}: PlayerMadeSectionProps) {
  if (maps.length === 0) {
    return (
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-8 text-center text-sm text-slate-400">
        No Workshop maps published yet.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {maps.map((m) => (
        <article
          key={m.pfid}
          className="bg-[#111827] border border-slate-800/80 hover:border-slate-600 rounded-lg overflow-hidden flex flex-col transition-colors min-w-0"
        >
          <button
            type="button"
            onClick={() => onSelectMap(m.pfid)}
            className="h-36 w-full overflow-hidden border-b border-slate-800/80 text-left group shrink-0"
          >
            <SafeMapImage
              src={m.preview}
              alt={m.title}
              className="w-full h-full group-hover:scale-105 transition-transform duration-200"
            />
          </button>

          <div className="p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <button
                type="button"
                onClick={() => onSelectMap(m.pfid)}
                className="font-display text-base font-bold text-slate-100 hover:text-amber-300 transition-colors text-left truncate block max-w-full"
              >
                {m.title}
              </button>
              <div className="text-xs font-mono tabular-nums text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{m.runs.toLocaleString()} runs</span>
                <span className="text-slate-600">·</span>
                <span>{m.subs.toLocaleString()} plays</span>
                {m.author !== null && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className={m.beaten === 0 && m.runs > 0 ? 'text-emerald-400 font-medium' : ''}>
                      {m.beaten === 0 && m.runs > 0
                        ? 'Author unbeaten'
                        : `${m.beaten.toLocaleString()} beat AT`}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-800/80 grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div>
                <div className="text-[11px] font-sans text-slate-500">Author Time</div>
                <div className="text-emerald-400 font-semibold mt-0.5">
                  {m.author !== null ? formatSeconds(m.author) : '—'}
                </div>
              </div>
              <div className="text-right min-w-0">
                <div className="text-[11px] font-sans text-slate-500">World Record</div>
                <div className="text-amber-400 font-semibold mt-0.5">
                  {m.recordScore ? formatTimeScore(m.recordScore) : '—'}
                </div>
                {m.recordHolder && (
                  onSelectPlayer ? (
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(m.recordHolder!.steamId)}
                      className="text-[11px] font-sans text-slate-400 hover:text-amber-300 truncate block max-w-full ml-auto transition-colors"
                    >
                      {m.recordHolder.persona}
                    </button>
                  ) : (
                    <div className="text-[11px] font-sans text-slate-400 truncate">
                      {m.recordHolder.persona}
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
