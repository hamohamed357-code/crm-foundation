import { createFileRoute } from "@tanstack/react-router";
import { Megaphone } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/campaigns")({
  head: () => ({
    meta: [
      { title: "Campaigns — PeakPoint Operations Platform" },
      { name: "description", content: "Outsourcing campaigns delivered for clients." },
    ],
  }),
  component: CampaignsPage,
});

function CampaignsPage() {
  return (
    <ModulePlaceholder
      icon={Megaphone}
      title="Campaigns"
      description="Outsourcing campaigns delivered for clients."
      phase="Phase 2"
      capabilities={[
        "Campaign profiles linked to a client",
        "Required versus assigned agents",
        "Team leader and shift coverage",
        "Start and end dates with status",
        "Linked teams, employees and performance",
      ]}
    />
  );
}
