import dynamic from "next/dynamic";
import { getLiveStrategy } from "@/lib/strategies/registry";

const STRATEGY = getLiveStrategy("opgresist")!;

// Same arrangement as pages/opg-reversal/stream.tsx: the shared stream shell around OPG•Resist's own
// scanner, which carries the bin rating and the live-dispatch wiring.
const OpenDoorStreamPageContainer = dynamic(
  () => import("@/components/stream/OpenDoorStreamPageContainer"),
  { ssr: false }
);

const OPGResistScanner = dynamic(() => import("@/components/scanner/OPGResistScanner"), { ssr: false });

export default function OPGResistStreamPage() {
  return (
    <OpenDoorStreamPageContainer
      lsKeyPrefix={STRATEGY.storage.streamPrefix}
      strategyPriority={STRATEGY.priority}
      headerTitle="OPG•RESIST•STREAM"
      navStreamHref={STRATEGY.nav.stream}
      navScannerHref={STRATEGY.nav.scanner}
      navSonarHref={STRATEGY.nav.sonar}
      ScannerComponent={OPGResistScanner}
    />
  );
}
