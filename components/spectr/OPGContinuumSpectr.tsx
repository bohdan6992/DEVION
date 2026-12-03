"use client";

/**
 * OPG-CONTINUUM SPECTR — the OPG-Continuum analogue of OPGReversalSpectr.tsx (itself the OPG
 * analogue of ReversalSpectr.tsx / ARBFadeSpectr.tsx). A flat reference table over every ticker
 * in the published file, reading nothing but `/api/opg-continuum/scout/meta` (no trade-log
 * slices). Same "no bench/corr/beta" shape, 3 same-morning exit classes (EXIT0945/EXIT1000/
 * EXIT1030), WIN/LOSS ratings with their own GAMMA, and LAMBDA alongside sigma/alpha — see
 * lib/opgContinuumScout/types.ts's own header comment for the full field list.
 *
 * ONE REAL DIFFERENCE FROM OPG-REVERSAL, NOT A STYLING CHOICE: the sign→side mapping is the
 * OPPOSITE of Reversal/OPG-Reversal's. Continuum keeps its own thesis unchanged (`isLong = d > 0`,
 * OPGContinuumGate.cs) — pos (strong reading) is bought LONG, neg (weak reading) is sold SHORT.
 * The α LONG / α SHORT column headers below are swapped accordingly versus OPG-Reversal's own page.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePersistentState } from "@/lib/usePersistentState";
import Link from "next/link";
import clsx from "clsx";
import { GlitchTitle } from "../ui/GlitchTitle";
import ScannerHeader from "../scanner/shell/panels/ScannerHeader";
import FilterFlagsRow from "../shared/filters/FilterFlagsRow";
import TickerListPanels from "../shared/filters/TickerListPanels";
import SharedRatingModeRow from "../shared/filters/SharedRatingModeRow";
import SharedClassRow from "../shared/filters/SharedClassRow";
import SharedFilterPresetBar from "../shared/filters/SharedFilterPresetBar";
import { FilterRangeBoxes } from "../shared/filters/FilterRatingRow";
import PresetPicker from "../presets/PresetPicker";
import { SHARED_FILTER_PRESET_API_KIND } from "../../lib/presets/sharedFilterPreset";
import { useTickerLists } from "../shared/filters/useTickerLists";
import { rowExcludedByBorrow } from "../../lib/filters/borrow";
import { inSelectedRegions } from "../../lib/filters/region";
import type { SectorCorrExclusion } from "../../lib/filters/sectorCorr";
import { SECTOR_CORR_DEFAULT } from "../../lib/filters/sectorCorr";
import { useUi } from "../UiProvider";
import { ScannerTableStyles, ScannerThemeStyles } from "../scanner/shared/ScannerGlobalStyles";
import { SOFT_LOSS_TEXT_CLASS } from "../scanner/shared/styles";
import { GlassCard, MultiSelectFilter, SummaryMetricCard } from "../scanner/shared/ui";
import { TOOLBAR_BUTTON_ACTIVE, TOOLBAR_BUTTON_BASE, TOOLBAR_BUTTON_INACTIVE } from "../shared/filters/styles";
import type { TriMode } from "../../lib/scanner/types";
import { loadOPGContinuumScoutMeta } from "../../lib/opgContinuumScout/client";
import type { OPGContinuumClass, OPGContinuumMeta, OPGContinuumTicker } from "../../lib/opgContinuumScout/types";

const CLASSES: Array<{ key: OPGContinuumClass; label: string }> = [
  { key: "exit0945", label: "09:45" },
  { key: "exit1000", label: "10:00" },
  { key: "exit1030", label: "10:30" },
];

type SortKey = "ticker" | "alphaPos" | "alphaNeg" | "sigma" | "country" | "sector";
type SortDir = "asc" | "desc";

/** No episode replay here to seed a sector-correlation set from, so the CORR pill holds its
 * state and rejects nothing - the same shape ARBFadeSpectr uses. */
const EMPTY_CORR_STATUS: SectorCorrExclusion = { excluded: new Set<string>(), seedCount: 0, loading: false, error: null };

const PAGE_ROWS = 200;

const isNum = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const fx = (v: number | null | undefined, d = 2) => (isNum(v) ? v.toFixed(d) : "—");
const pct0 = (v: number | null | undefined) => (isNum(v) ? `${Math.round(v * 100)}%` : "—");
const ratingTone = (v: number | null | undefined) => (!isNum(v) ? "text-zinc-600" : v >= 0.5 ? "accent-text" : v >= 0.3 ? "text-zinc-200" : "text-zinc-500");

const svgProps = {
  "aria-hidden": true,
  width: 11,
  height: 11,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function RatingCell({ rating }: { rating: { total: number; wins: number; winRate: number; gamma: number } | null }) {
  if (!rating || rating.total === 0) return <span className="text-zinc-600">—</span>;
  return (
    <span className={ratingTone(rating.winRate)}>
      {pct0(rating.winRate)} <span className="text-zinc-600">/{rating.total}</span>
    </span>
  );
}

export default function OPGContinuumSpectr() {
  const { theme } = useUi();
  const isLightTheme = theme === "light";

  const [meta, setMeta] = useState<OPGContinuumMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);

  const load = useCallback((force: boolean) => {
    setBusy(true);
    setError(null);
    loadOPGContinuumScoutMeta(force)
      .then((m) => setMeta(m))
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setBusy(false));
  }, []);
  useEffect(() => { load(false); }, [load]);

  const [search, setSearch] = useState("");
  const [excludeEtf, setExcludeEtf] = usePersistentState("spectr.opgcontinuum.excludeEtf", false);
  const [countryMode, setCountryMode] = usePersistentState<TriMode>("spectr.opgcontinuum.countryMode", "off");
  const [countries, setCountries] = usePersistentState<Set<string>>("spectr.opgcontinuum.countries", new Set());
  const [sectorMode, setSectorMode] = usePersistentState<TriMode>("spectr.opgcontinuum.sectorMode", "off");
  const [sectors, setSectors] = usePersistentState<Set<string>>("spectr.opgcontinuum.sectors", new Set());
  const [sortKey, setSortKey] = usePersistentState<SortKey>("spectr.opgcontinuum.sortKey", "ticker");
  const [sortDir, setSortDir] = usePersistentState<SortDir>("spectr.opgcontinuum.sortDir", "asc");
  const [shown, setShown] = useState(PAGE_ROWS);
  const lists = useTickerLists("opgcontinuum-spectr");
  // The toggle row's own state. Spectr reads the same scout/meta the Scout does, so every one of
  // these is backed by a real published field except Div and ANOM, which say so in their tooltips.
  const [excludeItb, setExcludeItb] = usePersistentState("spectr.opgcontinuum.excludeItb", false);
  const [excludeHard, setExcludeHard] = usePersistentState("spectr.opgcontinuum.excludeHard", false);
  const [excludeDividend, setExcludeDividend] = usePersistentState("spectr.opgcontinuum.excludeDividend", false);
  const [excludeNews, setExcludeNews] = usePersistentState("spectr.opgcontinuum.excludeNews", false);
  const [excludePtp, setExcludePtp] = usePersistentState("spectr.opgcontinuum.excludePtp", false);
  const [excludeSsr, setExcludeSsr] = usePersistentState("spectr.opgcontinuum.excludeSsr", false);
  const [excludeCrap, setExcludeCrap] = usePersistentState("spectr.opgcontinuum.excludeCrap", false);
  const [excludeAnom, setExcludeAnom] = usePersistentState("spectr.opgcontinuum.excludeAnom", false);
  const [excludeReport, setExcludeReport] = usePersistentState("spectr.opgcontinuum.excludeReport", false);
  const [includeUsa, setIncludeUsa] = usePersistentState("spectr.opgcontinuum.includeUsa", false);
  const [includeChina, setIncludeChina] = usePersistentState("spectr.opgcontinuum.includeChina", false);
  const [exchangeMode, setExchangeMode] = usePersistentState<TriMode>("spectr.opgcontinuum.exchangeMode", "off");
  const [exchanges, setExchanges] = usePersistentState<Set<string>>("spectr.opgcontinuum.exchanges", new Set());
  const [corrThresholdInput, setCorrThresholdInput] = usePersistentState("spectr.opgcontinuum.corrThresholdInput", String(SECTOR_CORR_DEFAULT));
  const corrThreshold = Number(corrThresholdInput) || SECTOR_CORR_DEFAULT;

  // ---- The SCOUT header's own state.
  // Every control is the one Scout has. Where this strategy publishes nothing behind a control it
  // still renders and says so in its tooltip (the `*Inert` flags below), exactly as on Scout - the
  // header is meant to be the same row, control for control, not a shorter version of it.
  const [ratingsIgnored, setRatingsIgnored] = usePersistentState("spectr.opgcontinuum.ratingsIgnored", false);
  const [tableMode, setTableMode] = usePersistentState<"asof" | "asofew" | "live">("spectr.opgcontinuum.tableMode", "asof");
  const [frozen, setFrozen] = usePersistentState("spectr.opgcontinuum.frozen", false);
  const [coreOnly, setCoreOnly] = usePersistentState("spectr.opgcontinuum.coreOnly", false);
  const [outcomeRule, setOutcomeRule] = usePersistentState<"norm" | "narrow">("spectr.opgcontinuum.outcomeRule", "norm");
  const [minRate, setMinRate] = usePersistentState("spectr.opgcontinuum.minRate", 0);
  const [minTotal, setMinTotal] = usePersistentState("spectr.opgcontinuum.minTotal", 0);
  // The MEAN floor. Signed, so 0 is only the off switch - see the filter below.
  const [minAvgPnl, setMinAvgPnl] = usePersistentState("spectr.opgcontinuum.minAvgPnl", 0);
  const [ratingClass, setRatingClass] = usePersistentState<OPGContinuumClass>("spectr.opgcontinuum.ratingClass", CLASSES[0].key);
  const [scopeMode, setScopeMode] = usePersistentState<"ALL" | "TOP">("spectr.opgcontinuum.scopeMode", "ALL");
  const [outcomeType, setOutcomeType] = usePersistentState<"any" | "hard" | "soft">("spectr.opgcontinuum.outcomeType", "any");
  const [showPresetPanel, setShowPresetPanel] = useState(false);
  const [minSigma, setMinSigma] = usePersistentState("spectr.opgcontinuum.minSigma", "");
  const [maxSigma, setMaxSigma] = usePersistentState("spectr.opgcontinuum.maxSigma", "");
  const [minAlpha, setMinAlpha] = usePersistentState("spectr.opgcontinuum.minAlpha", "");
  const [maxAlpha, setMaxAlpha] = usePersistentState("spectr.opgcontinuum.maxAlpha", "");

  const RATING_RANGE_FIELDS = useMemo(() => ([
    { label: "\u03c3", title: "Sigma - the ticker's published static dispersion", minValue: minSigma, maxValue: maxSigma, setMin: setMinSigma, setMax: setMaxSigma, step: 0.1 },
    { label: "\u03b1", title: "Alpha - the ticker's own published level. A ticker passes when EITHER side is inside the bound, since this table shows both.", minValue: minAlpha, maxValue: maxAlpha, setMin: setMinAlpha, setMax: setMaxAlpha, step: 0.1 },
  ]), [minSigma, maxSigma, minAlpha, maxAlpha]);

  const countryOptions = useMemo(() => {
    if (!meta) return [];
    return [...new Set(meta.tickers.map((t) => t.country).filter((v): v is string => !!v))].sort();
  }, [meta]);
  const sectorOptions = useMemo(() => {
    if (!meta) return [];
    return [...new Set(meta.tickers.map((t) => t.sector).filter((v): v is string => !!v))].sort();
  }, [meta]);
  const exchangeOptions = useMemo(() => {
    if (!meta) return [];
    return [...new Set(meta.tickers.map((t) => t.exchange).filter((v): v is string => !!v))].sort();
  }, [meta]);

  const filtered = useMemo(() => {
    if (!meta) return [];
    const q = search.trim().toUpperCase();
    let rows = meta.tickers;
    if (q) rows = rows.filter((t) => t.t.includes(q));
    if (excludeEtf) rows = rows.filter((t) => t.etf !== true);
    if (countryMode !== "off" && countries.size > 0) {
      rows = rows.filter((t) => (countryMode === "include" ? t.country != null && countries.has(t.country) : !(t.country != null && countries.has(t.country))));
    }
    if (sectorMode !== "off" && sectors.size > 0) {
      rows = rows.filter((t) => (sectorMode === "include" ? t.sector != null && sectors.has(t.sector) : !(t.sector != null && sectors.has(t.sector))));
    }
    // ITB/HARD go through the one shared borrow reader, which also drops a ticker with NO status.
    if (excludeItb || excludeHard) rows = rows.filter((t) => !rowExcludedByBorrow({ b5etb: t.etb }, excludeItb, excludeHard));
    if (excludeNews) rows = rows.filter((t) => t.news !== true);
    if (excludePtp) rows = rows.filter((t) => t.ptp !== true);
    if (excludeSsr) rows = rows.filter((t) => t.ssrOut !== true);
    if (excludeCrap) rows = rows.filter((t) => t.crap !== true);
    if (excludeReport) rows = rows.filter((t) => t.rep !== true);
    // The tape spells it "UNITED STATES" - see lib/filters/region.ts.
    rows = rows.filter((t) => inSelectedRegions(t.country, includeUsa, includeChina));
    if (exchangeMode !== "off" && exchanges.size > 0) {
      rows = rows.filter((t) => (exchangeMode === "include" ? t.exchange != null && exchanges.has(t.exchange) : !(t.exchange != null && exchanges.has(t.exchange))));
    }
    // The header's MINRATE/MINTOTAL gate, scoped to the class the class row selects - the same
    // question Scout's own gate asks, so the two pages agree on which tickers are "rated enough".
    // A ticker passes if EITHER side's cell clears both bars, which is how ARBFadeSpectr has
    // always read this row.
    if (!ratingsIgnored && (minRate > 0 || minTotal > 0 || minAvgPnl !== 0)) {
      // minAvgPnl is tested with != 0: the mean floor is signed, so 0 is its off switch and a
      // negative floor is a real instruction. A cell with no published mean fails it, the same
      // house rule the range boxes below apply to a missing number.
      const rated = (r: { total: number; winRate: number | null; avgPnl: number } | null | undefined) =>
        !!r && r.total >= minTotal && (r.winRate ?? -1) + 1e-9 >= minRate
        && (minAvgPnl === 0 || r.avgPnl >= minAvgPnl);
      rows = rows.filter((t) => {
        const cell = t.rating[ratingClass];
        return rated(cell?.pos) || rated(cell?.neg);
      });
    }
    // The header's range boxes. A set bound REJECTS a ticker that has no such number - the house
    // rule every other filter on these pages follows, so an unknown never slips through a filter.
    const inRange = (v: number | null | undefined, lo: string, hi: string) => {
      const l = lo.trim() === "" ? null : Number(lo);
      const h = hi.trim() === "" ? null : Number(hi);
      if ((l === null || !Number.isFinite(l)) && (h === null || !Number.isFinite(h))) return true;
      if (!isNum(v)) return false;
      if (l !== null && Number.isFinite(l) && v < l) return false;
      if (h !== null && Number.isFinite(h) && v > h) return false;
      return true;
    };
    rows = rows.filter((t) => inRange(t.sigma, minSigma, maxSigma));
    rows = rows.filter((t) => inRange(t.alphaPos, minAlpha, maxAlpha) || inRange(t.alphaNeg, minAlpha, maxAlpha));
    rows = rows.filter((t) => lists.allows(t.t));
    return rows;
  }, [meta, search, excludeEtf, countryMode, countries, sectorMode, sectors, excludeItb, excludeHard, excludeNews, excludePtp, excludeSsr, excludeCrap, excludeReport, includeUsa, includeChina, exchangeMode, exchanges, lists, ratingsIgnored, minRate, minTotal, minAvgPnl, ratingClass, tableMode, outcomeType, minSigma, maxSigma, minAlpha, maxAlpha]);

  const sorted = useMemo(() => {
    const rows = [...filtered];
    const dir = sortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      if (sortKey === "ticker") return a.t.localeCompare(b.t) * dir;
      if (sortKey === "country") return (a.country ?? "").localeCompare(b.country ?? "") * dir;
      if (sortKey === "sector") return (a.sector ?? "").localeCompare(b.sector ?? "") * dir;
      const av = sortKey === "alphaPos" ? a.alphaPos : sortKey === "alphaNeg" ? a.alphaNeg : a.sigma;
      const bv = sortKey === "alphaPos" ? b.alphaPos : sortKey === "alphaNeg" ? b.alphaNeg : b.sigma;
      const an = isNum(av), bn = isNum(bv);
      if (!an && !bn) return 0;
      if (!an) return 1;
      if (!bn) return -1;
      return (av - bv) * dir;
    });
    return rows;
  }, [filtered, sortKey, sortDir]);

  useEffect(() => { setShown(PAGE_ROWS); }, [search, excludeEtf, countryMode, countries, sectorMode, sectors, sortKey, sortDir, ratingsIgnored, minRate, minTotal, minAvgPnl, ratingClass, tableMode, outcomeType, minSigma, maxSigma, minAlpha, maxAlpha]);

  const onSort = (key: SortKey) => {
    setSortDir((prevDir) => (sortKey === key ? (prevDir === "asc" ? "desc" : "asc") : "asc"));
    setSortKey(key);
  };
  const sortMark = (key: SortKey) => (sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "");

  const headerNavGroupClass = isLightTheme
    ? "flex h-7 items-center gap-2 rounded-lg border border-slate-900/10 bg-white/35"
    : "flex h-7 items-center gap-2 rounded-lg bg-black/20";
  const headerNavInactiveClass = isLightTheme
    ? "border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.05]"
    : "border-transparent text-zinc-400 hover:text-white hover:bg-white/5";
  const btn = (active: boolean) => clsx(TOOLBAR_BUTTON_BASE, active ? TOOLBAR_BUTTON_ACTIVE : TOOLBAR_BUTTON_INACTIVE);

  const th = (label: string, key: SortKey | null, title?: string, left = false) => (
    <th
      key={label}
      title={title}
      onClick={key ? () => onSort(key) : undefined}
      className={clsx(
        "px-2.5 py-2 text-[9px] font-semibold select-none whitespace-nowrap",
        left ? "text-left" : "text-right",
        key && "cursor-pointer hover:text-white",
        key && sortKey === key && "accent-text",
      )}
    >
      {label}{key ? sortMark(key) : ""}
    </th>
  );

  return (
    <div className={clsx("scanner-borderless relative min-h-screen w-full bg-transparent text-zinc-200 font-sans selection:text-white p-4 overflow-x-clip", "accent-selection", isLightTheme && "scanner-light-theme")}>
      <ScannerTableStyles />
      <ScannerThemeStyles />

      <div className="relative z-10 max-w-[1920px] mx-auto space-y-4">
        {/* The header every surface shares - scanner/shell/panels/ScannerHeader. */}
        <ScannerHeader
          scannerShellTitle="OPG•CONTINUUM•SPECTR"
          headerNavGroupClass={headerNavGroupClass}
          headerNavInactiveClass={headerNavInactiveClass}
          navStreamHref="/opg-continuum/stream"
          navScannerHref="/opg-continuum/scanner"
          navSonarHref="/opg-continuum/sonar"
          navScoutHref="/opg-continuum/scout"
          navSpectrHref="/opg-continuum/spectr"
          primaryPanel="spectr"
          showLists
          listMode={lists.listMode}
          ignCount={lists.ignoreSet.size}
          appCount={lists.applySet.size}
          pinCount={lists.pinSet.size}
          showIgnore={lists.showIgnore}
          showApply={lists.showApply}
          showPin={lists.showPin}
          setShowIgnore={lists.setShowIgnore}
          setShowApply={lists.setShowApply}
          setShowPin={lists.setShowPin}
          setModeIgnore={lists.setModeIgnore}
          setModeApply={lists.setModeApply}
          setModePin={lists.setModePin}
          canRun={!(busy)}
          run={() => load(true)}
          busy={busy}
          variantString="Reload the published opgcontinuum_rolling_perf file from the bridge"
        />

        <TickerListPanels lists={lists} />

        {/* The header is the SCOUT header, control for control: the same two components Scout
            mounts - shared/filters/SharedRatingModeRow and shared/filters/SharedClassRow - not a
            second hand-rolled copy of them. This page's own control (SEARCH) sits on its own line
            BELOW the shared rows.

            `setCls` is wrapped rather than passed bare: a useState setter takes SetStateAction<T>,
            which is not a string, and handing it over bare drags the row's class type down to
            plain `string`. */}
        <SharedRatingModeRow
          ratingsIgnored={ratingsIgnored}
          setRatingsIgnored={setRatingsIgnored}
          ratingMode={tableMode}
          setRatingMode={setTableMode}
          frozen={frozen}
          setFrozen={setFrozen}
          coreOnly={coreOnly}
          setCoreOnly={setCoreOnly}
          outcomeRule={outcomeRule}
          setOutcomeRule={setOutcomeRule}
          minRate={minRate}
          setMinRate={setMinRate}
          minTotal={minTotal}
          setMinTotal={(v) => setMinTotal(Math.trunc(v))}
          minAvgPnl={minAvgPnl}
          setMinAvgPnl={setMinAvgPnl}
          switchesInert
          modesInert
          rangesSlot={<FilterRangeBoxes ranges={RATING_RANGE_FIELDS} />}
        />

        <SharedClassRow
          classes={CLASSES.map((c) => ({ key: c.key, label: c.label, title: `Restrict the MINRATE/MINTOTAL gate to ${c.label} only` }))}
          cls={ratingClass}
          setCls={(k) => setRatingClass(k)}
          scopeMode={scopeMode}
          setScopeMode={setScopeMode}
          scopeInert
          outcomeType={outcomeType}
          setOutcomeType={setOutcomeType}
          outcomeInert
          rightSlot={
            <SharedFilterPresetBar
              getConfigJson={() => JSON.stringify({ minSigma, maxSigma })}
              applyConfigJson={(json) => {
                try {
                  const j = JSON.parse(json) as Record<string, unknown>;
                  const txt = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
                  setMinSigma(txt(j.minSigma));
                  setMaxSigma(txt(j.maxSigma));
                  return true;
                } catch {
                  return false; // older build, or hand-edited - leave the filters alone
                }
              }}
              onClear={() => { setMinSigma(""); setMaxSigma(""); }}
              showPanel={showPresetPanel}
              setShowPanel={setShowPresetPanel}
            />
          }
          infoSlot={meta ? (
            <>
              <span>{meta.mostRecentSession ? `through ${meta.mostRecentSession}` : ""}</span>
              {meta.generatedAt && <span>file {meta.generatedAt.slice(0, 16).replace("T", " ")}Z</span>}
            </>
          ) : null}
        />

        {showPresetPanel && (
          <PresetPicker
            kind={SHARED_FILTER_PRESET_API_KIND}
            scope="BOTH"
            sharedFilterOnly
            getCurrentConfigJson={() => JSON.stringify({ minSigma, maxSigma })}
            onApplyPresetJson={(presetJson) => {
              try {
                const j = JSON.parse(presetJson) as Record<string, unknown>;
                const txt = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
                setMinSigma(txt(j.minSigma));
                setMaxSigma(txt(j.maxSigma));
              } catch {
                // older build, or hand-edited - leave the filters alone
              }
            }}
          />
        )}

        {/* The SAME toggle row the Scanner, Sonar and Scout render - shared/filters/FilterFlagsRow. */}
        <FilterFlagsRow
          exclusions={[
            { label: "ITB", value: excludeItb, set: setExcludeItb, title: "Borrow status ITB, as of the newest tape day that knows the ticker. One with NO status is dropped too - unknown is not freely borrowable." },
            { label: "HARD", value: excludeHard, set: setExcludeHard, title: "Borrow status NO (hard to borrow), as of the newest tape day. One with no status is dropped too." },
            { label: "Div", value: excludeDividend, set: setExcludeDividend, title: "No dividend field reaches this page: `Dividend` exists in the live DTO but has never been a column on TapeRowV1, so no tape day carries it. Here to match the Sonar row exactly; holds its state and rejects nothing." },
            { label: "News", value: excludeNews, set: setExcludeNews, title: "The newest tape day marked this ticker as carrying news. The news COUNT is not used: it moves all session, the marker does not." },
            { label: "PTP", value: excludePtp, set: setExcludePtp, title: "PTP (session constant, tape static sidecar)." },
            { label: "SSR", value: excludeSsr, set: setExcludeSsr, title: "The OUTSIDE-HOURS short-sale restriction. Not the intraday trigger, which fires on a -10% move and is not published here." },
            { label: "ETF", value: excludeEtf, set: setExcludeEtf, title: "Drop every ticker the tape says is an ETF (one with no ETF data still passes)." },
            { label: "CRAP", value: excludeCrap, set: setExcludeCrap, title: "Sub-price tickers (session constant, tape static sidecar)." },
            { label: "ANOM", value: excludeAnom, set: setExcludeAnom, title: "The POST-window anomaly set is resolved by the bridge from an episode replay, which a reference table does not have. Here to match the Sonar row exactly; holds its state and rejects nothing." },
          ]}
          report={{ label: "REP", value: excludeReport, set: setExcludeReport, title: "The newest tape day marked this ticker as reporting." }}
          corr={{ label: "CORR", value: false, set: () => {}, title: "Sector-correlation exclusion needs the per-day seed set the Scanner builds from an episode replay; this page has no replay to seed from." }}
          corrThresholdInput={corrThresholdInput}
          setCorrThresholdInput={setCorrThresholdInput}
          corrThreshold={corrThreshold}
          corrStatus={EMPTY_CORR_STATUS}
          regions={[
            { label: "USA", value: includeUsa, set: setIncludeUsa },
            { label: "CHINA", value: includeChina, set: setIncludeChina },
          ]}
          selectsSlot={
            <>
              <MultiSelectFilter label="COUNTRY" options={countryOptions} selected={countries} setSelected={setCountries}
                enabled={countryMode} toggleEnabled={() => setCountryMode((m) => (m === "off" ? "include" : m === "include" ? "exclude" : "off"))} />
              <MultiSelectFilter label="EXCHANGE" options={exchangeOptions} selected={exchanges} setSelected={setExchanges}
                enabled={exchangeMode} toggleEnabled={() => setExchangeMode((m) => (m === "off" ? "include" : m === "include" ? "exclude" : "off"))} />
              <MultiSelectFilter label="SECTOR" options={sectorOptions} selected={sectors} setSelected={setSectors}
                enabled={sectorMode} toggleEnabled={() => setSectorMode((m) => (m === "off" ? "include" : m === "include" ? "exclude" : "off"))} />
            </>
          }
        />

        {/* Below the shared header: the controls that are this page's own. */}
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="SEARCH TICKER…"
            className="h-7 w-40 rounded-lg bg-black/20 px-3 text-[10px] font-mono font-bold uppercase tracking-wide text-zinc-200 placeholder:text-zinc-600 outline-none focus:ring-1 focus:ring-white/20"
          />
        </div>

        {error && (
          <GlassCard className="border-rose-400/25 bg-rose-400/[0.05] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono text-[11px] text-rose-200/85 break-all">{error}</div>
              <button type="button" onClick={() => load(false)} className={clsx(TOOLBAR_BUTTON_BASE, TOOLBAR_BUTTON_INACTIVE)}>RETRY</button>
            </div>
          </GlassCard>
        )}
        {busy && !error && (
          <GlassCard hoverable={false} className="px-4 py-3">
            <div className="font-mono text-[11px] text-zinc-500">
              {meta ? "loading…" : "loading — the first request after a bridge restart downloads and parses the published file…"}
            </div>
          </GlassCard>
        )}

        {meta && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <SummaryMetricCard label="TICKERS" value={`${sorted.length.toLocaleString("en-US")} / ${meta.tickers.length.toLocaleString("en-US")}`} valueClassName="text-zinc-200" />
              <SummaryMetricCard label="SESSIONS SEEN" value={meta.recentDates.length.toLocaleString("en-US")} valueClassName="text-zinc-200" />
              <SummaryMetricCard label="MOST RECENT" value={meta.mostRecentSession ?? "—"} valueClassName="text-zinc-200" />
              <SummaryMetricCard label="MIN DEV" value={fx(meta.minDev, 2)} valueClassName="text-zinc-200" />
            </div>

            <GlassCard hoverable={false} className="overflow-hidden p-0">
              <div className="max-h-[78vh] overflow-auto">
                <table className="w-full border-collapse font-mono text-[11px]">
                  <thead className="sticky top-0 z-10 bg-[#090a0f]/90 backdrop-blur">
                    <tr className="tracking-[0.1em] text-zinc-500">
                      {th("TICKER", "ticker", undefined, true)}
                      {th("COUNTRY", "country", undefined, true)}
                      {th("SECTOR", "sector", undefined, true)}
                      <th className="px-2.5 py-2 text-right text-[9px] font-semibold whitespace-nowrap">ETF</th>
                      {th("SIGMA", "sigma", "static per-ticker dispersion figure")}
                      {th("LAMBDA", null, "std(ddof=1) of the raw 09:30-open-print reading")}
                      {th("α LONG", "alphaPos", "modal |09:20-09:25 signal reading| on positive deviations — Continuum buys strength, so pos pairs with LONG")}
                      {th("α SHORT", "alphaNeg", "modal |09:20-09:25 signal reading| on negative deviations — Continuum sells weakness, so neg pairs with SHORT")}
                      {CLASSES.map((c) => (
                        <React.Fragment key={c.key}>
                          <th className="px-2.5 py-2 text-right text-[9px] font-semibold whitespace-nowrap" title={`${c.label} published win rate, LONG side (pos) — rate / total situations`}>{c.label} LONG</th>
                          <th className="px-2.5 py-2 text-right text-[9px] font-semibold whitespace-nowrap" title={`${c.label} published win rate, SHORT side (neg) — rate / total situations`}>{c.label} SHORT</th>
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.slice(0, shown).map((t: OPGContinuumTicker) => (
                      <tr key={t.t} className="border-t border-white/[0.04] hover:bg-white/[0.03]">
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-left font-bold text-zinc-100">{t.t}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-left text-zinc-500">{t.country ?? "—"}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-left text-zinc-500">{t.sector ?? "—"}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-right text-zinc-500">{t.etf === true ? "YES" : t.etf === false ? "—" : "?"}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-right text-zinc-300">{fx(t.sigma, 2)}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-right text-zinc-500">{fx(t.lambda, 2)}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-right text-zinc-500">{fx(t.alphaPos, 2)}</td>
                        <td className="whitespace-nowrap px-2.5 py-[5px] text-right text-zinc-500">{fx(t.alphaNeg, 2)}</td>
                        {CLASSES.map((c) => (
                          <React.Fragment key={c.key}>
                            <td className="whitespace-nowrap px-2.5 py-[5px] text-right"><RatingCell rating={t.rating[c.key].pos} /></td>
                            <td className="whitespace-nowrap px-2.5 py-[5px] text-right"><RatingCell rating={t.rating[c.key].neg} /></td>
                          </React.Fragment>
                        ))}
                      </tr>
                    ))}
                    {sorted.length === 0 && (
                      <tr>
                        <td colSpan={8 + CLASSES.length * 2} className="px-4 py-10 text-center text-[11px] text-zinc-600">
                          No ticker matches these filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {sorted.length > shown && (
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.04] px-3 py-2 text-[10px] font-mono text-zinc-500">
                  <span>showing {shown.toLocaleString("en-US")} of {sorted.length.toLocaleString("en-US")}</span>
                  <button type="button" onClick={() => setShown((n) => n + PAGE_ROWS)} className={clsx(TOOLBAR_BUTTON_BASE, TOOLBAR_BUTTON_INACTIVE)}>
                    SHOW MORE
                  </button>
                </div>
              )}
            </GlassCard>
          </>
        )}
      </div>
    </div>
  );
}
