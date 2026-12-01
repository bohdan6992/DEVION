"use client";

import ARBRideScanner from "../scanner/ARBRideScanner";
import StreamPageContainer from "./StreamPageContainer";

type ARBRideStreamProps = {
  /** Distinct identity per parallel strategy. Defaults to the historical "stream.arbitrageride". */
  instanceId?: string;
  /** Arbitration priority — HIGHER WINS when two strategies want the same ticker. */
  strategyPriority?: number;
  strategyLabel?: string;
  lsKeyPrefix?: string;
  headerTitle?: string;
  caesarEntryStopTime?: string;
  navStreamHref?: string;
  navScannerHref?: string;
  navSonarHref?: string;
};

// The default has to be applied HERE. StreamPageContainer falls back to ARB•FADE's own identity
// ("stream.arbitrage") when nothing is passed, and that identity is what picks the bridge screen
// (/api/stream/screen/arbitrage), the strategyId every start/stop is posted under, and the
// localStorage namespace. This component used to document the "stream.arbitrageride" default and
// never set it, so the RIDE page ran as FADE: it listed FADE's signals on the same side and shared
// FADE's saved toolbar/automation state (found 2026-12-01 — the same tickers, both SHORT, on two
// strategies that must trade opposite sides).
const RIDE_STREAM_PREFIX = "stream.arbitrageride";

export default function ARBRideStream(props: ARBRideStreamProps = {}) {
  return (
    <StreamPageContainer
      lsKeyPrefix={RIDE_STREAM_PREFIX}
      instanceId={props.instanceId ?? props.lsKeyPrefix ?? RIDE_STREAM_PREFIX}
      headerTitle="ARB•RIDE•STREAM"
      {...props}
      ScannerComponent={ARBRideScanner}
    />
  );
}
