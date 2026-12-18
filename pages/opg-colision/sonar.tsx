import dynamic from "next/dynamic";

const OPGColisionSonar = dynamic(() => import("@/components/sonar/OPGColisionSonar"), { ssr: false });

export default function OPGColisionSonarPage() {
  return <OPGColisionSonar />;
}
