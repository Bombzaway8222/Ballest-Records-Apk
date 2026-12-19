import type { DailyStandingPlayer, PlayerDailyEntry } from '../types/ballest';

interface PlayerDailySummaryStripProps {
  dailySummary: DailyStandingPlayer | null;
  daily: PlayerDailyEntry[];
}

export function PlayerDailySummaryStrip({
  dailySummary,
  daily,
}: PlayerDailySummaryStripProps) {
  const played = dailySummary?.played ?? daily.length;
  if (played === 0 && !dailySummary) return null;

  const gold = dailySummary?.gold ?? daily.filter((d) => d.rank === 1).length;
  const silver = dailySummary?.silver ?? daily.filter((d) => d.rank === 2).length;
  const bronze = dailySummary?.bronze ?? daily.filter((d) => d.rank === 3).length;
  const podiums = dailySummary?.podiums ?? gold + silver + bronze;
  const top10 = dailySummary?.top10 ?? daily.filter((d) => d.rank <= 10).length;
  const playedRun = dailySummary?.playedRun ?? 0;
  const winRun = dailySummary?.winRun ?? 0;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 font-mono tabular-nums">
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
        <div className="text-[11px] font-sans text-slate-400">Dailies Played</div>
        <div className="text-lg font-bold text-slate-100 mt-0.5">{played}</div>
      </div>
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
        <div className="text-[11px] font-sans text-slate-400">Daily Podiums</div>
        <div className="text-lg font-bold text-slate-100 mt-0.5">{podiums}</div>
        <div className="text-[11px] text-slate-500">
          <span className="text-amber-400">{gold}G</span> ·{' '}
          <span className="text-slate-300">{silver}S</span> ·{' '}
          <span className="text-orange-400">{bronze}B</span>
        </div>
      </div>
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
        <div className="text-[11px] font-sans text-slate-400">Top 10 Finishes</div>
        <div className="text-lg font-bold text-slate-100 mt-0.5">{top10}</div>
      </div>
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3">
        <div className="text-[11px] font-sans text-slate-400">Play Streak</div>
        <div className="text-lg font-bold text-slate-100 mt-0.5">{playedRun}d</div>
      </div>
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3 col-span-2 sm:col-span-1">
        <div className="text-[11px] font-sans text-slate-400">Win Streak</div>
        <div className="text-lg font-bold text-amber-400 mt-0.5">{winRun}</div>
      </div>
    </div>
  );
}
