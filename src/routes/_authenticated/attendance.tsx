import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { initialsOf } from "@/lib/crm";
import { ErrorState, LoadingRows, ConfirmDialog } from "@/components/crm/states";
import { useCampaignOptions, useTeamOptions } from "@/hooks/use-crm-refs";
import {
  ATTENDANCE_STATUS_OPTIONS,
  AttendanceStatusBadge,
  type AttendanceStatus,
} from "@/components/crm/attendance-status";
import {
  AttendanceFormDialog,
  type AttendanceRecord,
} from "@/components/crm/attendance-form-dialog";

export const Route = createFileRoute("/_authenticated/attendance")({
  head: () => ({
    meta: [
      { title: "Attendance — PeakPoint Operations Platform" },
      { name: "description", content: "Clock-in, clock-out and attendance history." },
    ],
  }),
  component: AttendancePage,
});

const PAGE_SIZE = 20;
const ALL = "all";

type Row = {
  id: string;
  employee_id: string;
  work_date: string;
  status: AttendanceStatus;
  clock_in: string | null;
  clock_out: string | null;
  worked_minutes: number | null;
  notes: string | null;
  employee: {
    id: string;
    full_name: string;
    employee_number: string | null;
    job_title: string | null;
    avatar_url: string | null;
    team_id: string | null;
    campaign_id: string | null;
    status: string;
  } | null;
};

const MANAGE_ROLES = ["super_admin", "admin", "operations_manager", "hr", "team_leader"] as const;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function formatTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function formatHours(minutes: number | null): string {
  if (!minutes || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="shadow-none">
      <CardContent className="space-y-1 py-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      </CardContent>
    </Card>
  );
}

function AttendancePage() {
  const { roles, user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = MANAGE_ROLES.some((r) => roles.includes(r as never));
  const canDelete = canDeleteRecords(roles);

  const [dateFrom, setDateFrom] = useState(todayStr());
  const [dateTo, setDateTo] = useState(todayStr());
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [team, setTeam] = useState(ALL);
  const [campaign, setCampaign] = useState(ALL);
  const [page, setPage] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  const teams = useTeamOptions();
  const campaigns = useCampaignOptions();

  const filtersActive =
    dateFrom !== todayStr() ||
    dateTo !== todayStr() ||
    search.trim() !== "" ||
    status !== ALL ||
    team !== ALL ||
    campaign !== ALL;

  // Current employee record for self-service clock in/out.
  const meQuery = useQuery({
    queryKey: ["attendance-me", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const todayMineQuery = useQuery({
    queryKey: ["attendance-me-today", meQuery.data?.id],
    enabled: !!meQuery.data?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, clock_in, clock_out, status")
        .eq("employee_id", meQuery.data!.id)
        .eq("work_date", todayStr())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const clockMutation = useMutation({
    mutationFn: async (action: "in" | "out") => {
      const employeeId = meQuery.data?.id;
      if (!employeeId) throw new Error("No employee record linked to your account");
      const nowIso = new Date().toISOString();

      if (action === "in") {
        const { error } = await supabase.from("attendance").upsert(
          {
            employee_id: employeeId,
            work_date: todayStr(),
            clock_in: nowIso,
            status: "present" as AttendanceStatus,
          },
          { onConflict: "employee_id,work_date" },
        );
        if (error) throw error;
      } else {
        const existing = todayMineQuery.data;
        const clockInIso = existing?.clock_in ?? null;
        const workedMinutes = clockInIso
          ? Math.max(0, Math.round((new Date(nowIso).getTime() - new Date(clockInIso).getTime()) / 60000))
          : null;
        const { error } = await supabase.from("attendance").upsert(
          {
            employee_id: employeeId,
            work_date: todayStr(),
            clock_out: nowIso,
            worked_minutes: workedMinutes,
            status: existing?.status ?? ("present" as AttendanceStatus),
          },
          { onConflict: "employee_id,work_date" },
        );
        if (error) throw error;
      }
    },
    onSuccess: (_, action) => {
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-me-today"] });
      toast.success(action === "in" ? "Clocked in" : "Clocked out");
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("attendance").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      toast.success("Attendance record deleted");
      setDeleting(null);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  const query = useQuery({
    queryKey: ["attendance", { dateFrom, dateTo, search, status, team, campaign, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let builder = supabase
        .from("attendance")
        .select(
          `id, employee_id, work_date, status, clock_in, clock_out, worked_minutes, notes,
           employee:employees(id, full_name, employee_number, job_title, avatar_url, team_id, campaign_id, status)`,
          { count: "exact" },
        );

      builder = builder.gte("work_date", dateFrom).lte("work_date", dateTo);
      if (status !== ALL) builder = builder.eq("status", status as AttendanceStatus);

      const { data, error, count } = await builder
        .order("work_date", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (error) throw error;

      let rows = (data ?? []) as unknown as Row[];

      const term = search.trim().toLowerCase();
      if (term) {
        rows = rows.filter(
          (r) =>
            r.employee?.full_name.toLowerCase().includes(term) ||
            r.employee?.employee_number?.toLowerCase().includes(term),
        );
      }
      if (team !== ALL) rows = rows.filter((r) => r.employee?.team_id === team);
      if (campaign !== ALL) rows = rows.filter((r) => r.employee?.campaign_id === campaign);

      return { rows, count: count ?? 0 };
    },
  });

  const rows = query.data?.rows ?? [];
  const totalPages = Math.max(1, Math.ceil((query.data?.count ?? 0) / PAGE_SIZE));

  const stats = useMemo(() => {
    const present = rows.filter((r) => r.status === "present" || r.status === "late").length;
    const late = rows.filter((r) => r.status === "late").length;
    const absent = rows.filter((r) => r.status === "absent").length;
    const onLeave = rows.filter((r) => r.status === "on_leave").length;
    const total = rows.length;
    const rate = total > 0 ? Math.round((present / total) * 100) : 0;
    return { present, late, absent, onLeave, rate };
  }, [rows]);

  const resetFilters = () => {
    setDateFrom(todayStr());
    setDateTo(todayStr());
    setSearch("");
    setStatus(ALL);
    setTeam(ALL);
    setCampaign(ALL);
    setPage(0);
  };

  const onFilterChange = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  const summary = useMemo(() => {
    const total = query.data?.count ?? 0;
    if (total === 0) return "No records";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, (page + 1) * PAGE_SIZE);
    return `Showing ${from}–${to} of ${total}`;
  }, [query.data?.count, page]);

  const hasClockedInToday = !!todayMineQuery.data?.clock_in && !todayMineQuery.data?.clock_out;
  const hasClockedOutToday = !!todayMineQuery.data?.clock_out;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance"
        description="Clock-in, clock-out and attendance history."
        actions={
          <div className="flex items-center gap-2">
            {meQuery.data && (
              <>
                {!hasClockedInToday && !hasClockedOutToday && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => clockMutation.mutate("in")}
                    disabled={clockMutation.isPending}
                  >
                    <LogIn className="mr-1.5 h-4 w-4" />
                    Clock in
                  </Button>
                )}
                {hasClockedInToday && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => clockMutation.mutate("out")}
                    disabled={clockMutation.isPending}
                  >
                    <LogOut className="mr-1.5 h-4 w-4" />
                    Clock out
                  </Button>
                )}
                {hasClockedOutToday && (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    Clocked out for today
                  </span>
                )}
              </>
            )}
            {canManage && (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add record
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Present" value={String(stats.present)} />
        <StatCard label="Late" value={String(stats.late)} />
        <StatCard label="Absent" value={String(stats.absent)} />
        <StatCard label="On leave" value={String(stats.onLeave)} />
        <StatCard label="Attendance rate" value={`${stats.rate}%`} />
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
                placeholder="Search by name or employee ID"
                className="pl-8"
              />
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(0);
                }}
                className="w-full lg:w-40"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(0);
                }}
                className="w-full lg:w-40"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={status} onValueChange={onFilterChange(setStatus)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {ATTENDANCE_STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={team} onValueChange={onFilterChange(setTeam)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All teams</SelectItem>
                {(teams.data ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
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
          icon={CalendarClock}
          title={filtersActive ? "No attendance records match these filters" : "No attendance records yet"}
          description={
            filtersActive
              ? "Adjust or clear the filters to see more records."
              : canManage
                ? "Add the first attendance record to start tracking."
                : "Your attendance history will appear here once recorded."
          }
          action={
            filtersActive ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add record
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Clock in</TableHead>
                  <TableHead>Clock out</TableHead>
                  <TableHead>Worked</TableHead>
                  <TableHead>Notes</TableHead>
                  {canManage && <TableHead className="w-24 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-8 w-8">
                          {row.employee?.avatar_url && (
                            <AvatarImage src={row.employee.avatar_url} alt="" />
                          )}
                          <AvatarFallback className="text-xs">
                            {initialsOf(row.employee?.full_name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-foreground">
                            {row.employee?.full_name ?? "Unknown"}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {row.employee?.employee_number || "—"}
                          </span>
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {row.work_date}
                    </TableCell>
                    <TableCell>
                      <AttendanceStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTime(row.clock_in)}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTime(row.clock_out)}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatHours(row.worked_minutes)}
                    </TableCell>
                    <TableCell className="max-w-56 truncate text-muted-foreground">
                      {row.notes || "—"}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => {
                              if (!row.employee) return;
                              setEditing({
                                id: row.id,
                                employee_id: row.employee_id,
                                work_date: row.work_date,
                                status: row.status,
                                clock_in: row.clock_in,
                                clock_out: row.clock_out,
                                notes: row.notes,
                              });
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => setDeleting(row)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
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

      <AttendanceFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        record={editing}
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete attendance record"
        description={
          deleting
            ? `This will permanently remove the attendance record for ${deleting.employee?.full_name ?? "this employee"} on ${deleting.work_date}.`
            : ""
        }
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        pending={deleteMutation.isPending}
      />
    </div>
  );
}
