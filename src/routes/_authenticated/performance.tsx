import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Plus, Search, Star, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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
import { canDeleteRecords, canManageEmployees, LEADERSHIP } from "@/lib/permissions";
import { formatDate, initialsOf } from "@/lib/crm";
import { ConfirmDialog, ErrorState, LoadingRows } from "@/components/crm/states";
import { useCampaignOptions } from "@/hooks/use-crm-refs";
import {
  PerformanceReviewFormDialog,
  type ReviewRecord,
} from "@/components/crm/performance-review-form-dialog";
import {
  PerformanceReviewDetailDialog,
  type ReviewDetail,
} from "@/components/crm/performance-review-detail-dialog";

export const Route = createFileRoute("/_authenticated/performance")({
  head: () => ({
    meta: [
      { title: "Performance — PeakPoint Operations Platform" },
      { name: "description", content: "Flexible performance metrics and reviews." },
    ],
  }),
  component: PerformancePage,
});

const PAGE_SIZE = 20;
const ALL = "all";

const SCORE_BANDS = [
  { value: "excellent", label: "Excellent (90–100)", min: 90, max: 100 },
  { value: "good", label: "Good (75–89)", min: 75, max: 89.99 },
  { value: "fair", label: "Fair (60–74)", min: 60, max: 74.99 },
  { value: "poor", label: "Needs improvement (<60)", min: 0, max: 59.99 },
];

type Row = {
  id: string;
  employee_id: string;
  campaign_id: string | null;
  period_start: string;
  period_end: string;
  overall_score: number | null;
  feedback: string | null;
  metrics: Record<string, unknown> | null;
  created_at: string;
  employee: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    employee_number: string | null;
    status: string;
  } | null;
  campaign: { id: string; name: string } | null;
  reviewer: { id: string; full_name: string } | null;
};

function quarterRange(date: Date) {
  const quarter = Math.floor(date.getMonth() / 3);
  const start = new Date(date.getFullYear(), quarter * 3, 1);
  const end = new Date(date.getFullYear(), quarter * 3 + 3, 0);
  return { start, end };
}

function scoreTone(score: number | null) {
  if (score === null) return "text-muted-foreground";
  if (score >= 90) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 75) return "text-foreground";
  if (score >= 60) return "text-amber-600 dark:text-amber-400";
  return "text-destructive";
}

function PerformancePage() {
  const { roles, profile } = useAuth();
  const queryClient = useQueryClient();
  const canManage = canManageEmployees(roles) || roles.some((r) => LEADERSHIP.includes(r)) || roles.includes("team_leader");
  const canDelete = canDeleteRecords(roles);

  const [search, setSearch] = useState("");
  const [campaign, setCampaign] = useState(ALL);
  const [scoreBand, setScoreBand] = useState(ALL);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [page, setPage] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ReviewRecord | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const campaigns = useCampaignOptions();

  const filtersActive =
    search.trim() !== "" || campaign !== ALL || scoreBand !== ALL || periodFrom !== "" || periodTo !== "";

  const resetFilters = () => {
    setSearch("");
    setCampaign(ALL);
    setScoreBand(ALL);
    setPeriodFrom("");
    setPeriodTo("");
    setPage(0);
  };

  const onFilterChange = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  const query = useQuery({
    queryKey: ["performance-reviews", { search, campaign, scoreBand, periodFrom, periodTo, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let builder = supabase
        .from("performance_reviews")
        .select(
          `id, employee_id, campaign_id, period_start, period_end, overall_score, feedback, metrics, created_at,
           employee:employees(id, full_name, avatar_url, employee_number, status),
           campaign:campaigns(id, name),
           reviewer:profiles(id, full_name)`,
          { count: "exact" },
        );

      if (campaign !== ALL) builder = builder.eq("campaign_id", campaign);
      if (periodFrom) builder = builder.gte("period_start", periodFrom);
      if (periodTo) builder = builder.lte("period_end", periodTo);
      if (scoreBand !== ALL) {
        const band = SCORE_BANDS.find((b) => b.value === scoreBand);
        if (band) builder = builder.gte("overall_score", band.min).lte("overall_score", band.max);
      }

      const { data, error, count } = await builder
        .order("period_start", { ascending: false })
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

      return { rows, count: term ? rows.length : (count ?? 0) };
    },
  });

  const statsQuery = useQuery({
    queryKey: ["performance-stats"],
    queryFn: async () => {
      const { start, end } = quarterRange(new Date());
      const { data, error } = await supabase
        .from("performance_reviews")
        .select("id, employee_id, overall_score, period_start, employee:employees(full_name)");
      if (error) throw error;
      const all = (data ?? []) as unknown as {
        id: string;
        employee_id: string;
        overall_score: number | null;
        period_start: string;
        employee: { full_name: string } | null;
      }[];

      const thisQuarter = all.filter((r) => {
        const d = new Date(`${r.period_start}T00:00:00`);
        return d >= start && d <= end;
      });

      const scored = all.filter((r) => r.overall_score !== null);
      const avgScore = scored.length
        ? scored.reduce((sum, r) => sum + (r.overall_score ?? 0), 0) / scored.length
        : null;

      const employeesReviewed = new Set(all.map((r) => r.employee_id)).size;

      const topScorer = scored.reduce<{ name: string; score: number } | null>((best, r) => {
        if (!best || (r.overall_score ?? 0) > best.score) {
          return { name: r.employee?.full_name ?? "Unknown", score: r.overall_score ?? 0 };
        }
        return best;
      }, null);

      return {
        reviewsThisQuarter: thisQuarter.length,
        avgScore,
        employeesReviewed,
        topScorer,
      };
    },
  });

  const totalPages = Math.max(1, Math.ceil((query.data?.count ?? 0) / PAGE_SIZE));
  const rows = query.data?.rows ?? [];

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("performance_reviews").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["performance-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["performance-stats"] });
      toast.success("Review deleted");
      setConfirmId(null);
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not delete review"),
  });

  const summary = useMemo(() => {
    const total = query.data?.count ?? 0;
    if (total === 0) return "No reviews";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, (page + 1) * PAGE_SIZE);
    return `Showing ${from}–${to} of ${total}`;
  }, [query.data?.count, page]);

  const stats = statsQuery.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Performance"
        description="Flexible performance metrics and reviews."
        actions={
          canManage ? (
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              New review
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-none">
          <CardContent className="space-y-1 py-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Reviews this quarter
            </p>
            <p className="text-2xl font-semibold text-foreground">
              {statsQuery.isLoading ? "—" : stats?.reviewsThisQuarter ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="space-y-1 py-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Average overall score
            </p>
            <p className="text-2xl font-semibold text-foreground">
              {statsQuery.isLoading ? "—" : stats?.avgScore !== null && stats?.avgScore !== undefined ? stats.avgScore.toFixed(1) : "—"}
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="space-y-1 py-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Employees reviewed
            </p>
            <p className="text-2xl font-semibold text-foreground">
              {statsQuery.isLoading ? "—" : stats?.employeesReviewed ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="space-y-1 py-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Top scorer
            </p>
            <p className="truncate text-lg font-semibold text-foreground">
              {statsQuery.isLoading
                ? "—"
                : stats?.topScorer
                  ? `${stats.topScorer.name} (${stats.topScorer.score.toFixed(1)})`
                  : "—"}
            </p>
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
                placeholder="Search by employee name or ID"
                className="pl-8"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={campaign} onValueChange={onFilterChange(setCampaign)}>
              <SelectTrigger className="w-full sm:w-48">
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

            <Select value={scoreBand} onValueChange={onFilterChange(setScoreBand)}>
              <SelectTrigger className="w-full sm:w-52">
                <SelectValue placeholder="Score band" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All scores</SelectItem>
                {SCORE_BANDS.map((b) => (
                  <SelectItem key={b.value} value={b.value}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Input
              type="date"
              value={periodFrom}
              onChange={(e) => {
                setPeriodFrom(e.target.value);
                setPage(0);
              }}
              className="w-full sm:w-40"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              value={periodTo}
              onChange={(e) => {
                setPeriodTo(e.target.value);
                setPage(0);
              }}
              className="w-full sm:w-40"
            />

            {filtersActive && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X className="mr-1 h-3.5 w-3.5" />
                Clear filters
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        {query.isLoading ? (
          <LoadingRows />
        ) : query.isError ? (
          <ErrorState
            {...(query.error instanceof Error ? { message: query.error.message } : {})}
            onRetry={() => void query.refetch()}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Gauge}
            title="No performance reviews found"
            description={
              filtersActive
                ? "Try adjusting or clearing your filters."
                : "Create the first performance review to start tracking employee performance."
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Overall score</TableHead>
                  <TableHead>Reviewer</TableHead>
                  <TableHead>Created</TableHead>
                  {canManage && <TableHead className="w-24 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setDetail(row as unknown as ReviewDetail);
                      setDetailOpen(true);
                    }}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={row.employee?.avatar_url ?? undefined} />
                          <AvatarFallback className="text-xs">
                            {initialsOf(row.employee?.full_name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {row.employee?.full_name ?? "Unknown"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {row.employee?.employee_number ?? "—"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(row.period_start)} – {formatDate(row.period_end)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {row.campaign?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex w-32 items-center gap-2">
                        <Progress value={row.overall_score ?? 0} className="h-1.5" />
                        <span className={`text-xs font-medium ${scoreTone(row.overall_score)}`}>
                          {row.overall_score !== null ? row.overall_score.toFixed(1) : "—"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {row.reviewer?.full_name ?? "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(row.created_at)}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditing(row as unknown as ReviewRecord);
                              setFormOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                          {canDelete && (
                            <Button variant="ghost" size="icon" onClick={() => setConfirmId(row.id)}>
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

            <div className="flex items-center justify-between border-t px-4 py-3">
              <p className="text-xs text-muted-foreground">{summary}</p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {canManage && (
        <PerformanceReviewFormDialog
          open={formOpen}
          onOpenChange={(open) => {
            setFormOpen(open);
            if (!open) setEditing(null);
          }}
          review={editing}
        />
      )}

      <PerformanceReviewDetailDialog open={detailOpen} onOpenChange={setDetailOpen} review={detail} />

      <ConfirmDialog
        open={!!confirmId}
        onOpenChange={(open) => !open && setConfirmId(null)}
        title="Delete performance review"
        description="This will permanently remove this review and its metrics. This action cannot be undone."
        onConfirm={() => confirmId && remove.mutate(confirmId)}
        pending={remove.isPending}
      />
    </div>
  );
}
