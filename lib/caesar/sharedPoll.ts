"use client";

/**
 * One fetch loop per key, no matter how many components ask for it.
 *
 * Root cause found live 2026-09-09: `useMarketMakerWindow()` is called from BOTH CaesarControlBar
 * AND CaesarWindowBinding (two separate hook instances, two independent setInterval polls of
 * /status), and /api/execution/tradingapp/positions is polled independently by BOTH
 * CaesarPositions AND CaesarCharts. With two strategies also each running their own
 * heartbeat/state loops, a single Caesar tab had 8+ independent interval-driven pollers all
 * hitting http://localhost:5197 — which, being plain http (HTTP/1.1, not h2), caps Chrome at 6
 * concurrent connections PER ORIGIN. Requests past that cap don't fail outright — they sit
 * "pending" in the browser with no request line ever sent ("Provisional headers are shown", empty
 * response), until something frees a slot or fetchWithTimeout's own abort fires first — which is
 * exactly the "signal is aborted without reason" error the UI showed, even though a bare curl to
 * the same endpoint answered in milliseconds the whole time.
 *
 * The fix is not a longer timeout — it's fewer concurrent requests. This turns any number of
 * subscribers into exactly one fetch loop per (key, intervalMs): the first subscriber starts it,
 * the last unsubscribing stops it, and every subscriber gets the same result at the same time.
 */

type Fetcher<T> = () => Promise<T>;
type Listener<T> = (value: T | null, error: string | null) => void;

type Channel<T> = {
  value: T | null;
  error: string | null;
  listeners: Set<Listener<T>>;
  timer: number | null;
  inFlight: boolean;
  consecutiveFailures: number;
  visibilityHandler: (() => void) | null;
  onlineHandler: (() => void) | null;
  // Sonar payloads are often identical across adjacent 3s ticks. Keep the last
  // delivered payload signature so React subscribers are not woken up for no-op ticks.
  lastDeliveredSignature: string | null;
  lastDeliveredError: string | null;
};

/**
 * A single missed tick right after mount — the moment SSE connections are still being established
 * and several pollers fire their first request together — is not "down", it is normal startup
 * contention that the very next tick (ERROR_THRESHOLD * intervalMs away, a few seconds) clears on
 * its own. Surfacing it immediately painted "BRIDGE DOWN" on a bridge that answered in 3ms the
 * whole time, every single time the page loaded. Requiring a few CONSECUTIVE failures before
 * reporting one is the fix: a real outage still surfaces, just not on its first, most easily
 * transient tick.
 */
const ERROR_THRESHOLD = 2;

const channels = new Map<string, Channel<any>>();

function getChannel<T>(key: string): Channel<T> {
  let ch = channels.get(key);
  if (!ch) {
    ch = {
      value: null,
      error: null,
      listeners: new Set(),
      timer: null,
      inFlight: false,
      consecutiveFailures: 0,
      visibilityHandler: null,
      onlineHandler: null,
      lastDeliveredSignature: null,
      lastDeliveredError: null,
    };
    channels.set(key, ch);
  }
  return ch;
}

function sonarSignature(value: unknown): string {
  if (!value || typeof value !== "object") return String(value ?? "null");
  const snapshot = value as { rows?: unknown; items?: unknown };
  // `rows` drives approval and `items` drives the displayed detail cards. Other
  // fields are status/diagnostic metadata and must not cause a full UI repaint.
  return JSON.stringify([snapshot.rows ?? null, snapshot.items ?? null]);
}

async function tick<T>(key: string, fetcher: Fetcher<T>) {
  const ch = getChannel<T>(key);
  if (ch.inFlight) return; // never stack a second poll of the SAME key on an unfinished one
  ch.inFlight = true;
  try {
    const value = await fetcher();
    ch.value = value;
    ch.error = null;
    ch.consecutiveFailures = 0;
  } catch (e: any) {
    ch.consecutiveFailures += 1;
    // Below threshold: keep the last good value on screen and say nothing was wrong yet — see
    // ERROR_THRESHOLD's doc comment.
    if (ch.consecutiveFailures >= ERROR_THRESHOLD) {
      ch.error = String(e?.message ?? e);
    }
  } finally {
    ch.inFlight = false;
    const isSonar = key.startsWith("sonar-");
    const signature = isSonar ? sonarSignature(ch.value) : null;
    const changed = !isSonar || signature !== ch.lastDeliveredSignature || ch.error !== ch.lastDeliveredError;
    if (changed) {
      ch.lastDeliveredSignature = signature;
      ch.lastDeliveredError = ch.error;
      for (const listener of ch.listeners) listener(ch.value, ch.error);
    }
    if (ch.listeners.size === 0 && ch.timer == null && channels.get(key) === ch) {
      channels.delete(key);
    }
  }
}

/**
 * Subscribe to a shared poll. The underlying fetch loop is created on the first subscriber for
 * `key` and torn down when the last one unsubscribes — every other subscriber in between just
 * receives the same result, with no extra network traffic of its own.
 */
export function subscribeSharedPoll<T>(
  key: string,
  fetcher: Fetcher<T>,
  intervalMs: number,
  listener: Listener<T>,
): () => void {
  const ch = getChannel<T>(key);
  ch.listeners.add(listener);

  // Sonar snapshots are the live signal surface. Their server-side universe cache is refreshed
  // every 3s, so polling them more slowly than that makes the UI visibly lag behind the data while
  // polling faster only repeats the same cached snapshot. Keep the cadence centralized here so
  // every Sonar gets the same real-time contract without 20+ components each carrying a separate
  // timing constant. Other channels keep their requested cadence.
  const effectiveIntervalMs = key.startsWith("sonar-") ? 3_000 : intervalMs;

  // A subscriber joining after the channel already has data should see it immediately, not wait
  // for the next tick — otherwise a component that mounts between ticks renders "loading" for up
  // to `intervalMs` for no reason.
  if (ch.value !== null || ch.error !== null) {
    listener(ch.value, ch.error);
  }

  if (ch.timer == null) {
    void tick(key, fetcher);
    // A hidden tab draws nothing, so it fetches nothing; the next tick after it is shown catches up.
    ch.timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void tick(key, fetcher);
    }, effectiveIntervalMs);

    // Do not wait for the next interval after a tab becomes visible or the network comes back.
    // The in-flight guard still guarantees that these events cannot create duplicate requests.
    ch.visibilityHandler = () => {
      if (document.visibilityState === "visible") void tick(key, fetcher);
    };
    ch.onlineHandler = () => void tick(key, fetcher);
    document.addEventListener("visibilitychange", ch.visibilityHandler);
    window.addEventListener("online", ch.onlineHandler);
  }

  return () => {
    ch.listeners.delete(listener);
    if (ch.listeners.size === 0 && ch.timer != null) {
      window.clearInterval(ch.timer);
      ch.timer = null;
      if (ch.visibilityHandler) document.removeEventListener("visibilitychange", ch.visibilityHandler);
      if (ch.onlineHandler) window.removeEventListener("online", ch.onlineHandler);
      ch.visibilityHandler = null;
      ch.onlineHandler = null;
    }
    if (ch.listeners.size === 0 && !ch.inFlight && ch.timer == null && channels.get(key) === ch) {
      channels.delete(key);
    }
  };
}

/**
 * Runs one extra tick for `key` right now, instead of waiting out the rest of its interval —
 * for the moment the operator just changed something THIS tab pushed (a toolbar save) and wants
 * the list it drives to catch up immediately rather than up to `intervalMs` later. Reuses `tick`
 * itself, so the same inFlight guard applies: a tick already in progress is not duplicated, this
 * one is simply skipped (the in-progress one will carry the fresh value anyway). A safe no-op if
 * nothing is currently subscribed to `key` — tick() always writes to the channel caller and
 * callee agree on by name, polling or not.
 */
export function forceSharedPollNow<T>(key: string, fetcher: Fetcher<T>): void {
  if (!channels.has(key)) return;
  void tick(key, fetcher);
}
