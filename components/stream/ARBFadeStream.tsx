"use client";

import ARBFadeScanner from "../scanner/ARBFadeScanner";
import StreamPageContainer from "./StreamPageContainer";

type ARBFadeStreamProps = {
  /** Distinct identity per parallel strategy. Defaults to the historical "stream.arbitrage". */
  instanceId?: string;
  /** Arbitration priority — HIGHER WINS when two strategies want the same ticker. */
  strategyPriority?: number;
  strategyLabel?: string;
  lsKeyPrefix?: string;
  headerTitle?: string;
  caesarEntryStopTime?: string;
};

export default function ARBFadeStream(props: ARBFadeStreamProps = {}) {
  return <StreamPageContainer {...props} ScannerComponent={ARBFadeScanner} />;
}
