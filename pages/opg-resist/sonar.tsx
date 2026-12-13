import dynamic from "next/dynamic";

const OPGResistSonar = dynamic(
  () => import("@/components/sonar/OPGResistSonar"),
  { ssr: false }
);

export default function OPGResistSonarPage() {
  return <OPGResistSonar />;
}
