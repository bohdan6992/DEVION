import dynamic from "next/dynamic";

const OPGResistScanner = dynamic(
  () => import("@/components/scanner/OPGResistScanner"),
  { ssr: false }
);

export default function OPGResistScannerPage() {
  return <OPGResistScanner />;
}
