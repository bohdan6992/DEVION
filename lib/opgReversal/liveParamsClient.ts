import { bridgeUrl } from "../bridgeBase";
import { toOpenDoorLiveFilters, type OpenDoorLiveFilters, type MultiTriModes } from "../opendoor/liveParamsClient";
import type { ArbitrageFilterConfigV1 } from "../filters/arbitrageFilterConfigV1";

/**
 * OPGReversal's STREAM-tab toolbar, pushed to the bridge — mirrors lib/reversal/liveParamsClient.ts
 * byte-for-byte (see that file's own doc comment for the shape rationale). Points at
 * `/api/stream/opgreversal/params`, backed by OPGReversalLiveParamsService/OPGReversalServerStrategy
 * (wired 2026-10-01 — see lib/strategies/registry.ts's own "opgreversal" entry). Hotkeys.
 * OPGReversalBuy/Sell default to Ctrl+F7/Ctrl+F8 (bound 2026-10-02). AutoEnabled still defaults
 * false, so saving this toolbar alone cannot send a real order yet.
 */
export type OPGReversalThresholdUnit = "pct" | "sigma" | "alpha" | "gamma" | "atr" | "lambda";

/** Mirrors OPGReversalPriceMode (TapeOPGReversalModels.cs) — what the GATE's own signal reading is
 * computed from, not just entry/exit pricing. See OPGReversalParams.PriceMode's own doc comment. */
export type OPGReversalPriceMode = "LastPrint" | "BidAsk";

/** OPGReversalTiming.Default's own three same-day exits — 09:45 / 10:00 / 10:30, NOT Reversal's own
 * five (no print/exit18/exit21/exit04/exit07 here, every OPG exit lands the same calendar day). */
export type OPGReversalExitClass = "exit0945" | "exit1000" | "exit1030";

export type OPGReversalStreamLiveParams = {
  exitClass: OPGReversalExitClass;
  minDevAbsShort: number;
  minDevAbsLong: number;
  minDevAbsMax: number | null;
  minGammaTotal: number;
  minRate: number;
  minTotal: number;
  /** Floor on the matched cell's own MEAN TRADE - per trade, anomalies dropped. SIGNED and
   * 0 = off, unlike minRate/minTotal: see the bridge's own minAvgPnl. */
  minAvgPnl: number;
  ignoreRatings: boolean;
  thresholdUnit: OPGReversalThresholdUnit;
  priceMode: OPGReversalPriceMode;
  /** The Stream toolbar's dilution toggle (Diluted = true): at 09:30:05 the bridge re-pastes the
   * tickers it sent 09:20-09:25 into the Basket Window and fires the add hotkeys (shorts
   * Ctrl+F10/Shift+F10, longs Ctrl+F9/Shift+F9) - see OPGScaleInBasketService.
   * OMITTED (undefined) = the bridge keeps what it has: only the Stream page may set it, never the
   * OPG•Reversal SCANNER page, whose dilution toggle is a backtest setting. */
  scaleIn?: boolean;
  /** WHICH rating table the live gate reads - the same buttons the SCANNER replays by (LIVE / AS-OF /
   * EXPO, the 9/6/3-month window, CORE). Omitted = the published LIVE table, as before. The market-state
   * rating is deliberately never sent: live trading is rated on all days. */
  ratingsMode?: "live" | "asof" | "asofew";
  ratingsMonths?: number;
  coreOnly?: boolean;
  filters: OpenDoorLiveFilters | null;
  source: string;
};

export function toOPGReversalStreamLiveParams(args: {
  exitClass: OPGReversalExitClass;
  minDevAbsShort: number;
  minDevAbsLong: number;
  minDevAbsMax: number | null;
  minGammaTotal: number;
  minRate: number;
  minTotal: number;
  /** Floor on the matched cell's own MEAN TRADE - per trade, anomalies dropped. SIGNED and
   * 0 = off, unlike minRate/minTotal: see the bridge's own minAvgPnl. */
  minAvgPnl: number;
  ignoreRatings: boolean;
  thresholdUnit: OPGReversalThresholdUnit;
  priceMode: OPGReversalPriceMode;
  scaleIn?: boolean;
  ratingsMode?: "live" | "asof" | "asofew";
  ratingsMonths?: number;
  coreOnly?: boolean;
  filters: ArbitrageFilterConfigV1;
  multiModes: MultiTriModes;
  source: string;
}): OPGReversalStreamLiveParams {
  return {
    exitClass: args.exitClass,
    minDevAbsShort: args.minDevAbsShort,
    minDevAbsLong: args.minDevAbsLong,
    minDevAbsMax: args.minDevAbsMax,
    minGammaTotal: args.minGammaTotal,
    minRate: args.minRate,
    minTotal: args.minTotal,
    minAvgPnl: args.minAvgPnl,
    ignoreRatings: args.ignoreRatings,
    thresholdUnit: args.thresholdUnit,
    priceMode: args.priceMode,
    scaleIn: args.scaleIn,
    ratingsMode: args.ratingsMode,
    ratingsMonths: args.ratingsMonths,
    coreOnly: args.coreOnly,
    filters: toOpenDoorLiveFilters(args.filters, args.multiModes),
    source: args.source,
  };
}

/** OPG•RESIST shares this toolbar shape and stores it under its own bridge route. */
export type OPGStreamStrategy = "opgreversal" | "opgresist";

export async function pushOPGReversalStreamLiveParams(params: OPGReversalStreamLiveParams, strategy: OPGStreamStrategy = "opgreversal"): Promise<boolean> {
  try {
    const response = await fetch(bridgeUrl(`/api/stream/${strategy}/params`), {
      method: "PUT",
      cache: "no-store",
      // keepalive: the last push (the dilution toggle, then straight to another page or a closed
      // tab) must still reach the bridge.
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (!response.ok) return false;
    const json = await response.json().catch(() => ({}));
    return json?.ok !== false;
  } catch {
    // Best-effort, same as every other strategy's live-params push: the bridge keeps whatever it
    // last received and the toolbar is unaffected.
    return false;
  }
}

export async function fetchOPGReversalStreamLiveParams(strategy: OPGStreamStrategy = "opgreversal"): Promise<OPGReversalStreamLiveParams | null> {
  try {
    const response = await fetch(bridgeUrl(`/api/stream/${strategy}/params`), { cache: "no-store" });
    if (!response.ok) return null;
    const json = await response.json().catch(() => ({}));
    return (json?.params as OPGReversalStreamLiveParams) ?? null;
  } catch {
    return null;
  }
}
