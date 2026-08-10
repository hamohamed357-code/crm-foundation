import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, CalendarClock, CheckCircle2, ListChecks, Plus, Search, X } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canDeleteRecords } from "@/lib/permissions";
import { formatDate, initialsOf } from "@/lib/crm";
import { ErrorState, LoadingRows, ConfirmDialog } from "@/components/crm/states";
import { useCampaignOptions, useProfileOptions } from "@/hooks/use-crm-refs";
import { toast } from "sonner";
import {
  TASK_PRIORITY_OPTIONS,
  TASK_STATUS_OPTIONS,
  TaskPriorityBadge,
  TaskStatusBadge,
  type TaskPriority,
  type TaskStatus,
} from "@/components/crm/task-status-badges";
import { TaskFormDialog, type TaskRecord } from "@/components/crm/task-form-dialog";
import { TaskDetailSheet, type TaskDetail } from "@/components/crm/task-detail-sheet";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks — PeakPoint Operations Platform" },
      { name: "description", content: "Internal task assignment and tracking." },
    ],
  }),
  component: TasksPage,
});

const PAGE_SIZE = 20;
const ALL = "all";
const ASSIGN_ROLES = ["super_admin", "admin", "operations_manager", "hr", "team_leader"] as const;

type RawTask = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  assignee_id: string | null;
  created_by: string | null;
  campaign_id: string | null;
  created_at: string;
  updated_at: string;
  campaign: { id: string; name: string } | null;
};

type ProfileLite = { id: string; full_name: string; avatar_url: string | null };

type Row = RawTask & {
  assignee: ProfileLite | null;
  creator: { id: string; full_name: string } | null;
};

type SortKey = "due_date" | "priority" | "created_at";

const SORTS: { value: string; label: string; column: SortKey; ascending: boolean }[] = [
  { value: "due_asc", label: "Due date (soonest)", column: "due_date", ascending: true },
  { value: "due_desc", label: "Due date (latest)", column: "due_date", ascending: false },
  { value: "priority_desc", label: "Priority (high first)", column: "priority", ascending: false },
  { value: "created_desc", label: "Newest first", column: "created_at", ascending: false },
  { value: "created_asc", label: "Oldest first", column: "created_at", ascending: true },
];

const PRIORITY_RANK: Record<TaskPriority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function TasksPage() {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const canAssignOthers = ASSIGN_ROLES.some((r) => roles.includes(r));
  const canDelete = canDeleteRecords(roles);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [priority, setPriority] = useState(ALL);
  const [assignee, setAssignee] = useState(ALL);
  const [campaign, setCampaign] = useState(ALL);
  const [mineOnly, setMineOnly] = useState(false);
  const [sort, setSort] = useState("due_asc");
  const [page, setPage] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);

  const campaigns = useCampaignOptions();
  const profiles = useProfileOptions();

  const sortConfig = SORTS.find((s) => s.value === sort) ?? SORTS[0]!;
  const filtersActive =
    search.trim() !== "" ||
    status !== ALL ||
    priority !== ALL ||
    assignee !== ALL ||
    campaign !== ALL ||
    mineOnly;

  const resetFilters = () => {
    setSearch("");
    setStatus(ALL);
    setPriority(ALL);
    setAssignee(ALL);
    setCampaign(ALL);
    setMineOnly(false);
    setPage(0);
  };

  const onFilterChange = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  const query = useQuery({
    queryKey: ["tasks", { search, status, priority, assignee, campaign, mineOnly, sort, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let builder = supabase
        .from("tasks")
        .select(
          `id, title, description, status, priority, due_date, assignee_id, created_by,
           campaign_id, created_at, updated_at,
           campaign:campaigns(id, name)`,
          { count: "exact" },
        );

      const term = search.trim();
      if (term) {
        const escaped = term.replace(/[%,()]/g, "");
        builder = builder.or(
          [`title.ilike.%${escaped}%`, `description.ilike.%${escaped}%`].join(","),
        );
      }
      if (status !== ALL) builder = builder.eq("status", status as TaskStatus);
      if (priority !== ALL) builder = builder.eq("priority", priority as TaskPriority);
      if (campaign !== ALL) builder = builder.eq("campaign_id", campaign);
      if (mineOnly && user) builder = builder.eq("assignee_id", user.id);
      else if (assignee !== ALL) builder = builder.eq("assignee_id", assignee);

      const useClientPrioritySort = sortConfig.column === "priority";
      const { data, error, count } = await builder
        .order(useClientPrioritySort ? "due_date" : sortConfig.column, {
          ascending: useClientPrioritySort ? true : sortConfig.ascending,
          nullsFirst: false,
        })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (error) throw error;
      let rawRows = (data ?? []) as unknown as RawTask[];

      if (useClientPrioritySort) {
        rawRows = [...rawRows].sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);
      }

      const ids = Array.from(
        new Set(
          rawRows.flatMap((r) => [r.assignee_id, r.created_by]).filter((v): v is string => !!v),
        ),
      );

      let profileMap = new Map<string, ProfileLite>();
      if (ids.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", ids);
        if (profileError) throw profileError;
        profileMap = new Map((profileRows ?? []).map((p) => [p.id, p]));
      }

      const rows: Row[] = rawRows.map((r) => ({
        ...r,
        assignee: r.assignee_id ? profileMap.get(r.assignee_id) ?? null : null,
        creator: r.created_by
          ? (() => {
              const p = profileMap.get(r.created_by!);
              return p ? { id: p.id, full_name: p.full_name } : null;
            })()
          : null,
      }));

      return { rows, count: count ?? 0 };
    },
  });

  const statsQuery = useQuery({
    queryKey: ["tasks-stats"],
    queryFn: async () => {
      const today = todayIso();
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [openRes, blockedRes, dueRes, completedRes] = await Promise.all([
        supabase
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .in("status", ["todo", "in_progress"]),
        supabase
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("status", "blocked"),
        supabase
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .lte("due_date", today)
          .not("status", "in", "(done,cancelled)"),
        supabase
          .from("tasks")
          .select("id", { count: "exact", head: true })
          .eq("status", "done")
          .gte("updated_at", monthStart.toISOString()),
      ]);
      if (openRes.error) throw openRes.error;
      if (blockedRes.error) throw blockedRes.error;
      if (dueRes.error) throw dueRes.error;
      if (completedRes.error) throw completedRes.error;
      return {
        open: openRes.count ?? 0,
        blocked: blockedRes.count ?? 0,
        due: dueRes.count ?? 0,
        completed: completedRes.count ?? 0,
      };
    },
  });

  const detailQuery = useQuery({
    queryKey: ["task-detail", detailId],
    enabled: !!detailId,
    queryFn: async (): Promise<TaskDetail> => {
      const { data, error } = await supabase
        .from("tasks")
        .select(
          `id, title, description, status, priority, due_date, created_at, updated_at,
           assignee_id, created_by, campaign:campaigns(id, name)`,
        )
        .eq("id", detailId as string)
        .single();
      if (error) throw error;

      const ids = [data.assignee_id, data.created_by].filter((v): v is string => !!v);
      let profileMap = new Map<string, ProfileLite>();
      if (ids.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", ids);
        if (profileError) throw profileError;
        profileMap = new Map((profileRows ?? []).map((p) => [p.id, p]));
      }

      const assigneeProfile = data.assignee_id ? profileMap.get(data.assignee_id) ?? null : null;
      const creatorProfile = data.created_by ? profileMap.get(data.created_by) ?? null : null;

      return {
        id: data.id,
        title: data.title,
        description: data.description,
        status: data.status,
        priority: data.priority,
        due_date: data.due_date,
        created_at: data.created_at,
        updated_at: data.updated_at,
        campaign: data.campaign,
        assignee: assigneeProfile,
        creator: creatorProfile ? { id: creatorProfile.id, full_name: creatorProfile.full_name } : null,
      };
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
      toast.success("Task deleted");
      setDeleteTarget(null);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  const totalPages = Math.max(1, Math.ceil((query.data?.count ?? 0) / PAGE_SIZE));
  const rows = query.data?.rows ?? [];

  const summary = useMemo(() => {
    const total = query.data?.count ?? 0;
    if (total === 0) return "No tasks";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, (page + 1) * PAGE_SIZE);
    return `Showing ${from}–${to} of ${total}`;
  }, [query.data?.count, page]);

  const isOverdue = (row: Row) =>
    !!row.due_date &&
    row.status !== "done" &&
    row.status !== "cancelled" &&
    row.due_date < todayIso();

  const canEditRow = (row: Row) =>
    canAssignOthers || row.assignee_id === user?.id || row.created_by === user?.id;

  const canEditDetail = (detail: TaskDetail) =>
    canAssignOthers || detail.assignee?.id === user?.id || detail.creator?.id === user?.id;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tasks"
        description="Internal task assignment and tracking."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            New task
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-none">
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Open</p>
              <p className="text-2xl font-semibold text-foreground">{statsQuery.data?.open ?? "—"}</p>
            </div>
            <ListChecks className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Blocked</p>
              <p className="text-2xl font-semibold text-foreground">{statsQuery.data?.blocked ?? "—"}</p>
            </div>
            <AlertOctagon className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Due today / overdue
              </p>
              <p className="text-2xl font-semibold text-foreground">{statsQuery.data?.due ?? "—"}</p>
            </div>
            <CalendarClock className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="flex items-center justify-between py-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Completed this month
              </p>
              <p className="text-2xl font-semibold text-foreground">
                {statsQuery.data?.completed ?? "—"}
              </p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-none">
        <CardContent className="space-y-3 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                placeholder="Search by title or description"
                className="pl-8"
              />
            </div>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="lg:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={status} onValueChange={onFilterChange(setStatus)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {TASK_STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={priority} onValueChange={onFilterChange(setPriority)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All priorities</SelectItem>
                {TASK_PRIORITY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={assignee}
              onValueChange={onFilterChange(setAssignee)}
              disabled={mineOnly}
            >
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Assignee" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All assignees</SelectItem>
                {(profiles.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={campaign} onValueChange={onFilterChange(setCampaign)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Campaign" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All campaigns</SelectItem>
                {(campaigns.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5">
              <Switch
                checked={mineOnly}
                onCheckedChange={(checked) => {
                  setMineOnly(checked);
                  setPage(0);
                }}
                id="mine-only"
              />
              <label htmlFor="mine-only" className="text-sm text-foreground">
                My tasks
              </label>
            </div>

            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X className="mr-1 h-4 w-4" />
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {query.isError ? (
        <ErrorState
          {...(query.error instanceof Error ? { message: query.error.message } : {})}
          onRetry={() => void query.refetch()}
        />
      ) : query.isLoading ? (
        <Card className="shadow-none">
          <LoadingRows />
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title={filtersActive ? "No tasks match these filters" : "No tasks yet"}
          description={
            filtersActive
              ? "Adjust or clear the filters to see more tasks."
              : "Create your first task to start tracking work."
          }
          action={
            filtersActive ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                New task
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Assignee</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Due date</TableHead>
                  <TableHead>Campaign</TableHead>
                  {canDelete && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => setDetailId(row.id)}
                  >
                    <TableCell className="max-w-xs">
                      <span className="block truncate font-medium text-foreground">{row.title}</span>
                    </TableCell>
                    <TableCell>
                      {row.assignee ? (
                        <div className="flex items-center gap-2">
                          <Avatar className="h-7 w-7">
                            {row.assignee.avatar_url && (
                              <AvatarImage src={row.assignee.avatar_url} alt="" />
                            )}
                            <AvatarFallback className="text-xs">
                              {initialsOf(row.assignee.full_name)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="truncate text-sm">{row.assignee.full_name}</span>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          Unassigned / former employee
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <TaskPriorityBadge priority={row.priority} />
                    </TableCell>
                    <TableCell>
                      <TaskStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell
                      className={
                        isOverdue(row)
                          ? "whitespace-nowrap font-medium text-destructive"
                          : "whitespace-nowrap text-muted-foreground"
                      }
                    >
                      {formatDate(row.due_date)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.campaign ? (
                        <Link
                          to="/campaigns/$campaignId"
                          params={{ campaignId: row.campaign.id }}
                          className="hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {row.campaign.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    {canDelete && (
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(row);
                          }}
                        >
                          Delete
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-col gap-2 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">{summary}</p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0 || query.isFetching}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {page + 1} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page + 1 >= totalPages || query.isFetching}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      <TaskFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        task={editing}
        canAssignOthers={canAssignOthers}
      />

      <TaskDetailSheet
        open={!!detailId}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
        task={detailQuery.data ?? null}
        canEdit={detailQuery.data ? canEditDetail(detailQuery.data) : false}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete task"
        description={`Are you sure you want to delete "${deleteTarget?.title}"? This cannot be undone.`}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        pending={deleteMutation.isPending}
      />
    </div>
  );
}
