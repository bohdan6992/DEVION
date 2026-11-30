// pages/signals/[strategy].tsx
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import React from "react";

const ARBFadeSonar = dynamic(
  () => import("@/components/sonar/ARBFadeSonar"),
  { ssr: false, loading: () => null }
);

const OpenDoorTerminal = dynamic(
  () => import("@/components/sonar/OpenDoorSonar"),
  { ssr: false, loading: () => null }
);

export default function StrategySignalsPage() {
  const router = useRouter();
  if (!router.isReady) return null;

  const strategy = String(router.query.strategy ?? "").toLowerCase();

  return (
    <main className="w-full">
      <React.Suspense fallback={null}>
        {strategy === "arbitrage" ? (
          <ARBFadeSonar />
        ) : strategy === "opendoor" ? (
          <OpenDoorTerminal />
        ) : null}
      </React.Suspense>
    </main>
  );
}
