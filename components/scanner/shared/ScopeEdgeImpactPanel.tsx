"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";

import { computeEdgeImpact, type ScopeEdgeMode, type ScopeEdgeRow } from "../../../lib/scanner/scopeEdgeImpact";
import type { PaperArbOptimizerParameterDto } from "../../../lib/scanner/types";
import { TOOLBAR_BUTTON_ACTIVE, TOOLBAR_BUTTON_BASE, TOOLBAR_BUTTON_INACTIVE } from "../../shared/filters/styles";

/**
 * SCOPE STATS (2026-12-02, replaces BEST RANGE + PARAMETER IMPACT VS BASE). One row per parameter:
 * the best thing a min/max bound on it can do to the CURRENT sample, under the toolbar's own
 * settings. See lib/scanner/scopeEdgeImpact.ts for the rules.
 */

const MODE_LS_KEY = "scanner.scope.edgeMode";

const MODES: { key: ScopeEdgeMode; label: string; title: string }[] = [
  {
    key: "cut",
    label: "CUT TAILS",
    title: "Which bins at the START or END of a parameter hurt the most - remove them and keep the rest. Ranked by the total P&L recovered.",
  },
  {
    key: "keep",
    label: "KEEP EDGE",
    title: "Which run of bins at the START or END works best on its own - keep only that edge, remove the rest. Ranked by the avg/trade gained.",
  },
];

function fmtNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${(v / 1e3).toFixed(1)}k`;
  if (a >= 100) return v.toFixed(0);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3);
}

function fmtMoney(v: number): string {
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function tone(v: number): string {
  return v > 0 ? "text-emerald-300" : v < 0 ? "text-rose-300" : "text-zinc-300";
}

function actionText(row: ScopeEdgeRow): string {
  switch (row.side) {
    case "low": return `cut < ${fmtNum(row.min as number)}`;
    case "high": return `cut > ${fmtNum(row.max as number)}`;
    // Both bounds on the same value means only that one value survives (e.g. VWAP = 0 on every row
    // that has it, the rest of the trades having no value at all) - say so instead of the
    // unreadable "cut < 0.000 and > 0.000".
    case "both": return row.min === row.max
      ? `keep = ${fmtNum(row.min as number)} only`
      : `cut < ${fmtNum(row.min as number)} and > ${fmtNum(row.max as number)}`;
    case "keepLow": return `keep ≤ ${fmtNum(row.max as number)}`;
    case "keepHigh": return `keep ≥ ${fmtNum(row.min as number)}`;
  }
}

/** The parameter's bins left to right: height = trades, colour = P&L sign, dimmed = removed. */
function BinStrip({ bins }: { bins: ScopeEdgeRow["bins"] }) {
  const maxTrades = Math.max(1, ...bins.map((b) => b.trades));
  return (
    <div className="flex h-5 w-[168px] items-end gap-[2px]">
      {bins.map((b, i) => (
        <div
          key={i}
          title={`${b.label} · ${b.trades} trades · ${fmtMoney(b.pnl)}${b.kept ? "" : " · removed"}`}
          className={clsx(
            "flex-1 rounded-[2px]",
            b.pnl >= 0 ? "bg-emerald-400" : "bg-rose-400",
            b.kept ? "opacity-90" : "opacity-20",
          )}
          style={{ height: `${Math.max(12, (b.trades / maxTrades) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export function ScopeEdgeImpactPanel({
  parameters,
  minTrades,
}: {
  parameters: PaperArbOptimizerParameterDto[];
  minTrades: number;
}) {
  const [mode, setMode] = useState<ScopeEdgeMode>("cut");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(MODE_LS_KEY);
      if (saved === "cut" || saved === "keep") setMode(saved);
    } catch { /* storage unavailable: default stays */ }
  }, []);
  const pickMode = (next: ScopeEdgeMode) => {
    setMode(next);
    try { localStorage.setItem(MODE_LS_KEY, next); } catch { /* ignore */ }
  };

  const rows = useMemo(() => computeEdgeImpact(parameters, mode, minTrades), [parameters, mode, minTrades]);
  const base = parameters.find((p) => p.baseTrades > 0);
  const maxGain = Math.max(1e-9, ...rows.map((r) => Math.abs(mode === "cut" ? r.deltaPnl : r.deltaAvg)));

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#0a0a0a]/40 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="text-[10px] uppercase tracking-widest font-mono text-zinc-500">EDGE IMPACT</div>
          <div className="flex h-7 items-center gap-2 rounded-lg bg-black/20">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                title={m.title}
                onClick={() => pickMode(m.key)}
                className={clsx(TOOLBAR_BUTTON_BASE, mode === m.key ? TOOLBAR_BUTTON_ACTIVE : TOOLBAR_BUTTON_INACTIVE)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="text-[10px] font-mono text-zinc-600">
          {base
            ? `base ${base.baseTrades} trades · ${fmtMoney(base.baseTotalPnlUsd)} · ${fmtMoney(base.baseTotalPnlUsd / Math.max(1, base.baseTrades))}/trade · params ${rows.length}`
            : "run SCOPE to analyse"}
        </div>
      </div>

      <div className="max-h-[460px] overflow-auto rounded-lg border border-white/[0.06]">
        <table className="min-w-[1080px] w-full text-xs font-mono">
          <thead className="sticky top-0 z-10 bg-[#0a0a0a] text-zinc-500 border-b border-white/[0.07]">
            <tr className="text-[10px] uppercase tracking-widest">
              <th className="px-2.5 py-1 text-left">Parameter</th>
              <th className="px-2.5 py-1 text-left">Bins</th>
              <th className="px-2.5 py-1 text-left">Move</th>
              <th className="px-2.5 py-1 text-left">{mode === "cut" ? "Δ PnL" : "Δ Avg/Trade"}</th>
              <th className="px-2.5 py-1 text-right">Removed</th>
              <th className="px-2.5 py-1 text-right">Removed PnL</th>
              <th className="px-2.5 py-1 text-right">Kept</th>
              <th className="px-2.5 py-1 text-right">Win</th>
              <th className="px-2.5 py-1 text-right">Total PnL</th>
              <th className="px-2.5 py-1 text-right">Avg/Trade</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const gain = mode === "cut" ? r.deltaPnl : r.deltaAvg;
              return (
                <tr key={r.key} className="border-t border-white/[0.05] hover:bg-white/[0.03] transition-colors">
                  <td className="px-2.5 py-1 font-semibold text-zinc-100 whitespace-nowrap">{r.label}</td>
                  <td className="px-2.5 py-1"><BinStrip bins={r.bins} /></td>
                  <td className="px-2.5 py-1 text-zinc-300 whitespace-nowrap">{actionText(r)}</td>
                  <td className="px-2.5 py-1">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-28 overflow-hidden rounded-full bg-white/[0.05]">
                        <div className="h-full bg-emerald-400/80" style={{ width: `${Math.max(4, (Math.abs(gain) / maxGain) * 100)}%` }} />
                      </div>
                      <span className="tabular-nums font-bold text-emerald-300">+{fmtMoney(gain)}</span>
                    </div>
                  </td>
                  <td className="px-2.5 py-1 text-right tabular-nums text-zinc-400">
                    {r.removedTrades} <span className="text-zinc-600">({r.baseTrades > 0 ? Math.round((r.removedTrades / r.baseTrades) * 100) : 0}%)</span>
                  </td>
                  <td className={clsx("px-2.5 py-1 text-right tabular-nums", tone(r.removedPnl))}>{fmtMoney(r.removedPnl)}</td>
                  <td className="px-2.5 py-1 text-right tabular-nums text-zinc-300">{r.keptTrades}</td>
                  <td className="px-2.5 py-1 text-right tabular-nums text-zinc-300">{(r.keptWinRate * 100).toFixed(1)}%</td>
                  <td className={clsx("px-2.5 py-1 text-right tabular-nums", tone(r.keptTotalPnl))}>{fmtMoney(r.keptTotalPnl)}</td>
                  <td className={clsx("px-2.5 py-1 text-right tabular-nums", tone(r.keptAvg))}>{fmtMoney(r.keptAvg)}</td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr>
                <td colSpan={10} className="p-6 text-center text-zinc-500">
                  {parameters.length
                    ? (mode === "cut"
                      ? "No parameter has an edge whose removal improves total P&L at this MIN TRADES."
                      : "No parameter has an edge that beats the base avg/trade at this MIN TRADES.")
                    : "Run SCOPE to see which parameters move this sample the most."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
