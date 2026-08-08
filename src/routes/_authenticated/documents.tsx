import { createFileRoute } from "@tanstack/react-router";
import { FolderLock } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/documents")({
  head: () => ({
    meta: [
      { title: "Documents — PeakPoint Operations Platform" },
      { name: "description", content: "Secure documents linked to records." },
    ],
  }),
  component: DocumentsPage,
});

function DocumentsPage() {
  return (
    <ModulePlaceholder
      icon={FolderLock}
      title="Documents"
      description="Secure documents linked to records."
      phase="Phase 4"
      capabilities={[
        "Documents linked to employees, clients, campaigns and applicants",
        "Category classification",
        "Private, permission-controlled access",
        "Secure file storage (requires storage setup)",
        "Contract and identification handling",
      ]}
    />
  );
}
