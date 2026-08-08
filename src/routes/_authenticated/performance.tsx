import { createFileRoute } from "@tanstack/react-router";
import { Gauge } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/performance")({
  head: () => ({
    meta: [
      { title: "Performance — PeakPoint Operations Platform" },
      { name: "description", content: "Flexible performance metrics and reviews." },
    ],
  }),
  component: PerformancePage,
});

function PerformancePage() {
  return (
    <ModulePlaceholder
      icon={Gauge}
      title="Performance"
      description="Flexible performance metrics and reviews."
      phase="Phase 3"
      capabilities={[
        "Per-campaign metric definitions",
        "Review periods and scoring",
        "Manager feedback",
        "Performance history per employee",
        "Team and campaign roll-ups",
      ]}
    />
  );
}
