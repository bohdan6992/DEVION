import { useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";

import { fetchOPGReversalSonarSnapshot, type OPGReversalSonarRow, type OPGReversalSonarSnapshot } from "@/lib/sonar/opgReversalSnapshotClient";
import { subscribeSharedPoll } from "@/lib/caesar/sharedPoll";
import { getLiveStrategy } from "@/lib/strategies/registry";

/**
 * OPG•COLISION's live board: today's candidates, where their limits stand and which ones have filled.
 *
 * DISPLAY ONLY. The strategy has no server engine, no hotkeys and no dispatch, so this view has no
 * start button and no order action of any kind. It reads the same bridge snapshot as the Sonar, and
 * the settings it runs on (limit distance, rating floor, fill rule) are the ones set on the Sonar.
 */
type Snapshot = OPGReversalSonarSnapshot & { paramsDate?: string | null; lastMinuteIdx?: number };

const clock = (minuteIdx: number) => `${Math.floor(minuteIdx / 60)}:${String(minuteIdx % 60).padStart(2, "0")}`;
const pct = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);

function group(status: string): "filled" | "armed" | "other" {
  if (status.startsWith("filled")) return "filled";
  if (status === "armed" || status === "waiting open") return "armed";
  return "other";
}

const SECTIONS = [
  { key: "filled", title: "FILLED" },
  { key: "armed", title: "ARMED" },
  { key: "other", title: "CANCELLED / NO FILL" },
] as const;

export default function OPGColisionStream({ embedded = false }: { embedded?: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const unsubscribe = subscribeSharedPoll(
      "sonar-opgcolision-snapshot",
      () => fetchOPGReversalSonarSnapshot("opgcolision"),
      6_000,
      (value, err) => {
        if (!alive) return;
        if (err || !value) { setError("Bridge is not answering."); return; }
        if (value.timedOut) { setError("Bridge fetch timed out. The table shows the last received snapshot."); return; }
        setError(null);
        setSnapshot(value as Snapshot);
      }
    );
    return () => { alive = false; unsubscribe(); };
  }, []);

  const rows: OPGReversalSonarRow[] = snapshot?.rows ?? [];
  const nav = getLiveStrategy("opgcolision")!.nav;

  return (
    <div className={clsx(embedded ? "space-y-3" : "min-h-screen bg-[#050505] text-zinc-200 p-4 space-y-3")}>
      {!embedded && (
        <div className="flex items-center gap-2">
          <span className="text-sm font-mono font-bold tracking-widest text-zinc-100">OPG•COLISION•STREAM</span>
          <div className="h-7 w-px self-center bg-white/5" />
          <div className="flex h-7 items-center gap-2">
            {[
              { href: nav.stream, label: "STREAM", active: true },
              { href: nav.sonar, label: "SONAR", active: false },
              { href: nav.scanner, label: "SCANNER", active: false },
              { href: "/main", label: "MAIN", active: false },
            ].map((b) => (
              <Link
                key={b.label}
                href={b.href ?? "#"}
                className={clsx(
                  "inline-flex h-7 items-center justify-center rounded-lg border px-3 text-[10px] font-mono font-bold uppercase leading-none transition-all",
                  b.active
                    ? "border-emerald-500/30 bg-emerald-500/10 text-[#6ee7b7]"
                    : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5"
                )}
              >
                {b.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-lg border border-white/5 bg-black/20 px-3 py-2 text-[10px] font-mono uppercase tracking-widest text-zinc-500">
        No orders are sent from this page. Preliminary: tape snapshots, one minute behind, the opening print is approximate.
        {snapshot?.paramsDate && <span className="ml-2 text-zinc-400">Parameters of {snapshot.paramsDate}.</span>}
        {snapshot?.inWindow && (snapshot.lastMinuteIdx ?? -1) >= 0 && <span className="ml-2 text-zinc-400">Tape through {clock(snapshot.lastMinuteIdx!)} NY.</span>}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-200 text-xs font-mono p-3">{error}</div>
      )}

      {snapshot && !snapshot.inWindow && !snapshot.timedOut && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-center text-[10px] font-mono uppercase tracking-widest text-amber-400/80">
          Outside OPG•COLISION&apos;s window (9:20–10:05 NY, weekdays).
        </div>
      )}

      {snapshot?.inWindow && SECTIONS.map((section) => {
        const list = rows.filter((r) => group(r.exitClass) === section.key);
        return (
          <div key={section.key} className="rounded-2xl border border-white/[0.06] bg-[#0a0a0a]/60 p-2">
            <div className="px-1 pb-2 text-[10px] font-mono font-bold uppercase tracking-widest text-zinc-500">
              {section.title} <span className="text-zinc-300">{list.length}</span>
            </div>
            {list.length > 0 && (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full text-[11px] font-mono tabular-nums">
                  <thead>
                    <tr className="text-left text-zinc-600">
                      {["TICKER", "SIDE", "STATUS", "DEV", "LIMIT", "RATING", "TIER", "σ5", "β"].map((h) => (
                        <th key={h} className="px-2 py-1 font-bold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.ticker} className="border-t border-white/5">
                        <td className="px-2 py-1 font-bold text-zinc-100">{r.ticker}</td>
                        <td className={clsx("px-2 py-1", r.side === "Short" ? "text-[#f3a6b2]" : "text-[#6ee7b7]")}>{r.side.toUpperCase()}</td>
                        <td className="px-2 py-1 uppercase text-zinc-300">{r.exitClass}</td>
                        <td className="px-2 py-1">{pct(r.signalDev)}</td>
                        <td className="px-2 py-1">{pct(r.entryDev)}</td>
                        <td className="px-2 py-1">{r.gamma ? `R${r.gamma}` : "—"}</td>
                        <td className="px-2 py-1">{r.gammaN ? `T${r.gammaN}` : "—"}</td>
                        <td className="px-2 py-1">{r.sigma != null ? `${r.sigma.toFixed(2)}%` : "—"}</td>
                        <td className="px-2 py-1">{r.lambda != null ? r.lambda.toFixed(2) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
