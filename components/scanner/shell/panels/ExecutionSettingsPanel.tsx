import React from "react";
import clsx from "clsx";
import { IDENTITY_YELLOW_HEX, SCANNER_CORAL_HEX, SCANNER_MINT_HEX } from "../../shared/styles";
import { clampInt, formatDilutionStepValue, formatScannerSizeValue, normalizeScannerSizeValue, stepDilutionStepValue, stepScannerSizeValue } from "../../../../lib/scanner/format";
import type { ScannerFilterBag } from "../../../../lib/scanner/filterState";
import type { PaperArbCloseMode, PaperArbDilutionMode, PaperArbPnlMode, PaperArbPriceMode, PaperArbSizingMode, TabKey } from "../../../../lib/scanner/types";
import type { StreamAutomationConfig } from "../../../stream/streamEngine";
import type { ScheduledStartStatus } from "../../../../lib/scanner/useScheduledStartArm";
import { pushCaesarAssignmentWindow, type EffectiveStreamRules } from "../../../../lib/scanner/useEffectiveStreamRules";

/** "HH:MM" -> plain minute-of-day, same parsing TimePill's own h/m split uses. */
function hhmmToMinutes(value: string): number | null {
  const [hRaw, mRaw] = value.split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/**
 * THESE FOUR GROUPS DESCRIBE THE BACKTEST'S ARITHMETIC, NOT THE LIVE ORDER.
 *
 * HEDGED/RAWONLY picks which P&L number a replayed row reports, PRINT/BIDASK which price it is
 * marked at, and USD/TIER + SIZE how much notional it assumed. The stream sends a TradingApp
 * HOTKEY: the order intent carries no price and no quantity at all (see streamEngine's intent
 * builder, where sizeValue reaches nothing but the log line), so the size actually traded is
 * whatever that hotkey is configured for inside TradingApp. Left visible because the same toolbar
 * drives the scanner, where every one of them is load-bearing — but said out loud here, because a
 * SIZE box on a live panel reads like an instruction.
 */
const BACKTEST_ONLY_TITLE =
  "Backtest only — the stream sends a TradingApp hotkey, which carries no price and no size. " +
  "The traded quantity comes from that hotkey's own configuration in TradingApp.";

/**
 * Arbitrage only (2026-10): PRINT/BIDASK stopped being backtest-only decoration there. It now also
 * picks which field the STREAM's own deviation is measured on (LstPrcLstCls vs bid/ask, both the
 * scanner's and the live gate's threshold) and which physical keys an entry sends — PRINT fires
 * plain F1/F2 (F3/F4 before 04:00 NY), no Ctrl; BIDASK keeps Ctrl+F1/F2. So on Arbitrage's own
 * stream shell this group must NOT dim with the rest of the backtest-only ones.
 */
const PRICE_MODE_LIVE_TITLE =
  "Live, not just backtest: PRINT measures the deviation off LstPrcLstCls and sends plain F1/F2 " +
  "(F3/F4 before 04:00 NY), no Ctrl. BIDASK measures bid/ask per side and sends Ctrl+F1/F2.";

/**
 * PairFlux β mode is live (operator, 2026-12-20). With it on, every stream entry goes through TradingApp's
 * order pop-up with a dollar size per leg: the smaller leg is SIZE (min $1 000), the other is scaled by the
 * pair's beta — beta 1.5: $1 000 + $1 500, beta 0.5: $2 000 + $1 000. The bridge types the whole-dollar amount
 * dollars into the pop-up's SIZE field. With it off the legs use the plain hotkeys, $1 000 each.
 */
const BETA_LIVE_TITLE =
  "Live on the stream: the legs are sent through the order pop-up with a dollar size. The smaller leg is SIZE " +
  "(min $1 000) and the other is scaled by the pair's beta (beta 1.5 = $1 000 + $1 500, beta 0.5 = $2 000 + $1 000).";

/** PairFlux stream, USD mode (operator, 2026-12-20): every entry leg goes through the order pop-up with a dollar
 * size. β off = both legs get SIZE; β on = the smaller leg gets SIZE and the other is scaled by the beta. */
const DOLLAR_LIVE_TITLE =
  "Live on the stream: with USD selected the entry hotkeys (PRINT F1/F2, F3/F4 at night; BIDASK Ctrl+F1/F2) are " +
  "unchanged, and the SIZE typed into the order pop-up they open is the dollar amount (whole dollars).\n" +
  "β off: both legs get SIZE.\nβ on: the smaller leg gets SIZE, the other is scaled by the pair's beta.\n" +
  "TIER types nothing: the size stays whatever TradingApp has.";
const TIER_LIVE_TITLE =
  "TIER: the same hotkeys, but no size is typed - the size is whatever TradingApp has. " +
  "Switch to USD for dollar-sized orders.";

const backtestOnlyGroupClass = (isStreamOnlyShell: boolean, extra?: string) =>
  clsx("flex h-7 items-center rounded-lg bg-black/45", extra, isStreamOnlyShell && "opacity-50");

/** Strategy has no add/dilution ladder at all (e.g. SPREADOMETR's blind one-shot basket) — the
 * DILUTED/UNDILUTED toggle and its three steppers grey out unconditionally, never just by mode. */
const DILUTION_UNSUPPORTED_TITLE =
  "This strategy has no add/dilution ladder — it never scales into a position, so there is nothing for DILUTED, STEP, MAXADD or DELAY to control.";

const PAIR_SVG = {
  "aria-hidden": true as const,
  width: "14",
  height: "14",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "2",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/**
 * ICON MODE (the operator's own instruction, 2026-11-22, for the OPG Reversal scanner): the pairs
 * below draw a line icon per option instead of ACTIVE/PASSIVE-style words, with the meaning in the
 * tooltip. ON by default for every scanner (the operator, 2026-11-22: "завжди однакова"); pass `iconMode={false}` to get the words back.
 * Option keys are unique across the five pairs, so one table covers all of them.
 *
 * The tooltips say what the option does in GENERAL; a scanner for which an option is inert or
 * different overrides it with `iconTitles` (OPG Reversal does, for ACTIVE/PASSIVE).
 */
const PAIR_ICONS: Record<string, { icon: React.ReactNode; title: string }> = {
  Active: {
    icon: (
      <svg {...PAIR_SVG}><path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" /></svg>
    ),
    title:
      "ACTIVE — a position is closed at the live market: the exit is marked at the prices actually there when the exit minute arrives.",
  },
  Passive: {
    icon: (
      <svg {...PAIR_SVG}><path d="M6 2h12M6 22h12M7 2v4l5 6-5 6v4M17 2v4l-5 6 5 6v4" /></svg>
    ),
    title:
      "PASSIVE — a position waits to be closed rather than crossing the spread: where the strategy supports it, the exit is marked against the opening gap instead of live prices.",
  },
  Hedged: {
    icon: (
      <svg {...PAIR_SVG}><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></svg>
    ),
    title:
      "HEDGED — the P&L a row reports includes the benchmark hedge leg (stock leg + opposite-side benchmark leg).",
  },
  RawOnly: {
    icon: (
      <svg {...PAIR_SVG}><circle cx="12" cy="12" r="5" /></svg>
    ),
    title:
      "RAWONLY — the P&L a row reports is the stock leg alone, with no benchmark hedge.",
  },
  LastPrint: {
    icon: (
      <svg {...PAIR_SVG}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.2" /></svg>
    ),
    title:
      "PRINT — prices are the last trade print (the tape's last-print move vs the last close).",
  },
  BidAsk: {
    icon: (
      <svg {...PAIR_SVG}><path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16" /></svg>
    ),
    title:
      "BIDASK — prices are the side-appropriate quote: the bid for a long-side mark, the ask for a short-side mark, instead of the last print.",
  },
  Notional: {
    icon: (
      <svg {...PAIR_SVG}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
    ),
    title:
      "USD — SIZE is a flat dollar notional per position (e.g. 1000 = $1,000 each).",
  },
  Tier: {
    icon: (
      <svg {...PAIR_SVG}><path d="m12 2 10 5-10 5L2 7l10-5ZM2 17l10 5 10-5M2 12l10 5 10-5" /></svg>
    ),
    title:
      "TIER — SIZE is a multiplier of each ticker's own size tier (tier basis points x SIZE), so liquid and thin names get different dollar sizes.",
  },
  Diluted: {
    icon: (
      <svg {...PAIR_SVG}><path d="M4 20v-4h4v4H4ZM10 20v-8h4v8h-4ZM16 20V6h4v14h-4Z" /></svg>
    ),
    title:
      "DILUTED — a position may scale in: further tranches are added in rungs (STEP apart, up to MAXADD, DELAY between them).",
  },
  Undiluted: {
    icon: (
      <svg {...PAIR_SVG}><rect x="9" y="6" width="6" height="14" rx="1" /></svg>
    ),
    title:
      "UNDILUTED — a single entry per position: no adds, no ladder.",
  },
};

/**
 * A two-option toggle pair (ACTIVE/PASSIVE, HEDGED/RAWONLY, PRINT/BIDASK, USD/TIER,
 * UNDILUTED/DILUTED): whichever side is active shows its full label and a fixed colour by
 * POSITION, not by identity — first option active = gold, second = silver, regardless of theme.
 * The inactive side collapses to its first two letters. Text colour is left alone (twotone-gold/
 * twotone-silver only touch background/border/shadow) — only the fill changes on toggle.
 *
 * With `iconMode` both sides are icons (see PAIR_ICONS): the active one keeps the same gold/silver
 * fill, the inactive one stays muted, and the tooltip carries the meaning. `titleSuffix` is appended
 * to every tooltip of the pair - the "backtest only" note the group wrapper used to carry on its own,
 * which a tooltip on the button itself would otherwise hide.
 */
function TwoTonePairButtons<T extends string>({
  options,
  active,
  onSelect,
  disabled = false,
  iconMode = false,
  iconTitles,
  titleSuffix,
}: {
  options: readonly [{ key: T; label: string }, { key: T; label: string }];
  active: T;
  onSelect: (key: T) => void;
  disabled?: boolean;
  iconMode?: boolean;
  iconTitles?: Partial<Record<string, string>>;
  titleSuffix?: string;
}) {
  return (
    <>
      {options.map((m, i) => {
        const isActive = active === m.key;
        const meta = iconMode ? PAIR_ICONS[m.key] : undefined;
        if (meta) {
          const base = iconTitles?.[m.key] ?? meta.title;
          return (
            <button
              key={m.key}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(m.key)}
              aria-pressed={isActive}
              aria-label={m.label}
              title={titleSuffix ? `${base}\n\n${titleSuffix}` : base}
              className={clsx(
                "inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg transition-all border disabled:opacity-40 disabled:cursor-not-allowed",
                isActive
                  ? clsx(i === 0 ? "twotone-gold" : "twotone-silver", "text-zinc-100")
                  : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
              )}
            >
              {meta.icon}
            </button>
          );
        }
        return (
          <button
            key={m.key}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(m.key)}
            className={clsx(
              "px-2 py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition-all border disabled:opacity-40 disabled:cursor-not-allowed",
              isActive
                ? i === 0
                  ? "twotone-gold"
                  : "twotone-silver"
                : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
            )}
          >
            {isActive ? m.label : m.label.slice(0, 2)}
          </button>
        );
      })}
    </>
  );
}

/**
 * The execution-settings card (the `order-2` row): sizing, dilution, close mode,
 * P&L and price mode, min hold, the stream start/cutoff steppers and the two log
 * downloads. Identical for every strategy.
 */
/**
 * SAVE mode (Arbitrage only): the operator's own hourly maintenance switch on the bridge. See
 * SaveModeButton's own doc comment for the mechanism. The direction hedge this used to sit next to
 * (BALANCE/HEDGED/RATIO/GAP) moved to Caesar, 2026-11-05 — see
 * components/caesar/useSegmentDirectionBalance.ts.
 */
export type SaveModeControl = {
  enabled: boolean;
  onToggle: () => void;
};

export type ExecutionSettingsPanelProps = {
  /** Hours dictated by the strategy's selected window; the three time fields show them and lock. */
  lockedTimes?: { start: string; entryStop: string; cutoff: string };
  /** What the bridge holds for this strategy's scheduled START; shown beside the START stepper. */
  scheduledStart?: ScheduledStartStatus | null;
  /**
   * What the engine is ACTUALLY enforcing for START/ENTRY STOP/CUTOFF right now — may disagree
   * with the steppers below the moment Caesar owns this strategy (see that hook's own doc
   * comment). Undefined/null: nothing fetched yet, or this strategy has no such endpoint — the
   * steppers then show only what they always did, with no divergence marker.
   */
  effectiveStreamRules?: EffectiveStreamRules | null;
  /** Bridge strategy id ("stream.arbitrage", "stream.pairflux") — required for the START/ENTRY
   *  STOP/CUTOFF steppers to also push into Caesar's own assignment window while it owns the clock
   *  (effectiveStreamRules.caesarOwnsClock). Omit for a strategy with no such push endpoint; the
   *  steppers still save standalone as before, just never attempt the extra push. */
  caesarStrategyId?: string;
  filters: ScannerFilterBag;
  tab: TabKey;
  isStreamOnlyShell: boolean;
  applyDilutionMode: (mode: PaperArbDilutionMode) => void;
  applyDilutionStep: (value: number) => void;
  applyMaxAdds: (value: number) => void;
  applyAddDelayMinutes: (value: number) => void;
  effectiveStreamAutomationConfig: StreamAutomationConfig;
  onStreamAutomationConfigChange?: (patch: Partial<StreamAutomationConfig>) => void;
  streamFilterPassLogCount: number;
  filteredEpisodes: unknown[];
  downloadEpisodesLog: () => void;
  downloadStreamFilterPassLog: () => void;
  /**
   * Arbitrage only: PRINT/BIDASK also drives the live stream (deviation field + entry keys), not
   * just the backtest, so its group must stay fully lit on the stream shell instead of dimming with
   * the other three (still backtest-only) pairs. False for every other strategy.
   */
  priceModeAffectsLive?: boolean;
  /**
   * Draw the five two-option pairs (ACTIVE/PASSIVE, HEDGED/RAWONLY, PRINT/BIDASK, USD/TIER, DILUTED/
   * UNDILUTED) as icons with tooltips instead of words. Off by default, so every scanner that has not
   * asked keeps its look. See PAIR_ICONS.
   */
  iconMode?: boolean;
  /** Per-option tooltip overrides (keyed by the option's key, e.g. "Active") for a scanner where the
   *  general wording is wrong - say, an option that is inert for that strategy. */
  iconTitles?: Partial<Record<string, string>>;
  /**
   * PullBack only (for now): the glyph of the unit its threshold strip is currently set to - "%",
   * "σ", "α", "γ", "τ", "λ". PullBack's add STEP is scaled server-side by the same
   * per-ticker number as its entry floor, so "0.5" in this box means half a sigma, not half a
   * percentage point, and the box has to say which. Left undefined by every other strategy, whose
   * step is flat percentage points - then the control renders exactly as before.
   */
  dilutionStepUnitLabel?: string;
  /**
   * False for a strategy with no add/dilution ladder at all (SPREADOMETR's blind one-shot basket —
   * it never scales into anything, so DILUTED/UNDILUTED and its three steppers describe a mechanism
   * that does not exist for it). Greys the whole group out unconditionally, not just by mode, unlike
   * the per-field `dilutionMode !== "Diluted"` disable every other strategy already has. Defaults to
   * true so every existing caller renders exactly as before.
   */
  dilutionSupported?: boolean;
  /**
   * Strategy-specific controls, rendered right after the LOG download button and BEFORE
   * START/ENTRY STOP/CUTOFF — those three stay the row's own rightmost edge regardless of what
   * this slot holds (the operator's own instruction, 2026-11-01: time pickers belong on the right).
   * A plain slot (SPREADOMETER's own PERIOD/MAX BPUSED inputs), so a shared panel never has to know
   * about a concept only one strategy has.
   */
  extraControls?: React.ReactNode;
  /**
   * PairFlux only: size the partner leg by |beta| instead of matching the ticker leg. Changes the
   * replayed P&L alone. Omitted by every other strategy, which then renders exactly as before.
   */
  betaSizing?: { enabled: boolean; onToggle: () => void };
  /** PairFlux live: resend a pair leg that did not fill, then QQQ in its place. */
  legGuard?: { enabled: boolean; onToggle: () => void };
  /** PairFlux live: Ctrl+Q every 10 NY minutes to cancel resting orders nobody needs. */
  cancelCycle?: { enabled: boolean; onToggle: () => void };
  /** PairFlux live: a ticker sits in at most one open pair. */
  onePair?: { enabled: boolean; onToggle: () => void };
  /** PairFlux live: a ticker held on one side is not opened on the other side by another pair. */
  oneSide?: { enabled: boolean; onToggle: () => void };
  /** PairFlux: measure the deviation from the pair's published standard position (alpha_ols) instead of from zero. */
  centre?: { enabled: boolean; onToggle: () => void };
};

/**
 * One HH:MM control: two spinner inputs (hour, minute) in a single h-7 pill, no caption - the
 * meaning lives in the pill's own title and the colour (START mint, ENTRY yellow, CUTOFF coral).
 * Same arrow-column pattern as every other spinner here (hover/focus only, flush right).
 */
function TimePill({
  title, ariaLabel, color, value, fallbackHour, onChange, effectiveMinutes, caesarOwnsClock, locked,
}: {
  title: string;
  ariaLabel: string;
  color: string;
  value: string;
  fallbackHour: string;
  onChange: (next: string) => void;
  /**
   * What the engine is ACTUALLY enforcing for this field right now, in minute-of-day — undefined/
   * null when unknown (no fetch yet, or this strategy has none). Differs from the typed value only
   * when the bridge's own saved copy has not caught up with an edit yet (2026-10-26, the
   * operator's own report — see useEffectiveStreamRules' own doc comment). Caesar reads START/
   * ENTRY STOP/CUTOFF off these SAME fields rather than substituting its own numbers (2026-10-29,
   * the operator's own correction — ArbitrageLiveParamsService.ToStreamRules' own "CAESAR OWNS THE
   * STRATEGY, NOT THE CLOCK" comment), so a Caesar assignment on its own no longer causes a
   * divergence here. Shown as a small marker rather than replacing the editable value: the typed
   * value is still what gets SAVED, this is only ever a truth-telling overlay on top of it.
   */
  effectiveMinutes?: number | null;
  /** True iff Caesar currently has this strategy actively assigned to a segment — changes only the
   *  marker's own wording (it still reads these same fields, not different ones of its own), never
   *  whether the marker shows. */
  caesarOwnsClock?: boolean;
  /** The time is set by the selected window: shown grey, not editable. */
  locked?: boolean;
}) {
  const [hRaw, mRaw] = value.split(":");
  const h = hRaw ?? fallbackHour;
  const m = mRaw ?? "00";
  const setH = (n: number) => onChange(`${String(Math.max(0, Math.min(23, n))).padStart(2, "0")}:${m}`);
  const setM = (n: number) => onChange(`${h}:${String(Math.max(0, Math.min(59, n))).padStart(2, "0")}`);
  const inputClass = "center-spin w-full h-8 bg-transparent border-0 !pl-0.5 !pr-4 text-[10px] font-mono font-bold tabular-nums text-center placeholder-zinc-700 focus:outline-none focus:bg-black/10 transition-all";
  const arrowsClass = "absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity";
  const upClass = "flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors";
  const downClass = "flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors";
  const hNum = Number(h);
  const mNum = Number(m);

  const typedMinutes = hNum * 60 + mNum;
  const effClock = typeof effectiveMinutes === "number"
    ? { h: Math.floor((((effectiveMinutes % 1440) + 1440) % 1440) / 60), m: (((effectiveMinutes % 1440) + 1440) % 1440) % 60 }
    : null;
  const diverges = !locked && effClock !== null && effectiveMinutes !== typedMinutes;

  return (
    <div className={clsx("relative flex h-7 items-center gap-0.5 pl-2 pr-0 rounded-lg bg-black/45", locked && "opacity-50")} title={locked ? "Set by the selected window — pick another window to edit." : title}>
      {diverges && effClock && (
        <div
          className="absolute -top-1.5 -right-1 z-10 flex h-3 w-3 items-center justify-center rounded-full bg-amber-500 text-[7px] font-bold text-black"
          title={
            `The bridge has ${String(effClock.h).padStart(2, "0")}:${String(effClock.m).padStart(2, "0")} SAVED for this — this stepper just has not caught up with it (an edit from another tab/session, or one that has not round-tripped yet). Editing here overwrites it.${
              caesarOwnsClock
                ? " Caesar currently has this strategy assigned and running, but reads START/ENTRY STOP/CUTOFF from these same fields — it is not substituting its own numbers (2026-10-29)."
                : ""
            }`
          }
        >
          !
        </div>
      )}
      <div className="group relative h-8 w-8 overflow-hidden rounded-md">
        <input
          type="number" inputMode="numeric" min={0} max={23} step={1}
          value={hNum}
          onChange={(e) => setH(clampInt(e.target.value, 0))}
          aria-label={`${ariaLabel} hour`}
          className={inputClass}
          disabled={locked}
          style={{ color: locked ? "#a1a1aa" : color }}
        />
        <div className={clsx(arrowsClass, locked && "hidden")}>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setH(hNum + 1)} className={upClass} aria-label={`Increase ${ariaLabel} hour`}>▲</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setH(hNum - 1)} className={downClass} aria-label={`Decrease ${ariaLabel} hour`}>▼</button>
        </div>
      </div>
      <span className="text-[10px] font-mono text-zinc-500 select-none">:</span>
      <div className="group relative h-8 w-8 overflow-hidden rounded-md">
        <input
          type="number" inputMode="numeric" min={0} max={59} step={5}
          value={mNum}
          onChange={(e) => setM(clampInt(e.target.value, 0))}
          aria-label={`${ariaLabel} minute`}
          className={inputClass}
          disabled={locked}
          style={{ color: locked ? "#a1a1aa" : color }}
        />
        <div className={clsx(arrowsClass, locked && "hidden")}>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setM(mNum + 5)} className={upClass} aria-label={`Increase ${ariaLabel} minute`}>▲</button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setM(mNum - 5)} className={downClass} aria-label={`Decrease ${ariaLabel} minute`}>▼</button>
        </div>
      </div>
    </div>
  );
}

/** "in 3h 12m" / "in 42m" from an ISO instant; empty when it is not in the future. */
function untilLabel(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `in ${h}h ${String(m).padStart(2, "0")}m` : `in ${m}m`;
}

function scheduledStartTitle(status: ScheduledStartStatus | null | undefined): string {
  const base =
    "SCHEDULED START. The bridge starts this strategy at START (New York time) even if this tab is closed, asleep or reloaded, and even if the bridge itself was restarted meanwhile: the schedule is saved on disk. If the bridge was down through START it still starts as soon as it is back, as long as the START..CUTOFF session is still running; if the whole session is over it does not start and says \"missed\".";
  if (!status) return base;
  const armed = status.armedAtUtc
    ? `\n\nArmed: starts ${new Date(status.armedAtUtc).toLocaleString()} (${status.startNyTime ?? "START"} NY).`
    : "\n\nNothing armed (the strategy is stopped, or already inside its START..CUTOFF session).";
  const last = status.lastOutcome
    ? `\nLast scheduled start: ${status.lastOutcome}${status.lastAtUtc ? ` at ${new Date(status.lastAtUtc).toLocaleString()}` : ""}.`
    : "";
  return base + armed + last;
}

/**
 * SAVE, in the Arbitrage header row (ARBFadeScanner). Every hour on the bridge: Ctrl+Q cancels any
 * limit still unfilled (real for PRINT mode's limit entries, a no-op the rest of the time — sent
 * anyway since the switch does not know which mode is live), then any position still awaiting its
 * fill is forgotten so the ordinary entry path re-sends it next tick if it is still signalling.
 *
 * The direction hedge this used to sit next to (BALANCE/HEDGED/RATIO/GAP) moved to Caesar's own
 * control bar, 2026-11-05 — SAVE was always independent of it (never touched QQQ or a threshold) and
 * is unaffected by the move. Caesar-aware on the bridge — Ctrl+Q is global, so the hourly cycle
 * stands itself down for the hour whenever another strategy is also running, rather than cancel its
 * orders too.
 */
const SAVE_MODE_TITLE =
  "SAVE MODE. Every hour, at a RANDOM minute 1-5 past the hour, a new draw every hour (e.g. 01:03, 02:05, 03:03 - never the bare :00): Ctrl+Q cancels any limit order still unfilled, then any position still awaiting its fill is forgotten so it is re-sent if still signalling. Stands down for the hour if another strategy is also running, since Ctrl+Q is global.";

export function SaveModeButton({ saveMode }: { saveMode: SaveModeControl }) {
  return (
    <div className="flex h-7 items-center gap-0.5 rounded-lg bg-black/45" title={SAVE_MODE_TITLE}>
      <button
        type="button"
        aria-pressed={saveMode.enabled}
        onClick={saveMode.onToggle}
        className={clsx(
          "px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition-all border",
          saveMode.enabled
            ? "accent-soft"
            : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
        )}
      >
        SAVE
      </button>
    </div>
  );
}

export default function ExecutionSettingsPanel({
  lockedTimes,
  scheduledStart,
  effectiveStreamRules,
  caesarStrategyId,
  filters,
  tab,
  isStreamOnlyShell,
  applyDilutionMode,
  applyDilutionStep,
  applyMaxAdds,
  applyAddDelayMinutes,
  effectiveStreamAutomationConfig,
  onStreamAutomationConfigChange,
  streamFilterPassLogCount,
  filteredEpisodes,
  downloadEpisodesLog,
  downloadStreamFilterPassLog,
  priceModeAffectsLive = false,
  iconMode = true,
  iconTitles,
  dilutionStepUnitLabel,
  dilutionSupported = true,
  extraControls,
  betaSizing,
  legGuard,
  cancelCycle,
  onePair,
  oneSide,
  centre,
}: ExecutionSettingsPanelProps) {
  const {
    addDelayMinutes,
    closeMode,
    dilutionMode,
    dilutionStep,
    maxAdds,
    minHoldCandles,
    pnlMode,
    preStartTime,
    priceMode,
    setCloseMode,
    setEntryStopTime,
    setMinHoldCandles,
    setPnlMode,
    setPreStartTime,
    setPriceMode,
    setSizeValue,
    setSizingMode,
    setStartCutoffTime,
    sizeValue,
    sizingMode,
    startCutoffTime,
  } = filters;

  // What is being typed into STEP, until the field loses focus.
  const [stepDraft, setStepDraft] = React.useState<string | null>(null);

  // ENTRY defaults to CUTOFF when unset — that is the original single-time behaviour, and it keeps
  // the field showing a real value instead of a blank the user has to guess at.
  const entryStopValue = effectiveStreamAutomationConfig.entryStopTime || startCutoffTime;

  // Strategy-level lock (see dilutionSupported's own doc comment), not the per-field one below —
  // this one never lifts just because DILUTED happens to be selected.
  const dilutionFieldsDisabled = !dilutionSupported || dilutionMode !== "Diluted";

  // The wrapper is back, in the IDLE badge's own surface (rounded border-white/10 bg-white/5) instead of the dark
  // GlassCard it had (the operator's own instruction, 2026-11-22: "обгортку як на фоні 2"). p-0.5 around the h-7
  // groups, rounded-xl, so it is the same 34px strip as every other toolbar row.
  return (
<div className="order-2 rounded-xl border border-white/10 bg-white/5 p-0.5">
  <div className="flex flex-wrap items-center gap-3">
    <div className="flex h-7 items-center gap-0.5 rounded-lg bg-black/45">
      <TwoTonePairButtons
        options={[
          { key: "Active", label: "ACTIVE" },
          { key: "Passive", label: "PASSIVE" },
        ] as const}
        active={closeMode}
        onSelect={(key) => setCloseMode(key as PaperArbCloseMode)}
        iconMode={iconMode}
        iconTitles={iconTitles}
      />
    </div>

    <div className={backtestOnlyGroupClass(isStreamOnlyShell, "gap-0.5")} title={BACKTEST_ONLY_TITLE}>
      <TwoTonePairButtons
        options={[
          { key: "Hedged", label: "HEDGED" },
          { key: "RawOnly", label: "RAWONLY" },
        ] as const}
        active={pnlMode}
        onSelect={(key) => setPnlMode(key as PaperArbPnlMode)}
        iconMode={iconMode}
        iconTitles={iconTitles}
        titleSuffix={BACKTEST_ONLY_TITLE}
      />
    </div>

    <div
      className={backtestOnlyGroupClass(isStreamOnlyShell && !priceModeAffectsLive, "gap-0.5")}
      title={priceModeAffectsLive ? PRICE_MODE_LIVE_TITLE : BACKTEST_ONLY_TITLE}
    >
      <TwoTonePairButtons
        options={[
          { key: "LastPrint", label: "PRINT" },
          { key: "BidAsk", label: "BIDASK" },
        ] as const}
        active={priceMode}
        onSelect={(key) => setPriceMode(key as PaperArbPriceMode)}
        iconMode={iconMode}
        iconTitles={iconTitles}
        titleSuffix={priceModeAffectsLive ? PRICE_MODE_LIVE_TITLE : BACKTEST_ONLY_TITLE}
      />
    </div>

    <div className={backtestOnlyGroupClass(isStreamOnlyShell && !betaSizing, "gap-0.5")} title={betaSizing ? DOLLAR_LIVE_TITLE : BACKTEST_ONLY_TITLE}>
      <TwoTonePairButtons
        options={[
          { key: "Notional", label: "USD" },
          { key: "Tier", label: "TIER" },
        ] as const}
        active={sizingMode}
        onSelect={(key) => {
          const nextMode = key as PaperArbSizingMode;
          setSizingMode(nextMode);
          setSizeValue((current) =>
            nextMode === "Tier"
              ? 1
              : normalizeScannerSizeValue(nextMode, current)
          );
        }}
        iconMode={iconMode}
        iconTitles={iconTitles}
        titleSuffix={betaSizing ? DOLLAR_LIVE_TITLE : BACKTEST_ONLY_TITLE}
      />
    </div>

    <div
      className={backtestOnlyGroupClass(isStreamOnlyShell && !(betaSizing && sizingMode === "Notional"), "pl-3 pr-0")}
      title={betaSizing ? (sizingMode === "Notional" ? DOLLAR_LIVE_TITLE : TIER_LIVE_TITLE) : BACKTEST_ONLY_TITLE}
    >
      <span className="flex h-7 items-center text-[10px] font-mono text-zinc-500 uppercase tracking-wide">
        {sizingMode === "Notional" ? "SIZE" : "TIERS"}
      </span>
      <div className="group relative h-7 w-14 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="numeric"
          min={sizingMode === "Tier" ? 1 : 1000}
          step={sizingMode === "Tier" ? 1 : 1000}
          value={formatScannerSizeValue(sizingMode, sizeValue)}
          onChange={(e) => setSizeValue(normalizeScannerSizeValue(sizingMode, Number(e.target.value)))}
          className={clsx("center-spin h-7 w-full bg-transparent border-0 !pl-2 !pr-4 text-[10px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none transition-all", "accent-text")}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setSizeValue((v) => stepScannerSizeValue(sizingMode, v, 1))}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label={sizingMode === "Tier" ? "Increase tier count" : "Increase size"}
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setSizeValue((v) => stepScannerSizeValue(sizingMode, v, -1))}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label={sizingMode === "Tier" ? "Decrease tier count" : "Decrease size"}
          >
            ▼
          </button>
        </div>
      </div>
    </div>

    {betaSizing && (
      // LIVE, not backtest-only: on the PairFlux stream this switch sends the legs through the order pop-up
      // with an explicit dollar size (see BETA_LIVE_TITLE), so it must not dim with the rest of the group.
      <div className={backtestOnlyGroupClass(false)}>
        <button
          type="button"
          aria-pressed={betaSizing.enabled}
          onClick={betaSizing.onToggle}
          title={
            "BETA SIZE — how the replayed P&L sizes the two legs.\n" +
            "Off: both legs get SIZE.\nOn: the ticker gets SIZE, the partner gets SIZE x |beta| " +
            "(same side as the ticker when beta is negative).\n\n" + BETA_LIVE_TITLE
          }
          className={clsx(
            "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[12px] font-mono font-bold leading-none transition-all",
            betaSizing.enabled
              ? "twotone-gold text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
          )}
        >
          β
        </button>
      </div>
    )}

    {legGuard && (
      <div className="flex h-7 items-center gap-0.5 rounded-lg bg-black/45">
        <button
          type="button"
          aria-pressed={legGuard.enabled}
          onClick={legGuard.onToggle}
          title={
            "LEG GUARD (live) — checks that BOTH legs of a pair were filled.\n" +
            "A leg missing from the account after 60s while its partner is held is sent again; " +
            "if it is still missing 60s later, QQQ is sent in its direction instead, " +
            "and unwound once the pair is flat (or the real leg fills late).\n" +
            "EXITS too: an exit that was sent while the leg is still held 60s later and the exit condition " +
            "still holds is sent again (up to 3 times)."
          }
          className={clsx(
            "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[10px] font-mono font-bold uppercase leading-none transition-all",
            legGuard.enabled
              ? "twotone-gold text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
          )}
        >
          LEGS
        </button>
      </div>
    )}

    {cancelCycle && (
      <div className="flex h-7 items-center gap-0.5 rounded-lg bg-black/45">
        <button
          type="button"
          aria-pressed={cancelCycle.enabled}
          onClick={cancelCycle.onToggle}
          title={
            "CANCEL 10M (live) — presses Ctrl+Q every 10 minutes (NY :00, :10, :20 ...) " +
            "to cancel resting orders that are no longer needed, while PairFlux is dispatching and entries are allowed.\n" +
            "Ctrl+Q is global: it cancels every resting order in TradingApp, not only PairFlux's."
          }
          className={clsx(
            "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[10px] font-mono font-bold uppercase leading-none transition-all",
            cancelCycle.enabled
              ? "twotone-gold text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
          )}
        >
          ⌫10
        </button>
      </div>
    )}

    {onePair && (
      <div className="flex h-7 items-center gap-0.5 rounded-lg bg-black/45">
        <button
          type="button"
          aria-pressed={onePair.enabled}
          onClick={onePair.onToggle}
          title={
            "1 PAIR (live) — a ticker sits in at most ONE open pair.\n" +
            "A ticker already held in another pair does not open a second one; when two new pairs share a ticker " +
            "the stronger signal wins, and a pair is taken whole or not at all.\n" +
            "Off: a ticker may leg several pairs at once (RAM-VGT and RAM-XLK together)."
          }
          className={clsx(
            "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[10px] font-mono font-bold uppercase leading-none transition-all",
            onePair.enabled
              ? "twotone-gold text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
          )}
        >
          1P
        </button>
      </div>
    )}

    {oneSide && (
      <div className={clsx("flex h-7 items-center gap-0.5 rounded-lg bg-black/45", onePair?.enabled && "opacity-40")}>
        <button
          type="button"
          aria-pressed={oneSide.enabled}
          // 1P already keeps a ticker in one pair (so on one side): 1S adds nothing while 1P is on.
          disabled={!!onePair?.enabled}
          onClick={oneSide.onToggle}
          title={
            (onePair?.enabled ? "Inactive: 1P is on and already keeps every ticker in one pair, so 1S adds nothing. Switch 1P off to use it.\n\n" : "") +
            "1 SIDE (live) — a ticker sits on ONE side only.\n" +
            "A ticker already held Short does not get bought by another pair (and the other way round): the account would net the two legs into one position that cannot be exited apart.\n" +
            "When two new pairs want opposite sides of one ticker in the same minute, the stronger signal enters and the weaker waits.\n" +
            "Off: opposite legs on one ticker are allowed."
          }
          className={clsx(
            "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[10px] font-mono font-bold uppercase leading-none transition-all",
            onePair?.enabled && "cursor-not-allowed",
            oneSide.enabled
              ? "twotone-gold text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
          )}
        >
          1S
        </button>
      </div>
    )}

    {centre && (
      <div className="flex h-7 items-center gap-0.5 rounded-lg bg-black/45">
        <button
          type="button"
          aria-pressed={centre.enabled}
          onClick={centre.onToggle}
          title={
            "CENTRE - the pair's STANDARD POSITION.\n" +
            "On: the deviation is measured from where the pair normally sits (the notebook's alpha_ols for the class and 9/6/3-month window), the same offset the ratings were built on.\n" +
            "Off: measured from zero (beta only), as before. Compare both on the same days."
          }
          className={clsx(
            "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[10px] font-mono font-bold uppercase leading-none transition-all",
            centre.enabled
              ? "twotone-gold text-zinc-100"
              : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
          )}
        >
          <svg {...PAIR_SVG} aria-label="Standard position (centre)">
            <circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="1.5" />
            <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
          </svg>
        </button>
      </div>
    )}

    <div
      className={clsx("flex h-7 items-center gap-0.5 rounded-lg bg-black/45", !dilutionSupported && "opacity-50")}
      title={dilutionSupported ? undefined : DILUTION_UNSUPPORTED_TITLE}
    >
      <TwoTonePairButtons
        options={[
          { key: "Diluted", label: "DILUTED" },
          { key: "Undiluted", label: "UNDILUTED" },
        ] as const}
        active={dilutionMode}
        onSelect={(key) => applyDilutionMode(key as PaperArbDilutionMode)}
        disabled={!dilutionSupported}
        iconMode={iconMode}
        iconTitles={iconTitles}
        titleSuffix={dilutionSupported ? undefined : DILUTION_UNSUPPORTED_TITLE}
      />
    </div>


    <div
      className={clsx("flex h-7 items-center justify-center px-1 rounded-lg bg-black/45", !dilutionSupported && "opacity-50")}
      title={!dilutionSupported
        ? DILUTION_UNSUPPORTED_TITLE
        : dilutionStepUnitLabel
          ? `STEP — how far apart each add rung sits, in ${dilutionStepUnitLabel} — the unit the threshold strip is set to. Resolved per ticker server-side, exactly like the entry floor.`
          : "STEP — how far apart each add rung sits, in the dilution ladder's own unit."}
    >
      {dilutionStepUnitLabel ? (
        <span className="pl-1.5 pr-0.5 text-[10px] font-mono font-bold leading-none text-amber-300/60" style={{ textTransform: "none" }}>
          {dilutionStepUnitLabel}
        </span>
      ) : null}
      <div className="group relative h-7 w-14 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="decimal"
          min={0.1}
          step={0.1}
          value={stepDraft ?? formatDilutionStepValue(dilutionStep)}
          // The typed text is kept while the field has focus: applying every keystroke turned "0." into the
          // 0.3 fallback, so a decimal could not be typed at all.
          onChange={(e) => {
            setStepDraft(e.target.value);
            const typed = Number(e.target.value);
            if (typed > 0) applyDilutionStep(typed);
          }}
          onBlur={() => setStepDraft(null)}
          disabled={dilutionFieldsDisabled}
          className={clsx(
            "center-spin h-7 w-full bg-transparent border-0 !pl-2 !pr-4 text-[10px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none transition-all disabled:opacity-40",
            "text-amber-300"
          )}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { setStepDraft(null); applyDilutionStep(stepDilutionStepValue(dilutionStep, 1)); }}
            disabled={dilutionFieldsDisabled}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
            aria-label="Increase dilution step"
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { setStepDraft(null); applyDilutionStep(stepDilutionStepValue(dilutionStep, -1)); }}
            disabled={dilutionFieldsDisabled}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
            aria-label="Decrease dilution step"
          >
            ▼
          </button>
        </div>
      </div>
    </div>

    <div className="flex h-7 items-center justify-center px-1 rounded-lg bg-black/45" title="MAXADD — the most adds a single position may take before the ladder stops.">
      <div className="group relative h-7 w-14 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={9}
          step={1}
          value={maxAdds}
          onChange={(e) => applyMaxAdds(Number(e.target.value))}
          disabled={dilutionFieldsDisabled}
          className={clsx(
            "center-spin h-7 w-full bg-transparent border-0 !pl-2 !pr-4 text-[10px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none transition-all disabled:opacity-40",
            "text-sky-300"
          )}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyMaxAdds(maxAdds + 1)}
            disabled={dilutionFieldsDisabled}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
            aria-label="Increase max additions"
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyMaxAdds(maxAdds - 1)}
            disabled={dilutionFieldsDisabled}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
            aria-label="Decrease max additions"
          >
            ▼
          </button>
        </div>
      </div>
    </div>

    <div className="flex h-7 items-center justify-center px-1 rounded-lg bg-black/45" title="DELAY — minutes to wait after a rung qualifies before the add is actually sent.">
      <div className="group relative h-7 w-14 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={60}
          step={1}
          value={addDelayMinutes}
          onChange={(e) => applyAddDelayMinutes(Number(e.target.value))}
          disabled={dilutionFieldsDisabled}
          className={clsx(
            "center-spin h-7 w-full bg-transparent border-0 !pl-2 !pr-4 text-[10px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none transition-all disabled:opacity-40",
            "text-violet-300"
          )}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyAddDelayMinutes(addDelayMinutes + 1)}
            disabled={dilutionFieldsDisabled}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
            aria-label="Increase add delay minutes"
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyAddDelayMinutes(addDelayMinutes - 1)}
            disabled={dilutionFieldsDisabled}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-40"
            aria-label="Decrease add delay minutes"
          >
            ▼
          </button>
        </div>
      </div>
    </div>

    <div
      className="flex h-7 items-center gap-1 pl-2 pr-0 rounded-lg bg-black/45"
      title="MINHOLD — скільки хвилин поспіль умова має триматись, щоб їй повірили. Одне й те саме число гейтить ВХІД (підтвердження розходження) і ВИХІД (підтвердження збіжності). 0 і 1 означають одне: підтверджено на самому барі, без очікування."
    >
      <span className="flex h-8 items-center text-[10px] font-mono text-zinc-500 uppercase tracking-wide">MINHOLD</span>
      <div className="group relative h-8 w-11 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={180}
          step={1}
          value={minHoldCandles}
          onChange={(e) => setMinHoldCandles(Math.max(0, Math.min(180, clampInt(e.target.value, 0))))}
          className={clsx("center-spin w-full h-8 bg-transparent border-0 !pl-1 !pr-4 text-[11px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none focus:bg-black/10 transition-all active:scale-[0.99]", "accent-text")}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setMinHoldCandles((v) => Math.max(0, Math.min(180, Math.trunc(v + 1))))}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Increase min hold"
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setMinHoldCandles((v) => Math.max(0, Math.min(180, Math.trunc(v - 1))))}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Decrease min hold"
          >
            ▼
          </button>
        </div>
      </div>
    </div>

    <div className="flex h-7 items-center gap-1 pl-2 pr-0 rounded-lg bg-black/45">
      <span className="flex h-8 items-center text-[10px] font-mono text-zinc-500 uppercase tracking-wide">DELAY</span>
      <div className="group relative h-8 w-11 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={600}
          step={1}
          value={effectiveStreamAutomationConfig.queueDelayMinSeconds}
          onChange={(e) => {
            const nextMin = Math.max(0, Math.min(600, clampInt(e.target.value, 0)));
            const nextMax = Math.max(nextMin, effectiveStreamAutomationConfig.queueDelayMaxSeconds);
            onStreamAutomationConfigChange?.({
              queueDelayMinSeconds: nextMin,
              queueDelayMaxSeconds: nextMax,
            });
          }}
          className={clsx("center-spin w-full h-8 bg-transparent border-0 !pl-1 !pr-4 text-[11px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none focus:bg-black/10 transition-all active:scale-[0.99]", "accent-text")}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const nextMin = Math.max(0, Math.min(600, Math.trunc(effectiveStreamAutomationConfig.queueDelayMinSeconds + 1)));
              const nextMax = Math.max(nextMin, effectiveStreamAutomationConfig.queueDelayMaxSeconds);
              onStreamAutomationConfigChange?.({
                queueDelayMinSeconds: nextMin,
                queueDelayMaxSeconds: nextMax,
              });
            }}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Increase delay min seconds"
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const nextMin = Math.max(0, Math.min(600, Math.trunc(effectiveStreamAutomationConfig.queueDelayMinSeconds - 1)));
              onStreamAutomationConfigChange?.({
                queueDelayMinSeconds: nextMin,
                queueDelayMaxSeconds: Math.max(nextMin, effectiveStreamAutomationConfig.queueDelayMaxSeconds),
              });
            }}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Decrease delay min seconds"
          >
            ▼
          </button>
        </div>
      </div>
      <span className="flex h-7 items-center justify-center text-[10px] font-mono text-zinc-600">-</span>
      <div className="group relative h-8 w-11 overflow-hidden rounded-md">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={600}
          step={1}
          value={effectiveStreamAutomationConfig.queueDelayMaxSeconds}
          onChange={(e) => {
            const nextMax = Math.max(0, Math.min(600, clampInt(e.target.value, 0)));
            const nextMin = Math.min(effectiveStreamAutomationConfig.queueDelayMinSeconds, nextMax);
            onStreamAutomationConfigChange?.({
              queueDelayMinSeconds: nextMin,
              queueDelayMaxSeconds: nextMax,
            });
          }}
          className={clsx("center-spin w-full h-8 bg-transparent border-0 !pl-1 !pr-4 text-[11px] font-mono tabular-nums text-center placeholder-zinc-700 focus:outline-none focus:bg-black/10 transition-all active:scale-[0.99]", "accent-text")}
        />
        <div className="absolute right-0 top-0 bottom-0 w-4 border-l border-white/10 bg-transparent flex flex-col opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const nextMax = Math.max(0, Math.min(600, Math.trunc(effectiveStreamAutomationConfig.queueDelayMaxSeconds + 1)));
              onStreamAutomationConfigChange?.({
                queueDelayMaxSeconds: nextMax,
              });
            }}
            className="flex flex-1 items-center justify-center text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Increase delay max seconds"
          >
            ▲
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const nextMax = Math.max(0, Math.min(600, Math.trunc(effectiveStreamAutomationConfig.queueDelayMaxSeconds - 1)));
              const nextMin = Math.min(effectiveStreamAutomationConfig.queueDelayMinSeconds, nextMax);
              onStreamAutomationConfigChange?.({
                queueDelayMinSeconds: nextMin,
                queueDelayMaxSeconds: nextMax,
              });
            }}
            className="flex flex-1 items-center justify-center border-t border-white/5 text-[8px] leading-none text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Decrease delay max seconds"
          >
            ▼
          </button>
        </div>
      </div>
      <span className="flex h-8 items-center pr-2 text-[10px] font-mono text-zinc-500 uppercase tracking-wide">SEC</span>
    </div>

    {scheduledStart && (scheduledStart.armedAtUtc || scheduledStart.lastOutcome) && (
      <span
        className={clsx(
          "inline-flex h-7 items-center whitespace-nowrap text-[10px] font-mono font-bold uppercase leading-none",
          scheduledStart.armedAtUtc
            ? "text-amber-300/90"
            : scheduledStart.lastOutcome?.startsWith("missed")
              ? "text-rose-300/90"
              : "text-zinc-500",
        )}
        title={scheduledStartTitle(scheduledStart)}
      >
        {scheduledStart.armedAtUtc
          ? `armed ${untilLabel(scheduledStart.armedAtUtc)}`.trim()
          : scheduledStart.lastOutcome?.startsWith("missed")
            ? "start missed"
            : scheduledStart.lastOutcome?.startsWith("started")
              ? "started"
              : ""}
      </span>
    )}

    <div className="flex-1" />

    {tab === "episodes" && !isStreamOnlyShell && filteredEpisodes.length > 0 && (
      <button
        type="button"
        onClick={downloadEpisodesLog}
        className="flex h-7 items-center gap-1.5 px-2.5 rounded-lg bg-black/45 text-[10px] font-mono text-zinc-400 uppercase hover:text-white hover:bg-white/5 transition-all border border-transparent"
        title={`Download ${filteredEpisodes.length} episodes as JSONL`}
      >
        ↓ LOG
      </button>
    )}

    {extraControls}

    <TimePill
      title="START: position-taking begins at this time, for every class (classes only select ratings, they impose no time window of their own). START later than CUTOFF means an overnight session: start tonight, stop tomorrow morning."
      ariaLabel="start"
      locked={!!lockedTimes}
      color={SCANNER_MINT_HEX}
      value={lockedTimes?.start ?? preStartTime}
      fallbackHour="21"
      effectiveMinutes={effectiveStreamRules?.sessionStartMinutes}
      caesarOwnsClock={effectiveStreamRules?.caesarOwnsClock}
      onChange={(next) => {
        setPreStartTime(next);
        onStreamAutomationConfigChange?.({ preStartTime: next });
        if (caesarStrategyId && effectiveStreamRules?.caesarOwnsClock) {
          const minutes = hhmmToMinutes(next);
          if (minutes !== null) void pushCaesarAssignmentWindow("start", caesarStrategyId, minutes);
        }
      }}
    />

    <TimePill
      title="ENTRY STOP: after this time no NEW positions are taken (adds included). Open positions are NOT closed here: they keep closing on their own condition (ACTIVE exit) until CUTOFF. Left unset, entries stop at CUTOFF."
      ariaLabel="entry stop"
      locked={!!lockedTimes}
      color={IDENTITY_YELLOW_HEX}
      value={lockedTimes?.entryStop ?? entryStopValue}
      fallbackHour="09"
      effectiveMinutes={effectiveStreamRules?.entryStopMinutes}
      caesarOwnsClock={effectiveStreamRules?.caesarOwnsClock}
      onChange={(next) => {
        setEntryStopTime(next);
        onStreamAutomationConfigChange?.({ entryStopTime: next });
        if (caesarStrategyId && effectiveStreamRules?.caesarOwnsClock) {
          const minutes = hhmmToMinutes(next);
          if (minutes !== null) void pushCaesarAssignmentWindow("stop", caesarStrategyId, minutes);
        }
      }}
    />

    <TimePill
      title="CUTOFF: the deadline. Open positions keep being checked for their close condition until this time; whatever is still open then is print-closed. Also the ENTRY STOP whenever that is left unset; the scheduled start uses it to know when a session is over."
      ariaLabel="cutoff"
      locked={!!lockedTimes}
      color={SCANNER_CORAL_HEX}
      value={lockedTimes?.cutoff ?? startCutoffTime}
      fallbackHour="09"
      // entryStopMinutes is CUTOFF's own effective number ONLY while ENTRY STOP is left unset — the
      // backend's own fallback rule (ArbitrageLiveParamsService.ToStreamRules: "Entries stop at
      // entryStopTime when it is set, otherwise at the close time"), true whether or not Caesar
      // currently has this strategy assigned — Caesar reads this same fallback off these same
      // fields rather than substituting its own numbers (2026-10-29, the operator's own
      // correction). The moment ENTRY STOP carries its own value — a normal, documented standalone
      // setup, see ENTRY STOP's own tooltip ("set it earlier... to give the dispatch queue time to
      // flush") — entryStopMinutes reflects ENTRY STOP, not CUTOFF, and comparing CUTOFF against it
      // is comparing it against someone else's number: a permanent false "diverges" badge on CUTOFF
      // for as long as ENTRY STOP stays earlier (found live, 2026-10-29, the operator's own
      // report). No backend field answers "what is CUTOFF itself actually enforcing" in that case,
      // so there is nothing honest to compare against — omitted, not guessed at.
      effectiveMinutes={effectiveStreamAutomationConfig.entryStopTime ? undefined : effectiveStreamRules?.entryStopMinutes}
      caesarOwnsClock={effectiveStreamRules?.caesarOwnsClock}
      onChange={(next) => {
        setStartCutoffTime(next);
        onStreamAutomationConfigChange?.({ startCutoffTime: next });
        if (caesarStrategyId && effectiveStreamRules?.caesarOwnsClock) {
          const minutes = hhmmToMinutes(next);
          if (minutes !== null) void pushCaesarAssignmentWindow("stop", caesarStrategyId, minutes);
        }
      }}
    />

  </div>
</div>
  );
}
