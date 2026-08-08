import { createFileRoute } from "@tanstack/react-router";
import { ListChecks } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks — PeakPoint Operations Platform" },
      { name: "description", content: "Internal task assignment and tracking." },
    ],
  }),
  component: TasksPage,
});

function TasksPage() {
  return (
    <ModulePlaceholder
      icon={ListChecks}
      title="Tasks"
      description="Internal task assignment and tracking."
      phase="Phase 3"
      capabilities={[
        "Create and assign tasks",
        "Priority and due dates",
        "Status tracking through completion",
        "Descriptions and comments",
        "Personal task inbox",
      ]}
    />
  );
}
