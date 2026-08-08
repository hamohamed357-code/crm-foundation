import { createFileRoute } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import { ModulePlaceholder } from "@/components/page-primitives";

export const Route = createFileRoute("/_authenticated/attendance")({
  head: () => ({
    meta: [
      { title: "Attendance — PeakPoint Operations Platform" },
      { name: "description", content: "Clock-in, clock-out and attendance history." },
    ],
  }),
  component: AttendancePage,
});

function AttendancePage() {
  return (
    <ModulePlaceholder
      icon={CalendarClock}
      title="Attendance"
      description="Clock-in, clock-out and attendance history."
      phase="Phase 3"
      capabilities={[
        "Clock in and clock out",
        "Late, absent and on-leave statuses",
        "Worked hours per day",
        "Personal attendance history",
        "Team attendance for leaders",
        "Company-wide attendance for administrators",
      ]}
    />
  );
}
