import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, Users, X } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { canManageEmployees } from "@/lib/permissions";
import {
  EMPLOYMENT_STATUS_OPTIONS,
  EMPLOYMENT_TYPE,
  formatDate,
  initialsOf,
  type EmploymentStatus,
  type EmploymentType,
} from "@/lib/crm";
import { EmploymentStatusBadge } from "@/components/crm/status-badges";
import { ErrorState, LoadingRows } from "@/components/crm/states";
import { EmployeeFormDialog } from "@/components/crm/employee-form-dialog";
import { useCampaignOptions, useDepartmentOptions, useTeamOptions } from "@/hooks/use-crm-refs";

export const Route = createFileRoute("/_authenticated/employees/")({
  head: () => ({
    meta: [
      { title: "Employees — PeakPoint Operations Platform" },
      { name: "description", content: "Central records for every PeakPoint employee." },
    ],
  }),
  component: EmployeesPage,
});

const PAGE_SIZE = 20;
const ALL = "all";

type Row = {
  id: string;
  employee_number: string | null;
  full_name: string;
  avatar_url: string | null;
  job_title: string | null;
  department: string | null;
  status: EmploymentStatus;
  employment_type: EmploymentType;
  date_joined: string | null;
  manager: { id: string; full_name: string } | null;
  team: { id: string; name: string } | null;
  campaign: { id: string; name: string } | null;
};

type SortKey = "full_name" | "employee_number" | "date_joined" | "department" | "status";

const DEFAULT_SORT = {
  value: "name_asc",
  label: "Name (A–Z)",
  column: "full_name" as SortKey,
  ascending: true,
};

const SORTS: { value: string; label: string; column: SortKey; ascending: boolean }[] = [
  { value: "name_asc", label: "Name (A–Z)", column: "full_name", ascending: true },
  { value: "name_desc", label: "Name (Z–A)", column: "full_name", ascending: false },
  { value: "joined_desc", label: "Newest joiners", column: "date_joined", ascending: false },
  { value: "joined_asc", label: "Longest tenure", column: "date_joined", ascending: true },
  { value: "id_asc", label: "Employee ID", column: "employee_number", ascending: true },
  { value: "dept_asc", label: "Department", column: "department", ascending: true },
  { value: "status_asc", label: "Status", column: "status", ascending: true },
];

function EmployeesPage() {
  const { roles } = useAuth();
  const canManage = canManageEmployees(roles);

  const [search, setSearch] = useState("");
  const [lifecycle, setLifecycle] = useState<"current" | "former" | "all">("current");
  const [status, setStatus] = useState(ALL);
  const [department, setDepartment] = useState(ALL);
  const [team, setTeam] = useState(ALL);
  const [campaign, setCampaign] = useState(ALL);
  const [sort, setSort] = useState("name_asc");
  const [page, setPage] = useState(0);
  const [formOpen, setFormOpen] = useState(false);

  const teams = useTeamOptions();
  const campaigns = useCampaignOptions();
  const departments = useDepartmentOptions();

  const sortConfig = SORTS.find((s) => s.value === sort) ?? DEFAULT_SORT;
  const filtersActive =
    lifecycle !== "current" ||
    search.trim() !== "" ||
    status !== ALL ||
    department !== ALL ||
    team !== ALL ||
    campaign !== ALL;

  const query = useQuery({
    queryKey: ["employees", { search, lifecycle, status, department, team, campaign, sort, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let builder = supabase
        .from("employees")
        .select(
          `id, employee_number, full_name, avatar_url, job_title, department, status,
           employment_type, date_joined,
           manager:employees!manager_id(id, full_name),
           team:teams(id, name),
           campaign:campaigns(id, name)`,
          { count: "exact" },
        );

      const term = search.trim();
      if (term) {
        const escaped = term.replace(/[%,()]/g, "");
        builder = builder.or(
          [
            `full_name.ilike.%${escaped}%`,
            `employee_number.ilike.%${escaped}%`,
            `email.ilike.%${escaped}%`,
            `job_title.ilike.%${escaped}%`,
          ].join(","),
        );
      }
      const FORMER: EmploymentStatus[] = ["terminated", "resigned"];
      if (lifecycle === "current") builder = builder.not("status", "in", "(terminated,resigned)");
      if (lifecycle === "former") builder = builder.in("status", FORMER);
      if (status !== ALL) builder = builder.eq("status", status as EmploymentStatus);
      if (department !== ALL) builder = builder.eq("department", department);
      if (team !== ALL) builder = builder.eq("team_id", team);
      if (campaign !== ALL) builder = builder.eq("campaign_id", campaign);

      const { data, error, count } = await builder
        .order(sortConfig.column, { ascending: sortConfig.ascending, nullsFirst: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (error) throw error;
      return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
    },
  });

  const totalPages = Math.max(1, Math.ceil((query.data?.count ?? 0) / PAGE_SIZE));
  const rows = query.data?.rows ?? [];

  const resetFilters = () => {
    setLifecycle("current");
    setSearch("");
    setStatus(ALL);
    setDepartment(ALL);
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
    if (total === 0) return "No employees";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, (page + 1) * PAGE_SIZE);
    return `Showing ${from}–${to} of ${total}`;
  }, [query.data?.count, page]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees"
        description="Central records for every PeakPoint employee."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add employee
            </Button>
          ) : undefined
        }
      />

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
                placeholder="Search by name, employee ID, email or job title"
                className="pl-8"
              />
            </div>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="lg:w-52">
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
            <Select
              value={lifecycle}
              onValueChange={(value) => {
                setLifecycle(value as "current" | "former" | "all");
                setPage(0);
              }}
            >
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="current">Active employees</SelectItem>
                <SelectItem value="former">Former employees</SelectItem>
                <SelectItem value="all">All employees</SelectItem>
              </SelectContent>
            </Select>

            <Select value={status} onValueChange={onFilterChange(setStatus)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {EMPLOYMENT_STATUS_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={department} onValueChange={onFilterChange(setDepartment)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Department" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All departments</SelectItem>
                {(departments.data ?? []).map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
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
          icon={Users}
          title={filtersActive ? "No employees match these filters" : "No employees yet"}
          description={
            filtersActive
              ? "Adjust or clear the filters to see more records."
              : canManage
                ? "Add your first employee to start building the directory."
                : "Employee records will appear here once HR adds them."
          }
          action={
            filtersActive ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : canManage ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add employee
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
                  <TableHead>Employee ID</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Manager</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} className="cursor-pointer">
                    <TableCell>
                      <Link
                        to="/employees/$employeeId"
                        params={{ employeeId: row.id }}
                        className="flex items-center gap-2.5"
                      >
                        <Avatar className="h-8 w-8">
                          {row.avatar_url && <AvatarImage src={row.avatar_url} alt="" />}
                          <AvatarFallback className="text-xs">
                            {initialsOf(row.full_name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-foreground">
                            {row.full_name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {row.job_title || "No job title"}
                          </span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.employee_number || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.department || "—"}</TableCell>
                    <TableCell>
                      <EmploymentStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{EMPLOYMENT_TYPE[row.employment_type].label}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.manager?.full_name || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.team ? (
                        <Link
                          to="/teams/$teamId"
                          params={{ teamId: row.team.id }}
                          className="hover:underline"
                        >
                          {row.team.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.campaign ? (
                        <Link
                          to="/campaigns/$campaignId"
                          params={{ campaignId: row.campaign.id }}
                          className="hover:underline"
                        >
                          {row.campaign.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(row.date_joined)}
                    </TableCell>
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

      <EmployeeFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
