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
};

export default function ARBRideStream(props: ARBRideStreamProps = {}) {
  return <StreamPageContainer {...props} ScannerComponent={ARBRideScanner} />;
}
