import type { PaperArbSession, PaperArbSizingMode, TapeArbSide } from "./types";

// =========================
// UTILS
// =========================
export function isNum(x: any): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

export function num(x: number | null | undefined, digits = 2): string {
  if (x === null || x === undefined) return "-";
  if (!Number.isFinite(x)) return "-";
  return x.toFixed(digits);
}

export function numSpaced(x: number | null | undefined, digits = 2): string {
  if (x === null || x === undefined) return "-";
  if (!Number.isFinite(x)) return "-";
  const fixed = x.toFixed(digits);
  const [intPart, fracPart] = fixed.split(".");
  const sign = intPart.startsWith("-") ? "-" : "";
  const absInt = sign ? intPart.slice(1) : intPart;
  const grouped = absInt.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return fracPart != null ? `${sign}${grouped}.${fracPart}` : `${sign}${grouped}`;
}

export function intn(x: number | null | undefined): string {
  if (x === null || x === undefined) return "-";
  if (!Number.isFinite(x)) return "-";
  return String(Math.trunc(x));
}

export function numOrNull(x: any): number | null {
  if (typeof x === "number" && Number.isFinite(x)) return x;
  if (typeof x === "string") {
    const n = Number(x.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function optNumOrNull(v: any): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const normalized = typeof v === "string" ? v.trim().replace(",", ".") : v;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function minuteIdxToClockLabel(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "-";
  const idx = Math.trunc(x);
  const totalMin = idx; // absolute NY minute-of-day, e.g. 570 => 09:30
  const hh = Math.floor((((totalMin % 1440) + 1440) % 1440) / 60)
    .toString()
    .padStart(2, "0");
  const mm = ((((totalMin % 1440) + 1440) % 1440) % 60).toString().padStart(2, "0");
  return `${hh}:${mm}`;
}

export function clampInt(x: any, def = 0) {
  const v = Number(x);
  if (!Number.isFinite(v)) return def;
  return Math.trunc(v);
}

export function clampNumber(x: any, def = 0) {
  const v = Number(x);
  return Number.isFinite(v) ? v : def;
}

export function normalizeScannerSizeValue(mode: PaperArbSizingMode, value: number | null | undefined) {
  const raw = Math.abs(clampNumber(value, mode === "Tier" ? 1 : 1000));
  if (mode === "Tier") return Math.max(1, Math.round(raw));
  return Math.max(1000, Math.round(raw / 1000) * 1000);
}

export function stepScannerSizeValue(mode: PaperArbSizingMode, value: number, delta: number) {
  if (mode === "Tier") return normalizeScannerSizeValue(mode, value + delta);
  return normalizeScannerSizeValue(mode, value + (delta * 1000));
}

export function formatScannerSizeValue(mode: PaperArbSizingMode, value: number) {
  const normalized = normalizeScannerSizeValue(mode, value);
  return mode === "Notional" ? String(Math.trunc(normalized)) : String(Math.trunc(normalized));
}

export function normalizeDilutionStepValue(value: number | null | undefined) {
  const raw = Math.abs(clampNumber(value, 0.3));
  if (raw <= 0) return 0.3;
  return Math.round(raw * 1000) / 1000;
}

export function normalizeMaxAddsValue(value: number | null | undefined) {
  const raw = Math.trunc(clampNumber(value, 3));
  if (!Number.isFinite(raw)) return 3;
  return Math.max(0, Math.min(9, raw));
}

export function stepDilutionStepValue(value: number, delta: number) {
  return normalizeDilutionStepValue(value + (delta * 0.1));
}

export function formatDilutionStepValue(value: number) {
  return normalizeDilutionStepValue(value).toFixed(1).replace(/\.0$/, "");
}

export function splitList(s: string): string[] {
  return (s ?? "")
    .split(/[\s,;]+/g)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function splitListUpper(s: string): string[] {
  return splitList(s).map((x) => x.toUpperCase());
}

export function normalizeTicker(raw: string): string | null {
  const tk = (raw || "").trim().toUpperCase().replace(/"/g, "");
  if (!tk) return null;
  if (!/^[A-Z0-9.\-]+$/.test(tk)) return null;
  return tk;
}

export function parseTickersFromCsv(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (!lines.length) return [];

  const detectDelim = (line: string) =>
    (line.match(/;/g) || []).length > (line.match(/,/g) || []).length ? ";" : ",";

  const delim = detectDelim(lines[0]);
  const header = lines[0].split(delim).map((x) => x.trim().toLowerCase());
  const tickerIdx = header.findIndex((h) => h === "ticker");
  const start = tickerIdx !== -1 ? 1 : 0;

  const out: string[] = [];
  for (let i = start; i < lines.length; i++) {
    const parts = lines[i].split(delim).map((x) => x.trim());
    const raw = tickerIdx !== -1 ? parts[tickerIdx] : parts[0];
    const tk = normalizeTicker(raw || "");
    if (tk) out.push(tk);
  }
  return Array.from(new Set(out));
}

export function tickerKey(x: string | null | undefined): string {
  return String(x ?? "").trim().toUpperCase();
}

export function buildRangeValues(min: number, max: number, step: number): number[] {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const st = Math.max(0.0001, step);
  const out: number[] = [];
  for (let v = lo; v <= hi + st * 0.5; v += st) out.push(Number(v.toFixed(4)));
  return Array.from(new Set(out));
}

export function normalizeSide(
  side: TapeArbSide
): { label: "Long" | "Short" | string; isLong: boolean | null } {
  if (side === 0) return { label: "Long", isLong: true };
  if (side === 1) return { label: "Short", isLong: false };
  const s = String(side ?? "").trim();
  const low = s.toLowerCase();
  if (low.includes("long")) return { label: "Long", isLong: true };
  if (low.includes("short")) return { label: "Short", isLong: false };
  return { label: s.length ? s : "-", isLong: null };
}

export function getBestParams(row: any) {
  return row?.best_params ?? row?.bestParams ?? row?.BestParams ?? row?.best_params_row ?? null;
}

export function safeObj(value: any): Record<string, any> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

export function toYmd(d: string) {
  // minimal client guard; server validates too
  return /^\d{4}-\d{2}-\d{2}$/.test(d);
}

export function fmtHms(d: Date | null): string {
  if (!d) return "";
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  const ss = d.getSeconds().toString().padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function sessionTimeChartRange(session: PaperArbSession): { from: number; to: number } {
  switch (session) {
    // ARB's overnight class set (2026-11-26). BLUE now starts in the evening like PRE - it used to
    // start at 00:00, which cut the 21:00-23:59 half of its own births off the left edge - and each
    // 930 variant shares its births with BLUE/ARK but runs to the 09:30 mark instead of its own close.
    // The axis is the span an event can live in: ACTIVE stops at its class's own deadline,
    // PASSIVE always runs to the 09:30 mark.
    case "PRE":
    case "PRE_ACT":
    case "PRE_PAS":  return { from: -180, to: 570 }; // 21:00 (prior day) -> 09:30
    case "BLUE":
    case "BLUE_ACT": return { from: -180, to: 240 }; // 21:00 (prior day) -> 04:00
    case "BLUE_PAS": return { from: -180, to: 570 }; // the same births, held to the open
    case "ARK":
    case "ARK_ACT":  return { from: 240, to: 540 };  // 04:00 -> 09:00
    case "ARK_PAS":  return { from: 240, to: 570 };  // the same births, held to the open
    // No longer ARB rating classes, kept so a chart drawn from a legacy saved session still gets a
    // sensible axis instead of falling through to the whole day.
    case "OPEN":  return { from: 570, to: 600 };
    case "INTRA": return { from: 600, to: 959 };
    case "POST":  return { from: 960, to: 1199 };
    default:      return { from: 0, to: 1199 };
  }
}

/**
 * MINRATE is STORED as a fraction (0.6) and SHOWN as a percent (60).
 *
 * The storage side is not a preference: every bridge gate compares it against a published
 * win_rate that lives in 0..1, so a 60 on the wire would reject every ticker that exists. These
 * two functions are the only place the two representations meet - keep the conversion here rather
 * than inline in thirty toolbars, or one of them will eventually send the wrong one.
 */
export function ratePctFromFraction(v: any): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  // rounded, because 0.65 * 100 is 65.00000000000001 and the box would show that
  return Math.round(n * 1000) / 10;
}

/** The inverse: what the user typed as a percent, back to the fraction that is stored and sent. */
export function ratePctToFraction(raw: any): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n * 10) / 1000);
}

/**
 * A session date as people read it: `13.08`, or `13.08.2026` when the year matters.
 *
 * The notebooks publish session dates compactly (`20260813`) and the older files use dashes, so
 * both spellings reach the UI. Printing the raw key is what put `20260813` on a chart axis and in
 * the SESSIONS line; this is the one place that decides how a session date looks.
 */
export function fmtSessionDate(raw: string | null | undefined, withYear = false): string {
  const t = String(raw ?? "").trim();
  const m = t.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (!m) return t;
  const [, y, mo, d] = m;
  return withYear ? `${d}.${mo}.${y}` : `${d}.${mo}`;
}
