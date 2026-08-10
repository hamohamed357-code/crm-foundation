import { Badge } from "@/components/ui/badge";
import type { Database } from "@/integrations/supabase/types";
import type { BadgeVariant } from "@/lib/crm";

export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type TaskPriority = Database["public"]["Enums"]["task_priority"];

export const TASK_STATUS: Record<TaskStatus, { label: string; variant: BadgeVariant }> = {
  todo: { label: "To do", variant: "secondary" },
  in_progress: { label: "In progress", variant: "default" },
  blocked: { label: "Blocked", variant: "destructive" },
  done: { label: "Done", variant: "outline" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export const TASK_PRIORITY: Record<TaskPriority, { label: string; variant: BadgeVariant }> = {
  low: { label: "Low", variant: "outline" },
  medium: { label: "Medium", variant: "secondary" },
  high: { label: "High", variant: "default" },
  urgent: { label: "Urgent", variant: "destructive" },
};

export const TASK_STATUS_OPTIONS = Object.entries(TASK_STATUS).map(([v, m]) => ({
  value: v as TaskStatus,
  label: m.label,
}));

export const TASK_PRIORITY_OPTIONS = Object.entries(TASK_PRIORITY).map(([v, m]) => ({
  value: v as TaskPriority,
  label: m.label,
}));

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const meta = TASK_STATUS[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  const meta = TASK_PRIORITY[priority];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
