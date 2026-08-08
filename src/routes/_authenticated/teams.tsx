import { createFileRoute } from "@tanstack/react-router";
import { UsersRound } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/teams")({
  head: () => ({
    meta: [
      { title: "Teams — PeakPoint Operations Platform" },
      { name: "description", content: "Team structure, leaders and campaign assignment." },
    ],
  }),
  component: TeamsPage,
});

function TeamsPage() {
  return (
    <ModulePlaceholder
      icon={UsersRound}
      title="Teams"
      description="Team structure, leaders and campaign assignment."
      phase="Phase 2"
      capabilities={[
        "Create teams and assign leaders",
        "Assign employees and campaigns",
        "Team-level attendance overview",
        "Team performance summaries",
        "Team activity feed",
      ]}
    />
  );
}
