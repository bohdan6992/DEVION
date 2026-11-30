import { bridgeUrl } from "./bridgeBase";
import type { MarketTypeKey } from "./marketType";

/**
 * STREAM's MARKET TYPE gate, pushed to the bridge (GET/PUT /api/stream/market-type-gate/{strategyId}).
 *
 * `allowed` is the same list the MARKET toggle already produces for the scanner request: the market types
 * the strategy may enter on. Empty = no restriction. From 09:19 ET (when the day's type is read from the
 * tape) the bridge cancels an entry / add on a day whose type is not in the list; exits are never touched.
 * Best-effort, like every other live-params push: a failure leaves whatever the bridge last received.
 */
export async function pushStreamMarketTypeGate(bridgeStrategyId: string, allowed: readonly MarketTypeKey[]): Promise<boolean> {
  try {
    const response = await fetch(bridgeUrl(`/api/stream/market-type-gate/${encodeURIComponent(bridgeStrategyId)}`), {
      method: "PUT",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowed }),
    });
    if (!response.ok) return false;
    const json = await response.json().catch(() => ({}));
    return json?.ok !== false;
  } catch {
    return false;
  }
}

export async function fetchStreamMarketTypeGate(bridgeStrategyId: string): Promise<MarketTypeKey[] | null> {
  try {
    const response = await fetch(bridgeUrl(`/api/stream/market-type-gate/${encodeURIComponent(bridgeStrategyId)}`), { cache: "no-store" });
    if (!response.ok) return null;
    const json = await response.json().catch(() => ({}));
    return Array.isArray(json?.allowed) ? (json.allowed as MarketTypeKey[]) : null;
  } catch {
    return null;
  }
}
