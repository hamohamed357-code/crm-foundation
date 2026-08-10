import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { Field } from "@/components/crm/status-badges";
import {
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_OPTIONS,
  TaskPriorityBadge,
  TaskStatusBadge,
  type TaskPriority,
  type TaskStatus,
} from "@/components/crm/task-status-badges";
import { formatDate, initialsOf } from "@/lib/crm";

export type TaskDetail = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  campaign: { id: string; name: string } | null;
  assignee: { id: string; full_name: string; avatar_url: string | null } | null;
  creator: { id: string; full_name: string } | null;
};

export function TaskDetailSheet({
  open,
  onOpenChange,
  task,
  canEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: TaskDetail | null;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();

  const updateMutation = useMutation({
    mutationFn: async (payload: Partial<{ status: TaskStatus; priority: TaskPriority }>) => {
      if (!task) return;
      const { error } = await supabase.from("tasks").update(payload).eq("id", task.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
      toast.success("Task updated");
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  if (!task) return null;

  const isOverdue =
    !!task.due_date && task.status !== "done" && task.status !== "cancelled" &&
    new Date(task.due_date) < new Date(new Date().toDateString());

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{task.title}</SheetTitle>
          <SheetDescription>Task details, assignment and status.</SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-6">
          <div className="flex flex-wrap items-center gap-2">
            <TaskStatusBadge status={task.status} />
            <TaskPriorityBadge priority={task.priority} />
            {isOverdue && (
              <span className="text-xs font-medium text-destructive">Overdue</span>
            )}
          </div>

          <Field label="Description">
            {task.description ? (
              <p className="whitespace-pre-wrap text-sm text-foreground">{task.description}</p>
            ) : undefined}
          </Field>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assignee">
              {task.assignee ? (
                <div className="flex items-center gap-2">
                  <Avatar className="h-6 w-6">
                    {task.assignee.avatar_url && (
                      <AvatarImage src={task.assignee.avatar_url} alt="" />
                    )}
                    <AvatarFallback className="text-[10px]">
                      {initialsOf(task.assignee.full_name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm">{task.assignee.full_name}</span>
                </div>
              ) : (
                <span className="text-sm text-muted-foreground">Unassigned / former employee</span>
              )}
            </Field>
            <Field label="Created by" value={task.creator?.full_name ?? "Unassigned / former employee"} />
            <Field label="Due date" value={formatDate(task.due_date)} />
            <Field
              label="Campaign"
              value={
                task.campaign ? (
                  <Link
                    to="/campaigns/$campaignId"
                    params={{ campaignId: task.campaign.id }}
                    className="hover:underline"
                  >
                    {task.campaign.name}
                  </Link>
                ) : undefined
              }
            />
            <Field label="Created" value={formatDate(task.created_at)} />
            <Field label="Last updated" value={formatDate(task.updated_at)} />
          </div>

          {canEdit && (
            <>
              <Separator />
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Update task
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">Status</p>
                    <Select
                      value={task.status}
                      onValueChange={(value) => updateMutation.mutate({ status: value as TaskStatus })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TASK_STATUS_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">Priority</p>
                    <Select
                      value={task.priority}
                      onValueChange={(value) =>
                        updateMutation.mutate({ priority: value as TaskPriority })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TASK_PRIORITY_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {task.status !== "done" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={updateMutation.isPending}
                    onClick={() => updateMutation.mutate({ status: "done" })}
                  >
                    Mark complete
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
