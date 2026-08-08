import { createFileRoute } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/employees")({
  head: () => ({
    meta: [
      { title: "Employees — PeakPoint Operations Platform" },
      { name: "description", content: "Central records for every PeakPoint employee." },
    ],
  }),
  component: EmployeesPage,
});

function EmployeesPage() {
  return (
    <ModulePlaceholder
      icon={Users}
      title="Employees"
      description="Central records for every PeakPoint employee."
      phase="Phase 2"
      capabilities={[
        "Searchable, filterable employee directory",
        "Full personal and employment profiles",
        "Department, team and campaign assignment",
        "Employment status and type tracking",
        "Skills and experience records",
        "Linked documents and contracts",
      ]}
    />
  );
}
