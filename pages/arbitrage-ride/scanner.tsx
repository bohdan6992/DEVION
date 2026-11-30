import dynamic from "next/dynamic";

const ARBRideScanner = dynamic(
  () => import("@/components/scanner/ARBRideScanner"),
  { ssr: false }
);

export default function Page() {
  return <ARBRideScanner initialPrimaryPanel="scanner" />;
}
