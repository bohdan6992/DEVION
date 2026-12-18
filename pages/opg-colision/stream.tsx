import dynamic from "next/dynamic";
import { getLiveStrategy } from "@/lib/strategies/registry";

const STRATEGY = getLiveStrategy("opgcolision")!;

// Same shared stream shell as OPG•Reversal. OPG•COLISION sends no orders: its scanner wires every
// order and queue action of the view to a no-op and puts its own board into the SIGNALS card.
const OpenDoorStreamPageContainer = dynamic(
  () => import("@/components/stream/OpenDoorStreamPageContainer"),
  { ssr: false }
);

const OPGColisionScanner = dynamic(() => import("@/components/scanner/OPGColisionScanner"), { ssr: false });

export default function OPGColisionStreamPage() {
  return (
    <OpenDoorStreamPageContainer
      lsKeyPrefix={STRATEGY.storage.streamPrefix}
      strategyPriority={STRATEGY.priority}
      headerTitle="OPG•COLISION•STREAM"
      navStreamHref={STRATEGY.nav.stream}
      navScannerHref={STRATEGY.nav.scanner}
      navSonarHref={STRATEGY.nav.sonar}
      ScannerComponent={OPGColisionScanner}
    />
  );
}
