import dynamic from "next/dynamic";

// Client-only: the page reads the bridge's published scout meta from the browser, so there is
// nothing useful to render on the server.
const ARBRideSpectr = dynamic(() => import("@/components/spectr/ARBRideSpectr"), { ssr: false });

export default function ARBRideSpectrPage() {
  return <ARBRideSpectr />;
}
