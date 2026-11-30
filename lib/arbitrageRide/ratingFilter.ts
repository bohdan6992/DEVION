/**
 * Shared arbitrageride rating filter — applies BIN / BINS / SESSION rating gates
 * identically in Scanner (filteredActive) and Stream (displayDecisions).
 *
 * Uses best_params data that the server attaches to every signal item
 * via SignalItemDto.BestParamsRow ([JsonPropertyName("best_params")]).
 */

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function safeObj(value: unknown): Record<string, any> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
}

/** `Number(null)`/`Number("")` are both `0`, not NaN — guard explicitly so an explicit JSON
 * null (a nullable C# double serializes that way) or a blank string reads as "absent", not 0. */
function optNum(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Reads best_params from a signal row (supports multiple field name conventions). */
export function getBestParamsRaw(row: any): Record<string, any> | null {
  return safeObj(
    row?.best_params ?? row?.bestParams ?? row?.BestParams ?? row?.best_params_row ?? null
  );
}

/**
 * Maps session string (e.g. "ARK", "ark", "GLOB") to the bin class key used inside best_params
 * sigma_bin_stats / sigma_peak_bins.
 *
 * The v13 notebook (2026-09-20) only publishes pre/open/intra/post — BLUE and ARK are now part of
 * PRE's own window, PRINT of INTRA's, and there is no "global" bin table at all (a lookup that used
 * to land on "global" would silently find nothing there and read as "no bin data" downstream, which
 * for a class that no longer exists is the wrong absence to report). Mirrors the bridge's own fold
 * in ArbitrageRideFilesService.NormalizeRatingClass, so client and server never disagree about which
 * class a legacy session name belongs to.
 */
export function sessionToClassKey(session: string): string {
  switch ((session ?? "").toUpperCase()) {
    case "BLUE":
    case "ARK":
    case "PRE":   return "pre";
    case "OPEN":  return "open";
    case "PRINT":
    case "INTRA": return "intra";
    case "POST":  return "post";
    default:      return "pre";
  }
}

/**
 * Maps signal side to the sign key used in best_params bin dicts.
 * RIDE: Long position → positive ZAP direction → "pos". Short position → negative ZAP
 * direction → "neg". (Flipped from ARB•FADE's own mapping — see this function's own note.)
 */
export function sideToSignKey(side: string): "pos" | "neg" | null {
  // RIDE mirror of lib/arbitrage/ratingFilter.ts's own sideToSignKey — flipped because
  // TapeArbitrageRideEngine/TapeArbRideUtils swap which raw ZAP field (L vs S) a Long/Short
  // decision reads (see TapeArbitrageRideEngine.cs's own header comment).
  const s = (side ?? "").toLowerCase().trim();
  if (s === "long" || s === "l" || s === "buy" || s === "up") return "pos";
  if (s === "short" || s === "s" || s === "sell" || s === "down") return "neg";
  return null;
}

// ---------------------------------------------------------------------------
// BIN filter — uses sigma_peak_bins (interval-based lookup at current sigma)
// ---------------------------------------------------------------------------

type BinInterval = { lo: number; hi: number; rate: number; total: number };

function parseBinIntervals(value: unknown): BinInterval[] {
  if (!Array.isArray(value)) return [];
  const result: BinInterval[] = [];
  for (const item of value) {
    const obj = safeObj(item);
    if (!obj) continue;
    const lo = optNum(obj.lo ?? obj.from ?? obj.min ?? obj.Min);
    const hi = optNum(obj.hi ?? obj.to ?? obj.max ?? obj.Max);
    const rate = optNum(obj.rate ?? obj.Rate ?? obj.rating ?? obj.Rating);
    const total = optNum(obj.total ?? obj.Total ?? obj.count ?? obj.Count);
    if (lo == null || hi == null || rate == null || total == null) continue;
    result.push({ lo: Math.min(lo, hi), hi: Math.max(lo, hi), rate, total });
  }
  return result;
}

function binRatingSnapshotFromBestParams(
  bestParams: Record<string, any> | null,
  classKey: string,
  signKey: "pos" | "neg",
  sigmaAbs: number
): BinInterval | null {
  if (!bestParams) return null;
  const bwa = safeObj(bestParams.best_windows_any ?? bestParams.BestWindowsAny);
  const stitched = safeObj(bwa?.stitched ?? bwa?.Stitched);
  const sigmaPeakBins = safeObj(stitched?.sigma_peak_bins ?? stitched?.SigmaPeakBins);
  const classBins = safeObj(sigmaPeakBins?.[classKey]);
  const intervals = parseBinIntervals(classBins?.[signKey]);
  if (!intervals.length) return null;
  const abs = Math.abs(sigmaAbs);
  return intervals.find(iv => abs >= iv.lo && abs <= iv.hi) ?? null;
}

// ---------------------------------------------------------------------------
// BINS filter — uses sigma_bin_stats (fixed-width bucket lookup at current sigma)
// ---------------------------------------------------------------------------

function sigBinSnapshotFromBestParams(
  bestParams: Record<string, any> | null,
  classKey: string,
  signKey: "pos" | "neg",
  sigmaAbs: number
): { rate: number; total: number } | null {
  if (!bestParams) return null;
  const bwa = safeObj(bestParams.best_windows_any ?? bestParams.BestWindowsAny);
  const stitched = safeObj(bwa?.stitched ?? bwa?.Stitched);
  const allStats = safeObj(stitched?.sigma_bin_stats ?? stitched?.SigmaBinStats);
  const clsStats = safeObj(allStats?.[classKey]);
  const signStats = safeObj(clsStats?.[signKey]);

  const sigBinParams = safeObj(bwa?.sigma_bin_params ?? bwa?.SigmaBinParams);
  const step = Number(sigBinParams?.step ?? 0.5);
  const min = Number(sigBinParams?.min ?? 0.5);
  const max = Number(sigBinParams?.max ?? 10.0);

  const v = Math.max(min, Math.min(max, Math.abs(sigmaAbs)));
  const binKey = (Math.floor(v / step) * step).toFixed(1);
  const entry = safeObj(signStats?.[binKey]);
  if (!entry) return null;

  const rate = optNum(entry.r ?? entry.rate ?? entry.Rate);
  const total = optNum(entry.t ?? entry.total ?? entry.Total);
  if (rate == null || total == null) return null;
  return { rate, total };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type RatingFilterArgs = {
  /** "BIN" | "BINS" | "SESSION" (case-insensitive). SESSION is handled server-side; no client filter needed. */
  ratingMode: string;
  /** The signal row (must have best_params attached). */
  signal: any;
  /** Session string, e.g. "ARK", "GLOB", "ark". */
  session: string;
  /** Signal side: "Long" | "Short" (or variants). */
  side: string;
  /** Current absolute sigma value for the signal. */
  sigmaAbs: number | null | undefined;
  /** Minimum win rate threshold (e.g. 0.6). */
  minRate: number;
  /** Minimum trade total threshold (e.g. 3). */
  minTotal: number;
  /** Which total bucket to check in SESSION mode: "hard" | "soft" | "any" (default "any"). */
  ratingType?: string | null;
  /** Rate/total from the bridge's ratings/table for the selected RatingsMode, if fetched. When
   *  set these win over anything on the row - see the note at the use site. */
  overrideRate?: number | null;
  overrideTotal?: number | null;
};

/**
 * Returns true if the signal passes the rating filter for the given ratingMode.
 *
 * SESSION: server already applies minRate/minTotal → always returns true client-side.
 * BIN:     checks sigma_peak_bins at current sigma; returns false if no data.
 * BINS:    checks sigma_bin_stats bucket at current sigma; returns false if no data.
 */
export function passesStreamRatingFilter(args: RatingFilterArgs): boolean {
  const { ratingMode, signal, session, side, sigmaAbs, minRate, minTotal, ratingType } = args;
  const { overrideRate, overrideTotal } = args;
  const mode = (ratingMode ?? "SESSION").toUpperCase();

  const effRate = Math.max(0, Number(minRate) || 0);
  const effTotal = Math.max(0, Math.trunc(Number(minTotal) || 0));

  if (mode === "SESSION") {
    // Server already pre-filters by minRate/minTotal, but client re-checks for consistency with Sonar/Scanner.
    if (effRate === 0 && effTotal === 0) return true;
    // Sonar SESSION mode reads signal.best.rating (session-specific, server pre-computes for requested cls).
    // _bestRating is normalizeSignal's capture of signal.best.rating — use it as primary source.
    // best_params.best is a fallback (may be global, not session-specific).
    const bestParams = getBestParamsRaw(signal);
    const bpBest = safeObj(bestParams?.best ?? bestParams?.Best);
    // An OVERRIDE wins outright over everything on the row.
    //
    // The row's own rating comes from the browser's copy of best_params, which is by definition
    // TODAY's table - so without this the stream is permanently in LIVE mode and the ASOF/EXPO/
    // FRZN/CORE selector cannot reach it. When the caller has fetched the bridge's table for the
    // selected mode (ratings/table), that table is the authority and the row is ignored.
    //
    // Null override => not fetched yet, or the fetch failed: fall through to the old chain rather
    // than reject everything, so a transient bridge error degrades to the previous behaviour
    // instead of silently emptying the stream.
    const r = overrideRate != null
      ? optNum(overrideRate)
      : optNum(
          signal?._bestRating ?? signal?.bestRating ??
          bpBest?.rating ?? bpBest?.Rating ?? bpBest?.rate ?? bpBest?.Rate ??
          signal?.rating ?? signal?.Rating
        );
    // Respect ratingType (hard/soft/any) matching Sonar's getBestTotalByType behavior.
    const type = (ratingType ?? "any").toLowerCase();
    let t: number | null;
    // Fallback chain for total: type-specific → aggregate best → flat ratingTotal from server row.
    // The ratingTotal fallback keeps Scanner active rows (which lack best_params) working correctly.
    const anyTotal = (() => {
      const hardV = optNum(signal?._bestHard ?? bpBest?.hard ?? bpBest?.Hard);
      const softV = optNum(signal?._bestSoft ?? bpBest?.soft ?? bpBest?.Soft);
      return hardV != null || softV != null
        ? (hardV ?? 0) + (softV ?? 0)
        : optNum(signal?._bestTotal ?? signal?.bestTotal ?? bpBest?.total ?? bpBest?.Total ?? bpBest?.count ?? bpBest?.Count ?? signal?.ratingTotal ?? signal?.RatingTotal);
    })();
    if (overrideTotal != null) {
      // The bridge already applied ratingType when it built the table, so no type branch here -
      // branching again would apply it twice and silently under-count.
      t = optNum(overrideTotal);
    } else if (type === "hard") {
      t = optNum(signal?._bestHard ?? bpBest?.hard ?? bpBest?.Hard) ?? anyTotal;
    } else if (type === "soft") {
      t = optNum(signal?._bestSoft ?? bpBest?.soft ?? bpBest?.Soft) ?? anyTotal;
    } else {
      t = anyTotal;
    }
    if (r == null || t == null) return false;
    if (r < effRate) return false;
    if (t < effTotal) return false;
    return true;
  }

  if (sigmaAbs == null || !Number.isFinite(sigmaAbs)) return false;
  const signKey = sideToSignKey(side);
  if (!signKey) return false;
  const classKey = sessionToClassKey(session);
  const bestParams = getBestParamsRaw(signal);

  if (mode === "BIN") {
    // pass if sigma falls in ANY interval that satisfies minRate/minTotal
    const bwa = safeObj(bestParams?.best_windows_any ?? bestParams?.BestWindowsAny);
    const stitched = safeObj(bwa?.stitched ?? bwa?.Stitched);
    const sigmaPeakBins = safeObj(stitched?.sigma_peak_bins ?? stitched?.SigmaPeakBins);
    const classBins = safeObj(sigmaPeakBins?.[classKey]);
    const intervals = parseBinIntervals(classBins?.[signKey]);
    if (!intervals.length) return false;
    const abs = Math.abs(sigmaAbs);
    return intervals.some(iv => abs >= iv.lo && abs <= iv.hi && iv.rate >= effRate && iv.total >= effTotal);
  }

  if (mode === "BINS") {
    // BIN interval check: pass if sigma falls in ANY interval that satisfies minRate/minTotal
    const bwa = safeObj(bestParams?.best_windows_any ?? bestParams?.BestWindowsAny);
    const stitched = safeObj(bwa?.stitched ?? bwa?.Stitched);
    const sigmaPeakBins = safeObj(stitched?.sigma_peak_bins ?? stitched?.SigmaPeakBins);
    const classBins = safeObj(sigmaPeakBins?.[classKey]);
    const intervals = parseBinIntervals(classBins?.[signKey]);
    if (!intervals.length) return false;
    const abs = Math.abs(sigmaAbs);
    if (!intervals.some(iv => abs >= iv.lo && abs <= iv.hi && iv.rate >= effRate && iv.total >= effTotal)) return false;
    // Additional BINS sigma-bucket check
    const sigSnap = sigBinSnapshotFromBestParams(bestParams, classKey, signKey, sigmaAbs);
    if (!sigSnap) return false;
    return sigSnap.rate >= effRate && sigSnap.total >= effTotal;
  }

  return true; // unknown mode → don't filter
}
