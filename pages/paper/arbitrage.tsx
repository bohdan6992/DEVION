import dynamic from "next/dynamic";

const ARBFadeScanner = dynamic(
  () => import("@/components/scanner/ARBFadeScanner"),
  { ssr: false }
);

export default function Page() {
  return <ARBFadeScanner initialPrimaryPanel="scanner" />;
}
