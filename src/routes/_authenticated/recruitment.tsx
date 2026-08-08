import { createFileRoute } from "@tanstack/react-router";
import { UserSearch } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/recruitment")({
  head: () => ({
    meta: [
      { title: "Recruitment — PeakPoint Operations Platform" },
      { name: "description", content: "Applicant pipeline from application through to hire." },
    ],
  }),
  component: RecruitmentPage,
});

function RecruitmentPage() {
  return (
    <ModulePlaceholder
      icon={UserSearch}
      title="Recruitment"
      description="Applicant pipeline from application through to hire."
      phase="Phase 3"
      capabilities={[
        "Applicant → Screening → Interview → Assessment → Offer → Hired",
        "Filtering and search across candidates",
        "CV viewing and recruiter notes",
        "Interview scheduling and results",
        "Conversion of hired candidates into employees",
        "Careers-site intake from the public website",
      ]}
    />
  );
}
