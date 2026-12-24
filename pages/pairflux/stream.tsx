import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { getLiveStrategy } from "@/lib/strategies/registry";

const STRATEGY = getLiveStrategy("pairflux")!;

// The stream SHELL is shared; the scanner inside it is PairFlux's, because that is what carries the
// pair rule and the ratings. Same arrangement as pages/openride/stream.tsx.
const PairFluxStream = dynamic(() => import("@/components/stream/PairFluxStream"), { ssr: false });

export default function PairFluxStreamPage() {
  // Opened from a Caesar segment card (?segment=pre|open|intra): that segment keeps its own settings.
  const router = useRouter();
  if (!router.isReady) return null;
  const q = String(router.query.segment ?? "").toLowerCase();
  const segment = q === "pre" || q === "open" || q === "intra" ? q : null;
  return (
    <PairFluxStream
      key={segment ?? "default"}
      segment={segment}
      instanceId={STRATEGY.bridgeStrategyId}
      strategyPriority={STRATEGY.priority}
      strategyLabel="PAIRFLUX"
      lsKeyPrefix={segment ? `${STRATEGY.storage.streamPrefix}.${segment}` : STRATEGY.storage.streamPrefix}
      headerTitle="PAIRFLUX•STREAM"
    />
  );
}
