import dynamic from "next/dynamic";

const OPGColisionScanner = dynamic(() => import("@/components/scanner/OPGColisionScanner"), { ssr: false });

export default function OPGColisionScannerPage() {
  return <OPGColisionScanner />;
}
