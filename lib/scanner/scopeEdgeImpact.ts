import type { PaperArbOptimizerParameterDto, PaperArbOptimizerRangeBucketDto } from "./types";

/**
 * SCOPE STATS, rebuilt 2026-12-02 (operator's own spec): which parameters move THIS sample the
 * most, judged only by what can actually be done with a min/max bound — cutting bins off the
 * START or END of a parameter's range. Two modes:
 *
 *   CUT  — "these edge bins hurt": drop the low edge, the high edge or both, whichever recovers
 *          the most total P&L. Ranked by the P&L gained.
 *   KEEP — "this edge is where the money is": keep ONLY a run of bins starting at the low end or
 *          ending at the high end, drop the rest. Ranked by the avg/trade gained.
 *
 * The middle of a range is never removed: a single min/max pair cannot express a hole.
 *
 * A bound rejects a row that has no value for the field (the house rule every filter follows),
 * so rows outside every bin — `baseTrades` minus the bins' own trades — are counted as removed
 * by ANY suggestion. Otherwise a parameter with many missing values would look free to apply.
 */

export type ScopeEdgeMode = "cut" | "keep";

export type ScopeEdgeBin = {
  label: string;
  trades: number;
  pnl: number;
  kept: boolean;
};

export type ScopeEdgeRow = {
  key: string;
  label: string;
  /** "low" = cut the low edge, "high" = the high edge, "both"; KEEP: "keepLow"/"keepHigh". */
  side: "low" | "high" | "both" | "keepLow" | "keepHigh";
  /** Suggested bounds; null where that side stays open. */
  min: number | null;
  max: number | null;
  baseTrades: number;
  baseTotalPnl: number;
  baseAvg: number;
  keptTrades: number;
  keptWins: number;
  keptTotalPnl: number;
  keptAvg: number;
  keptWinRate: number;
  removedTrades: number;
  removedPnl: number;
  deltaPnl: number;
  deltaAvg: number;
  bins: ScopeEdgeBin[];
};

const isNumericBin = (b: PaperArbOptimizerRangeBucketDto) =>
  typeof b.fromValue === "number" && Number.isFinite(b.fromValue) &&
  typeof b.toValue === "number" && Number.isFinite(b.toValue);

/** The strip of a pair parameter counts LEGS in the bin, each carrying half of its trade's P&L. */
function stripBin(bin: PaperArbOptimizerRangeBucketDto, cells: PaperArbOptimizerParameterDto["pairCells"], i: number) {
  if (!cells) return { trades: bin.trades, pnl: bin.totalPnlUsd };
  let trades = 0, pnl = 0;
  for (const c of cells) {
    const legs = (c.low === i ? 1 : 0) + (c.high === i ? 1 : 0);
    trades += legs * c.trades;
    pnl += (legs * c.totalPnlUsd) / 2;
  }
  return { trades, pnl };
}

function evaluate(
  param: PaperArbOptimizerParameterDto,
  bins: PaperArbOptimizerRangeBucketDto[],
  lo: number,
  hi: number,
  side: ScopeEdgeRow["side"],
): ScopeEdgeRow {
  let trades = 0, wins = 0, pnl = 0;
  const cells = param.pairCells;
  if (cells) {
    // Both legs must be inside the bounds, so a pair parameter cannot be summed bin by bin.
    for (const c of cells) {
      if (c.low < lo || c.high > hi) continue;
      trades += c.trades;
      wins += c.wins;
      pnl += c.totalPnlUsd;
    }
  } else {
    for (let i = lo; i <= hi; i++) {
      trades += bins[i].trades;
      wins += bins[i].wins;
      pnl += bins[i].totalPnlUsd;
    }
  }
  const baseTrades = param.baseTrades;
  const basePnl = param.baseTotalPnlUsd;
  const baseAvg = baseTrades > 0 ? basePnl / baseTrades : 0;
  const keptAvg = trades > 0 ? pnl / trades : 0;
  return {
    key: param.key,
    label: param.label,
    side,
    min: lo > 0 ? (bins[lo].fromValue as number) : null,
    max: hi < bins.length - 1 ? (bins[hi].toValue as number) : null,
    baseTrades,
    baseTotalPnl: basePnl,
    baseAvg,
    keptTrades: trades,
    keptWins: wins,
    keptTotalPnl: pnl,
    keptAvg,
    keptWinRate: trades > 0 ? wins / trades : 0,
    removedTrades: baseTrades - trades,
    removedPnl: basePnl - pnl,
    deltaPnl: pnl - basePnl,
    deltaAvg: keptAvg - baseAvg,
    bins: bins.map((b, i) => ({ label: b.label, ...stripBin(b, cells, i), kept: i >= lo && i <= hi })),
  };
}

/** The single best edge move for one parameter in this mode, or null when none improves on base. */
export function bestEdgeMove(
  param: PaperArbOptimizerParameterDto,
  mode: ScopeEdgeMode,
  minTrades: number,
): ScopeEdgeRow | null {
  const bins = (param.buckets ?? []).filter(isNumericBin)
    .slice()
    .sort((a, b) => (a.fromValue as number) - (b.fromValue as number));
  // Categorical parameters (sector, bench, market type) have no order to cut an edge from.
  if (bins.length < 2 || bins.length !== (param.buckets ?? []).length) return null;
  const floor = Math.max(1, Math.trunc(minTrades));
  const n = bins.length;

  let best: ScopeEdgeRow | null = null;
  const consider = (row: ScopeEdgeRow) => {
    if (row.keptTrades < floor) return;
    const gain = mode === "cut" ? row.deltaPnl : row.deltaAvg;
    if (!(gain > 0)) return;
    const bestGain = best ? (mode === "cut" ? best.deltaPnl : best.deltaAvg) : -Infinity;
    // Ties go to the move that keeps more trades: the same gain from a smaller cut is safer.
    if (gain > bestGain || (gain === bestGain && best && row.keptTrades > best.keptTrades)) best = row;
  };

  if (mode === "cut") {
    for (let lo = 0; lo < n; lo++) {
      for (let hi = n - 1; hi >= lo; hi--) {
        if (lo === 0 && hi === n - 1) continue;
        consider(evaluate(param, bins, lo, hi, lo > 0 && hi < n - 1 ? "both" : lo > 0 ? "low" : "high"));
      }
    }
  } else {
    for (let hi = 0; hi < n - 1; hi++) consider(evaluate(param, bins, 0, hi, "keepLow"));
    for (let lo = 1; lo < n; lo++) consider(evaluate(param, bins, lo, n - 1, "keepHigh"));
  }
  return best;
}

/** Every parameter's best edge move, strongest first. */
export function computeEdgeImpact(
  params: PaperArbOptimizerParameterDto[],
  mode: ScopeEdgeMode,
  minTrades: number,
): ScopeEdgeRow[] {
  const rows: ScopeEdgeRow[] = [];
  for (const p of params) {
    const row = bestEdgeMove(p, mode, minTrades);
    if (row) rows.push(row);
  }
  return rows.sort((a, b) =>
    mode === "cut"
      ? b.deltaPnl - a.deltaPnl || b.keptTrades - a.keptTrades
      : b.deltaAvg - a.deltaAvg || b.keptTrades - a.keptTrades);
}
