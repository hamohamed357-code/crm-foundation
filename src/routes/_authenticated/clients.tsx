import { createFileRoute } from "@tanstack/react-router";
import { Building2 } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/clients")({
  head: () => ({
    meta: [
      { title: "Clients — PeakPoint Operations Platform" },
      { name: "description", content: "Client accounts and their relationship with PeakPoint." },
    ],
  }),
  component: ClientsPage,
});

function ClientsPage() {
  return (
    <ModulePlaceholder
      icon={Building2}
      title="Clients"
      description="Client accounts and their relationship with PeakPoint."
      phase="Phase 2"
      capabilities={[
        "Client company profiles and contacts",
        "Industry, location and website",
        "Contract dates and status",
        "Assigned account manager",
        "Linked campaigns and documents",
      ]}
    />
  );
}
