import dynamic from "next/dynamic";

const ARBFadeAuto = dynamic(
  () => import("@/components/auto/ARBFadeAuto"),
  { ssr: false }
);

export default function AutoPage() {
  return <ARBFadeAuto />;
}
