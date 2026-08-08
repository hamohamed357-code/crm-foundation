import { createFileRoute } from "@tanstack/react-router";
import { BarChart3 } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports — PeakPoint Operations Platform" },
      { name: "description", content: "Operational and business reporting." },
    ],
  }),
  component: ReportsPage,
});

function ReportsPage() {
  return (
    <ModulePlaceholder
      icon={BarChart3}
      title="Reports"
      description="Operational and business reporting."
      phase="Phase 4"
      capabilities={[
        "Employee and headcount statistics",
        "Attendance statistics",
        "Campaign and team performance",
        "Recruitment funnel statistics",
        "Client statistics",
        "Exportable tables and charts",
      ]}
    />
  );
}
