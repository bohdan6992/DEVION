"use client";

/**
 * Caesar's live view is deliberately backend-only.
 *
 * ServerStrategyHostedService and the special OPG Rootation hosted service process signals,
 * entries and exits without any browser tab. Caesar only renders the bridge's decision log here.
 * Keeping full StreamPageContainer trees out of this page is important for two reasons: it keeps
 * Caesar light, and it makes the lifecycle invariant explicit — closing Caesar cannot stop or
 * duplicate a strategy engine.
 */

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { CAESAR_SEGMENTS, nyAxisMinutesNow, type CaesarSegmentKey } from "@/lib/caesar/schedule";

// The log is a read-only view over the bridge's shared engine-status channel.
const CaesarTerminal = dynamic(() => import("./CaesarTerminal"), { ssr: false });

function activeSegment(nowMin: number | null): CaesarSegmentKey | null {
  if (nowMin === null) return null;
  for (const segment of CAESAR_SEGMENTS) {
    if (nowMin >= segment.fromMin && nowMin < segment.toMin) return segment.key;
  }
  return null;
}

export default function CaesarRunners() {
  const [nowMin, setNowMin] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNowMin(nyAxisMinutesNow());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="mt-3">
      <CaesarTerminal segment={activeSegment(nowMin)} />
    </div>
  );
}
