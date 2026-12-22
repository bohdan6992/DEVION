"use client";

/**
 * The detailed twin of "All situations" (CaesarBridgeDecisions): ONE table for every strategy, no Long/Short split, one row per
 * pair (or per single ticker - its PAIR reads "—"), carrying everything the old per-ticker Caesar table showed plus what a pair
 * needs on top of it:
 *   - when the pair was SENT and when each leg was really FILLED (first account read that showed its shares);
 *   - each leg's own size (shares) and BP (dollars): the account's PositionBp / PosSize x the leg's shares;
 *   - the dollars typed into the order pop-up (entry + every add);
 *   - open P&L per leg (the ticker's OpenPnL split by each leg's share count, see legOpenPnl) and the closed result;
 *   - a pair/ticker that has left the book reads COVERED.
 *
 * Sources: GET /api/stream/caesar/positions (open legs + today's closed legs) and the account's own positions.
 */

import React, { useEffect, useMemo, useState } from "react";

import { bridgeUrl, fetchWithTimeout } from "@/lib/bridgeBase";
import { subscribeSharedPoll } from "@/lib/caesar/sharedPoll";
import {
  subscribeCaesarPositions,
  type CaesarClosedLeg,
  type CaesarPositionsSnapshot,
  type CaesarTrackedPosition,
} from "@/lib/caesar/positionsPoll";
import { resolveClassByBridgeId } from "@/lib/caesar/hedge";
import { SCANNER_CORAL_HEX, SCANNER_MINT_HEX } from "@/components/scanner/shared/styles";
import { strategyColor } from "./CaesarBridgeDecisions";

type AccountRow = {
  ticker?: string | null;
  side?: string | null;
  posSize?: number | null;
  positionBp?: number | null;
  posAvgPrc?: number | null;
  openPnL?: number | null;
  closedPnL?: number | null;
  isFlat?: boolean | null;
};

type Leg = {
  key: string;
  ticker: string;
  side: string;
  closed: boolean;
  shares: number | null;
  orderedUsd: number | null;
  sentAt: string | null;
  filledAt: string | null;
  fillState: string | null;
  fillText: string | null;
  openPnl: number | null;
  closedPnl: number | null;
};

type Row = {
  key: string;
  strategyId: string;
  strategyKey: string;
  pairKey: string | null;
  legs: Leg[];
  signal: number | null;
  nowSignal: number | null;
  beta: number | null;
  corr: number | null;
  sigma: number | null;
  alpha: number | null;
  entryCount: number;
  status: string;
  reason: string;
  sentAt: string | null;
  openPnl: number | null;
  closedPnl: number | null;
  unclaimed: boolean;
};

const MONEY_POS = "text-emerald-400";
const MONEY_NEG = "text-rose-400";

function fmt(n: number | null | undefined, digits = 2): string {
  return n == null || !Number.isFinite(n) ? "—" : n.toFixed(digits);
}
function fmtInt(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? "—" : String(Math.round(n));
}
function signed(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
}
function tone(n: number | null | undefined): string {
  return n == null ? "text-zinc-700" : n > 0 ? MONEY_POS : n < 0 ? MONEY_NEG : "text-zinc-500";
}
/** NY wall-clock time, the clock the whole session runs on. */
function clock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour12: false });
}
function clockFull(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : `${d.toLocaleString("en-GB", { timeZone: "America/New_York", hour12: false })} NY`;
}

function useAccountRows(): Map<string, AccountRow> {
  const [rows, setRows] = useState<Map<string, AccountRow>>(new Map());
  useEffect(() => {
    let alive = true;
    // Same key and same fetch as the other Caesar tables: one shared poll, not another request.
    const fetchPositions = () =>
      fetchWithTimeout(bridgeUrl("/api/execution/tradingapp/positions"), { cache: "no-store" })
        .then((res) => res.json() as Promise<{ positions?: AccountRow[] }>);
    const unsubscribe = subscribeSharedPoll("account-positions", fetchPositions, 2_000, (json, err) => {
      if (!alive || err || !json) return;
      const map = new Map<string, AccountRow>();
      for (const p of json.positions ?? []) {
        const t = (p.ticker ?? "").trim().toUpperCase();
        if (t) map.set(t, p);
      }
      setRows(map);
    });
    return () => { alive = false; unsubscribe(); };
  }, []);
  return rows;
}

function useSnapshot(): CaesarPositionsSnapshot | null {
  const [snap, setSnap] = useState<CaesarPositionsSnapshot | null>(null);
  useEffect(() => {
    let alive = true;
    const unsubscribe = subscribeCaesarPositions((value, err) => {
      if (alive && !err && value) setSnap(value);
    });
    return () => { alive = false; unsubscribe(); };
  }, []);
  return snap;
}

export default function CaesarDetailTable({
  activeStrategy = null,
  segmentKeys = null,
}: {
  /** The strategy card clicked above (registry key) - the table narrows to it; null = every strategy. */
  activeStrategy?: string | null;
  /** The selected Caesar segment's strategy keys, or null for the general view. */
  segmentKeys?: readonly string[] | null;
}) {
  const snapshot = useSnapshot();
  const account = useAccountRows();
  // Click a header: ascending, click again: descending, a third click: back to the default order (open first, biggest result first).
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);

  const rows = useMemo<Row[]>(() => {
    const open = snapshot?.positions ?? [];
    const closedAll = snapshot?.closedLegs ?? [];
    const keyOf = (strategyId: string) => (resolveClassByBridgeId(strategyId)?.key ?? strategyId).toLowerCase();
    const legId = (s: string, t: string, pair: string | null) => `${s}|${t.toUpperCase()}|${pair ?? ""}`;

    // Share count of every open leg of a ticker, to split the ticker's one OpenPnL / PositionBp between them.
    const openByTicker = new Map<string, CaesarTrackedPosition[]>();
    for (const p of open) {
      const t = p.ticker.trim().toUpperCase();
      const arr = openByTicker.get(t) ?? [];
      arr.push(p);
      openByTicker.set(t, arr);
    }
    // A ticker legging several pairs has ONE stack and one OpenPnL: each leg takes it in proportion to its own share count
    // (total $100, stack 10, a leg of 4 = $40). A leg with no known size counts as the average known one; no sizes at all =
    // even split. Held on BOTH sides the account nets the legs, so a share ratio means nothing: the leg's own booked P&L then.
    const legOpenPnl = (p: CaesarTrackedPosition): number | null => {
      const t = p.ticker.trim().toUpperCase();
      const acct = account.get(t);
      if (!acct || acct.isFlat) return p.legPnl ?? null;
      const raw = acct.openPnL ?? null;
      if (raw == null) return p.legPnl ?? null;
      const legs = openByTicker.get(t) ?? [p];
      if (legs.length <= 1) return raw;
      if (!legs.every((l) => l.side === p.side)) return p.legPnl ?? raw / legs.length;
      const known = legs.filter((l) => l.legShares && l.legShares > 0).map((l) => l.legShares as number);
      if (known.length === 0) return raw / legs.length;
      const avg = known.reduce((a, b) => a + b, 0) / known.length;
      const w = (l: CaesarTrackedPosition) => (l.legShares && l.legShares > 0 ? l.legShares : avg);
      const total = legs.reduce((a, l) => a + w(l), 0);
      return total > 0 ? raw * (w(p) / total) : raw / legs.length;
    };

    const toOpenLeg = (p: CaesarTrackedPosition): Leg => ({
      key: legId(p.strategyId, p.ticker, p.pairKey),
      ticker: p.ticker,
      side: p.side,
      closed: false,
      shares: p.legShares && p.legShares > 0 ? p.legShares : null,
      orderedUsd: p.orderedUsd && p.orderedUsd > 0 ? p.orderedUsd : null,
      sentAt: p.sentAtUtc ?? p.openedAtUtc ?? null,
      filledAt: p.filledAtUtc ?? null,
      fillState: p.fillState ?? null,
      fillText: p.fillState
        ? "order " + p.fillState.toUpperCase() +
          (p.fillAskedUsd && p.fillTakenUsd != null
            ? ` - asked $${Math.round(p.fillAskedUsd)}, took $${Math.round(p.fillTakenUsd)}`
            : "")
        : null,
      openPnl: legOpenPnl(p),
      closedPnl: null,
    });
    const toClosedLeg = (c: CaesarClosedLeg): Leg => ({
      key: legId(c.strategyId, c.ticker, c.pairKey),
      ticker: c.ticker,
      side: c.side,
      closed: true,
      shares: c.shares > 0 ? c.shares : null,
      orderedUsd: c.orderedUsd > 0 ? c.orderedUsd : null,
      sentAt: c.sentAtUtc,
      filledAt: c.filledAtUtc,
      fillState: null,
      fillText: null,
      openPnl: null,
      closedPnl: c.legPnl,
    });

    type Group = {
      strategyId: string;
      pairKey: string | null;
      legs: Leg[];
      sources: CaesarTrackedPosition[];
      closed: CaesarClosedLeg[];
    };
    const groups = new Map<string, Group>();
    const groupKey = (s: string, pair: string | null, ticker: string) => `${s}|${pair ?? `single:${ticker.toUpperCase()}`}`;
    const ensure = (s: string, pair: string | null, ticker: string): Group => {
      const k = groupKey(s, pair, ticker);
      let g = groups.get(k);
      if (!g) { g = { strategyId: s, pairKey: pair, legs: [], sources: [], closed: [] }; groups.set(k, g); }
      return g;
    };
    for (const p of open) {
      const g = ensure(p.strategyId, p.pairKey, p.ticker);
      g.legs.push(toOpenLeg(p));
      g.sources.push(p);
    }
    // Today's closed legs: the newest record per leg; one that is open again is shown open, not as a stale closed duplicate.
    const openIds = new Set(open.map((p) => legId(p.strategyId, p.ticker, p.pairKey)));
    const newest = new Map<string, CaesarClosedLeg>();
    for (const c of closedAll) {
      const id = legId(c.strategyId, c.ticker, c.pairKey);
      if (openIds.has(id)) continue;
      const prev = newest.get(id);
      if (!prev || prev.closedAtUtc < c.closedAtUtc) newest.set(id, c);
    }
    for (const c of newest.values()) {
      const g = ensure(c.strategyId, c.pairKey, c.ticker);
      g.legs.push(toClosedLeg(c));
      g.closed.push(c);
    }

    const out: Row[] = [];
    const claimed = new Set<string>();
    for (const [gk, g] of groups) {
      // The pair's own order (A|B) rather than the order the legs happened to arrive in.
      const order = g.pairKey ? g.pairKey.split("|").map((t) => t.trim().toUpperCase()) : [];
      const legs = [...g.legs].sort((a, b) => order.indexOf(a.ticker.toUpperCase()) - order.indexOf(b.ticker.toUpperCase()));
      for (const l of legs) claimed.add(l.ticker.toUpperCase());
      const src = g.sources[0];
      const cl = g.closed[0];
      const allClosed = legs.every((l) => l.closed);
      const anyClosed = legs.some((l) => l.closed);
      const waiting = g.sources.some((p) => p.awaitingFill);
      const openSum = legs.filter((l) => !l.closed && l.openPnl != null).reduce((a, l) => a + (l.openPnl ?? 0), 0);
      const hasOpen = legs.some((l) => !l.closed && l.openPnl != null);
      const closedSum = legs.filter((l) => l.closed && l.closedPnl != null).reduce((a, l) => a + (l.closedPnl ?? 0), 0);
      const hasClosed = legs.some((l) => l.closed && l.closedPnl != null);
      const sents = legs.map((l) => l.sentAt).filter((x): x is string => !!x).sort();
      out.push({
        key: gk,
        strategyId: g.strategyId,
        strategyKey: keyOf(g.strategyId).toUpperCase(),
        pairKey: g.pairKey,
        legs,
        signal: src?.entrySignal ?? cl?.entrySignal ?? null,
        nowSignal: g.sources.find((p) => p.lastSignal != null)?.lastSignal ?? null,
        beta: src?.beta ?? cl?.beta ?? null,
        corr: src?.corr ?? cl?.corr ?? null,
        sigma: src?.sigma ?? cl?.sigma ?? null,
        alpha: src?.alpha ?? cl?.alpha ?? null,
        entryCount: Math.max(1, ...g.sources.map((p) => p.entryCount), ...g.closed.map((c) => c.entryCount)),
        status: allClosed ? "COVERED" : anyClosed ? "PART COVERED" : waiting ? "WAITING FILL" : "OPEN",
        reason: src?.lastReason ?? "",
        sentAt: sents[0] ?? null,
        openPnl: hasOpen ? openSum : null,
        closedPnl: hasClosed ? closedSum : null,
        unclaimed: false,
      });
    }

    // Held in the account but in no row above: manual, or left by an engine that is no longer mounted.
    for (const [t, a] of account) {
      if (a.isFlat || claimed.has(t) || !a.posSize) continue;
      out.push({
        key: `unclaimed:${t}`,
        strategyId: "",
        strategyKey: "UNCLAIMED",
        pairKey: null,
        legs: [{
          key: `unclaimed|${t}`, ticker: t, side: (a.posSize ?? 0) < 0 ? "Short" : "Long", closed: false,
          shares: Math.abs(a.posSize ?? 0), orderedUsd: null, sentAt: null, filledAt: null, fillState: null, fillText: null,
          openPnl: a.openPnL ?? null, closedPnl: null,
        }],
        signal: null, nowSignal: null, beta: null, corr: null, sigma: null, alpha: null, entryCount: 0,
        status: "UNCLAIMED",
        reason: "the account holds it, no strategy admits to it",
        sentAt: null, openPnl: a.openPnL ?? null, closedPnl: null, unclaimed: true,
      });
    }
    return out;
  }, [snapshot, account]);

  const visible = useMemo(() => {
    let r = rows;
    if (segmentKeys) r = r.filter((x) => x.unclaimed || segmentKeys.includes(x.strategyKey.toLowerCase()));
    if (activeStrategy) r = r.filter((x) => x.strategyKey.toLowerCase() === activeStrategy.toLowerCase());
    const total = (x: Row) => (x.openPnl ?? 0) + (x.closedPnl ?? 0);
    const sum = (xs: (number | null)[]) => {
      const v = xs.filter((n): n is number => n != null);
      return v.length ? v.reduce((a, c) => a + c, 0) : null;
    };
    const legBpOf = (l: Leg): number | null => {
      if (l.closed || l.shares == null) return null;
      const a = account.get(l.ticker.trim().toUpperCase());
      return !a || !a.posSize || a.positionBp == null ? null : a.positionBp * (l.shares / Math.abs(a.posSize));
    };
    const iso = (xs: (string | null)[]) => xs.filter((x): x is string => !!x).sort()[0] ?? null;
    const value = (x: Row, key: string): number | string | null => {
      const acct = (l: Leg) => account.get(l.ticker.trim().toUpperCase());
      switch (key) {
        case "ticker": return x.legs.map((l) => l.ticker).join("/");
        case "strategy": return x.strategyKey;
        case "signal": return x.signal;
        case "now": return x.nowSignal;
        case "legPnl": return sum(x.legs.map((l) => (l.closed ? l.closedPnl : l.openPnl)));
        case "beta": return x.beta;
        case "corr": return x.corr;
        case "sigma": return x.sigma;
        case "alpha": return x.alpha;
        case "size": return sum(x.legs.map((l) => (l.closed ? null : Math.abs(acct(l)?.posSize ?? 0) || null)));
        case "avg": return sum(x.legs.map((l) => (l.closed ? null : acct(l)?.posAvgPrc ?? null)));
        case "legSize": return sum(x.legs.map((l) => l.shares));
        case "legBp": return sum(x.legs.map(legBpOf));
        case "order": return sum(x.legs.map((l) => l.orderedUsd));
        case "sent": return x.sentAt;
        case "filled": return iso(x.legs.map((l) => l.filledAt));
        case "adds": return x.unclaimed ? null : Math.max(0, x.entryCount - 1);
        case "open": return x.openPnl;
        case "closed": return x.closedPnl;
        case "total": return x.openPnl == null && x.closedPnl == null ? null : total(x);
        case "status": return x.status;
        case "reason": return x.reason;
        default: return null;
      }
    };
    if (!sort) {
      return [...r].sort((a, b) => {
        // COVERED rows sink below the open ones; within each group the biggest result first.
        const ac = a.status === "COVERED" ? 1 : 0;
        const bc = b.status === "COVERED" ? 1 : 0;
        return ac !== bc ? ac - bc : total(b) - total(a);
      });
    }
    return [...r].sort((a, b) => {
      const va = value(a, sort.key);
      const vb = value(b, sort.key);
      // An empty cell goes last in either direction.
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      return c * sort.dir;
    });
  }, [rows, segmentKeys, activeStrategy, sort, account]);

  const th = "px-2 py-2";
  const toggleSort = (key: string) =>
    setSort((cur) => (cur?.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null));
  const arrow = (key: string) => (sort?.key === key ? (sort.dir === 1 ? " ▲" : " ▼") : "");
  /** A sortable header cell: ascending, then descending, then the default order. */
  const H = (key: string, label: React.ReactNode, cls = "", title?: string) => (
    <th
      className={`${th} cursor-pointer select-none hover:text-zinc-200 ${cls}`}
      onClick={() => toggleSort(key)}
      title={title ? `${title} (click to sort)` : "Click to sort"}
    >
      {label}{arrow(key)}
    </th>
  );
  const stack = (cells: React.ReactNode[]) => (
    <div className="whitespace-nowrap leading-5">
      {cells.map((c, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="px-1 text-amber-400">/</span>}
          {c}
        </React.Fragment>
      ))}
    </div>
  );

  return (
    <div className="max-h-[780px] overflow-x-auto overflow-y-auto">
      <table className="w-full min-w-[1500px] text-sm">
        <thead className="sticky top-0 z-10">
          <tr className="border-b border-white/[0.06] bg-[#0a0a0a]/95 backdrop-blur-sm text-left font-mono text-[11px] uppercase tracking-widest text-zinc-500">
            {H("ticker", "Ticker / Pair")}
            {H("strategy", "Strategy", "text-sky-300/70")}
            {H("signal", "Entry", "text-right", "The signal when the pair was entered")}
            {H("now", "Signal", "text-right text-sky-300/80", "The signal right now (last engine reading)")}
            {H("beta", "Beta", "text-right text-fuchsia-300/70")}
            {H("corr", "Corr", "text-right text-fuchsia-300/70")}
            {H("sigma", "Sigma", "text-right text-fuchsia-300/70")}
            {H("alpha", "Alpha", "text-right text-fuchsia-300/70")}
            {H("size", "Size", "text-right text-violet-300", "The account's PosSize for the ticker (all pairs together)")}
            {H("avg", "Avg", "text-right text-amber-400/80")}
            {H("legSize", "Leg size", "text-right text-violet-300", "This leg's own shares (the account's PosSize change after its orders)")}
            {H("legBp", "Leg BP", "text-right text-violet-300", "PositionBp / PosSize x the leg's shares")}
            {H("order", "Order $", "text-right text-amber-300/80", "Dollars typed into the order pop-up: the entry plus every add")}
            {H("sent", "Sent", "text-right text-teal-300/80", "When the pair was sent (NY time)")}
            {H("filled", "Filled", "text-right text-teal-300/80", "When each leg was really filled: the first account read that showed its shares (NY time)")}
            {H("adds", "Adds", "text-right text-amber-300/80", "Adds = entries after the first")}
            {H("open", "Open P&L", "text-right text-emerald-300/80")}
            {H("closed", "Closed P&L", "text-right text-pink-400/80")}
            {H("legPnl", "P&L / ticker", "text-right text-emerald-300/80", "Each ticker of the pair on its own: open + closed")}
            {H("total", "Total", "text-right")}
            {H("status", "Status", "text-teal-300/80")}
          </tr>
        </thead>
        <tbody>
          {visible.length === 0 ? (
            <tr>
              <td colSpan={20} className="px-3 py-8 text-center text-zinc-600">Nothing open.</td>
            </tr>
          ) : (
            visible.map((r) => {
              const total = r.openPnl == null && r.closedPnl == null ? null : (r.openPnl ?? 0) + (r.closedPnl ?? 0);
              const covered = r.status === "COVERED";
              const accountOf = (l: Leg) => account.get(l.ticker.trim().toUpperCase());
              // BP of THIS leg: the account's dollars per share times the leg's own shares (keeps the account's sign).
              const legBp = (l: Leg): number | null => {
                if (l.closed || l.shares == null) return null;
                const a = accountOf(l);
                if (!a || !a.posSize || a.positionBp == null) return null;
                return a.positionBp * (l.shares / Math.abs(a.posSize));
              };
              return (
                <tr
                  key={r.key}
                  className={
                    "border-b border-white/[0.03] align-top font-mono text-[13px] [&>td]:px-2 [&>td]:py-2 " +
                    (r.unclaimed ? "bg-amber-500/[0.05] " : covered ? "opacity-60" : "")
                  }
                >
                  <td className="font-bold">
                    {r.legs.map((l, k) => (
                      <React.Fragment key={`${l.key}:${k}`}>
                        {k > 0 && <span className="text-amber-400"> / </span>}
                        <span
                          style={{ color: l.side === "Short" ? SCANNER_CORAL_HEX : SCANNER_MINT_HEX }}
                          title={l.fillText ?? undefined}
                        >{l.ticker}</span>
                      </React.Fragment>
                    ))}
                    {r.legs.length === 1 && <><span className="text-amber-400"> / </span><span className="text-zinc-600">—</span></>}
                  </td>
                  <td className="font-bold" style={{ color: r.unclaimed ? "#fbbf24" : strategyColor(r.strategyKey) }}>{r.strategyKey}</td>
                  <td className="text-right tabular-nums text-zinc-500">{fmt(r.signal)}</td>
                  <td className="text-right tabular-nums font-bold text-sky-200">{fmt(r.nowSignal)}</td>
                  <td className="text-right tabular-nums text-fuchsia-200/70">{fmt(r.beta)}</td>
                  <td className="text-right tabular-nums text-fuchsia-200/70">{fmt(r.corr)}</td>
                  <td className="text-right tabular-nums text-fuchsia-200/70">{fmt(r.sigma)}</td>
                  <td className="text-right tabular-nums text-fuchsia-200/70">{fmt(r.alpha)}</td>
                  <td className="text-right tabular-nums text-zinc-300">
                    {stack(r.legs.map((l) => (l.closed ? <span className="text-zinc-700">—</span> : fmtInt(accountOf(l)?.posSize))))}
                  </td>
                  <td className="text-right tabular-nums text-zinc-400">
                    {stack(r.legs.map((l) => (l.closed ? <span className="text-zinc-700">—</span> : fmt(accountOf(l)?.posAvgPrc))))}
                  </td>
                  <td className="text-right tabular-nums text-zinc-200">{stack(r.legs.map((l) => fmtInt(l.shares)))}</td>
                  <td className="text-right tabular-nums text-zinc-200">
                    {stack(r.legs.map((l) => { const bp = legBp(l); return bp == null ? "—" : Math.round(bp).toLocaleString("en-US"); }))}
                  </td>
                  <td className="text-right tabular-nums text-amber-200/80">
                    {stack(r.legs.map((l) => (l.orderedUsd == null ? "—" : `$${Math.round(l.orderedUsd).toLocaleString("en-US")}`)))}
                  </td>
                  <td className="text-right tabular-nums text-zinc-300" title={clockFull(r.sentAt)}>{clock(r.sentAt)}</td>
                  <td className="text-right tabular-nums text-zinc-300">
                    {stack(r.legs.map((l) => <span title={clockFull(l.filledAt)}>{clock(l.filledAt)}</span>))}
                  </td>
                  <td className="text-right tabular-nums text-zinc-400">{r.unclaimed ? "—" : Math.max(0, r.entryCount - 1)}</td>
                  <td className="text-right tabular-nums">
                    {stack(r.legs.map((l) => <span className={tone(l.openPnl)}>{l.closed ? "—" : signed(l.openPnl)}</span>))}
                  </td>
                  <td className="text-right tabular-nums">
                    {stack(r.legs.map((l) => <span className={tone(l.closedPnl)}>{l.closed ? signed(l.closedPnl) : "—"}</span>))}
                  </td>
                  <td className="text-right tabular-nums">
                    {stack(r.legs.map((l) => { const v = l.closed ? l.closedPnl : l.openPnl; return <span className={tone(v)}>{signed(v)}</span>; }))}
                  </td>
                  <td className={`text-right tabular-nums font-bold ${tone(total)}`}>{signed(total)}</td>
                  <td className={r.unclaimed ? "font-bold text-amber-300" : covered ? "font-bold text-sky-300" : "text-zinc-400"}>{r.status}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
