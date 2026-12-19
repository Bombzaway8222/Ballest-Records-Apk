import type { PlayerDetailData } from '../types/ballest';

interface PlayerStatsStripProps {
  data: PlayerDetailData;
}

export function PlayerStatsStrip({ data }: PlayerStatsStripProps) {
  const wsWr = data.workshopStats?.medals?.wr ?? data.workshop.filter((w) => w.rank === 1).length;
  const circWr = data.globalStats?.wrCircuit ?? data.medals.gold;
  const totalWr = data.globalStats?.wrAll ?? wsWr + circWr;

  const wsPodiums = data.workshopStats?.podiums ?? data.workshop.filter((w) => w.rank <= 3).length;
  const circPodsTotal = data.medals.gold + data.medals.silver + data.medals.bronze;
  const totalPodiums =
    data.globalStats?.podiumAll ?? circPodsTotal + wsPodiums;

  const top5All =
    data.globalStats?.top5All ?? data.workshop.filter((w) => w.rank <= 5).length;

  const mapsFinished = data.workshopStats?.mapsFinished ?? data.workshop.length;
  const mapsOnWorkshop = data.workshopStats?.mapsOnWorkshop ?? 0;
  const nearCount = data.workshopStats?.near ?? 0;
  const wsAuthorMedals = data.workshopStats?.medals?.author ?? 0;

  let circAuthor = 0;
  let circGold = 0;
  let circSilver = 0;
  let circBronze = 0;
  for (const season of data.seasons) {
    for (const tier of season.tiers) {
      for (const track of tier.tracks) {
        const earned = track.finish?.earned;
        if (earned === 'author') circAuthor++;
        else if (earned === 'gold') circGold++;
        else if (earned === 'silver') circSilver++;
        else if (earned === 'bronze') circBronze++;
      }
    }
  }

  const circEarnedTotal = circAuthor + circGold + circSilver + circBronze;
  const circEarnedTitleParts: string[] = [];
  if (circAuthor > 0) circEarnedTitleParts.push(`${circAuthor} Author`);
  if (circGold > 0) circEarnedTitleParts.push(`${circGold} Gold`);
  if (circSilver > 0) circEarnedTitleParts.push(`${circSilver} Silver`);
  if (circBronze > 0) circEarnedTitleParts.push(`${circBronze} Bronze`);
  const circEarnedTitle =
    circEarnedTitleParts.length > 0
      ? `Circuit track medals: ${circEarnedTitleParts.join(', ')}`
      : `No Circuit track medals earned yet (${data.runCount}/${data.totalTracks} tracks)`;

  const podiumsTooltip = `Circuit podiums: ${data.medals.gold} × 1st, ${data.medals.silver} × 2nd, ${data.medals.bronze} × 3rd · Workshop: ${wsPodiums.toLocaleString()} podiums`;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono tabular-nums">
      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
        <div className="text-[11px] text-slate-400 font-sans">World Records</div>
        <div className="text-xl font-bold text-amber-400 mt-1">{totalWr.toLocaleString()}</div>
        <div className="text-[11px] text-slate-500 font-sans mt-0.5 truncate">
          {wsWr.toLocaleString()} WS · {circWr} Circ
        </div>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
        <div className="text-[11px] text-slate-400 font-sans">Author Medals</div>
        <div className="text-xl font-bold text-emerald-400 mt-1">
          {(wsAuthorMedals + circAuthor).toLocaleString()}
        </div>
        <div className="text-[11px] text-slate-500 font-sans mt-0.5 truncate">
          {wsAuthorMedals.toLocaleString()} WS · {circAuthor} Circ
        </div>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5" title={circEarnedTitle}>
        <div className="text-[11px] text-slate-400 font-sans">Circuit Medals</div>
        {circEarnedTotal > 0 ? (
          <div className="text-base font-bold mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
            {circAuthor > 0 && (
              <span className="text-emerald-400">{circAuthor} AT</span>
            )}
            {circGold > 0 && (
              <span className="text-amber-400">{circGold}G</span>
            )}
            {circSilver > 0 && (
              <span className="text-slate-200">{circSilver}S</span>
            )}
            {circBronze > 0 && (
              <span className="text-orange-400">{circBronze}B</span>
            )}
          </div>
        ) : (
          <div className="text-xl font-bold text-slate-500 mt-1">0</div>
        )}
        <div className="text-[11px] text-slate-500 font-sans mt-0.5 truncate">
          {data.runCount}/{data.totalTracks} tracks
        </div>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5" title={podiumsTooltip}>
        <div className="text-[11px] text-slate-400 font-sans">Total Podiums</div>
        <div className="text-xl font-bold text-slate-100 mt-1">
          {totalPodiums.toLocaleString()}
        </div>
        <div className="text-[11px] text-slate-500 font-sans mt-0.5 truncate">
          {wsPodiums.toLocaleString()} WS · {circPodsTotal} Circ
          {circPodsTotal > 0 && ` (${data.medals.gold}/${data.medals.silver}/${data.medals.bronze})`}
        </div>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
        <div className="text-[11px] text-slate-400 font-sans">Top 5 Finishes</div>
        <div className="text-xl font-bold text-slate-100 mt-1">{top5All.toLocaleString()}</div>
        <div className="text-[11px] text-slate-500 font-sans mt-0.5 truncate">
          {nearCount.toLocaleString()} within 1s of WR
        </div>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-3.5">
        <div className="text-[11px] text-slate-400 font-sans">Maps Finished</div>
        <div className="text-xl font-bold text-slate-100 mt-1">
          {mapsFinished.toLocaleString()}
          {mapsOnWorkshop > 0 && (
            <span className="text-xs font-normal text-slate-500">
              /{mapsOnWorkshop.toLocaleString()}
            </span>
          )}
        </div>
        <div className="text-[11px] text-slate-500 font-sans mt-0.5 truncate">
          {data.dailySummary
            ? `Daily: ${data.dailySummary.podiums} pod · ${data.dailySummary.playedRun}d streak`
            : `Circuit ${data.runCount}/${data.totalTracks}`}
        </div>
      </div>
    </div>
  );
}
