import { Badge } from "@/components/ui/badge";
import type { Database } from "@/integrations/supabase/types";
import type { BadgeVariant } from "@/lib/crm";

export type AttendanceStatus = Database["public"]["Enums"]["attendance_status"];

export const ATTENDANCE_STATUS: Record<AttendanceStatus, { label: string; variant: BadgeVariant }> = {
  present: { label: "Present", variant: "default" },
  late: { label: "Late", variant: "secondary" },
  absent: { label: "Absent", variant: "destructive" },
  on_leave: { label: "On leave", variant: "outline" },
  holiday: { label: "Holiday", variant: "outline" },
  rest_day: { label: "Rest day", variant: "outline" },
};

export const ATTENDANCE_STATUS_OPTIONS = Object.entries(ATTENDANCE_STATUS).map(([v, m]) => ({
  value: v as AttendanceStatus,
  label: m.label,
}));

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  const meta = ATTENDANCE_STATUS[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
