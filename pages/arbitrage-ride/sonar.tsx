import dynamic from "next/dynamic";

// Dedicated page (unlike ARB•FADE, which shares pages/signals/[strategy].tsx) — the clean
// dedicated-folder convention this new strategy gets, per lib/strategies/registry.ts's own
// arbitrageride entry (nav.sonar: "/arbitrage-ride/sonar").
const ARBRideSonar = dynamic(
  () => import("@/components/sonar/ARBRideSonar"),
  { ssr: false, loading: () => null }
);

export default function Page() {
  return <ARBRideSonar />;
}
