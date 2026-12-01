import dynamic from "next/dynamic";
import { getLiveStrategy } from "@/lib/strategies/registry";

const STRATEGY = getLiveStrategy("arbitrageride")!;

const ARBRideStream = dynamic(
  () => import("@/components/stream/ARBRideStream"),
  { ssr: false }
);

export default function Page() {
  // strategyPriority is the tie-breaker the bridge uses when this strategy and another one want
  // the same ticker at the same minute boundary — HIGHER WINS. It comes from the registry, which
  // rejects duplicate priorities at module load, so distinctness is enforced rather than asked for
  // in a comment.
  //
  // lsKeyPrefix / instanceId come from the registry too. Left out, the stream shell falls back to
  // ARB•FADE's own identity ("stream.arbitrage"), and this page then shows FADE's signals under
  // FADE's strategy id — see ARBRideStream.tsx.
  return (
    <ARBRideStream
      strategyPriority={STRATEGY.priority}
      instanceId={STRATEGY.bridgeStrategyId}
      lsKeyPrefix={STRATEGY.storage.streamPrefix}
      navStreamHref={STRATEGY.nav.stream}
      navScannerHref={STRATEGY.nav.scanner}
      navSonarHref={STRATEGY.nav.sonar}
    />
  );
}
