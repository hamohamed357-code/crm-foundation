import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, UserSearch, X } from "lucide-react";
import { PageHeader } from "@/components/page-primitives";
import { EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { formatDate } from "@/lib/crm";
import { ErrorState, LoadingRows } from "@/components/crm/states";
import { useCampaignOptions } from "@/hooks/use-crm-refs";
import {
  APPLICANT_STAGE,
  APPLICANT_STAGE_ORDER,
  SOURCE_OPTIONS,
  type ApplicantStage,
} from "@/components/crm/applicant-lib";
import { ApplicantFormDialog } from "@/components/crm/applicant-form-dialog";
import { ApplicantDetailSheet } from "@/components/crm/applicant-detail-sheet";

export const Route = createFileRoute("/_authenticated/recruitment")({
  head: () => ({
    meta: [
      { title: "Recruitment — PeakPoint Operations Platform" },
      { name: "description", content: "Applicant pipeline from application through to hire." },
    ],
  }),
  component: RecruitmentPage,
});

const PAGE_SIZE = 20;
const ALL = "all";

type Row = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  position_applied: string | null;
  stage: ApplicantStage;
  source: string | null;
  applied_at: string;
  campaign: { id: string; name: string } | null;
};

type SortKey = "full_name" | "applied_at" | "stage" | "position_applied";

const SORTS: { value: string; label: string; column: SortKey; ascending: boolean }[] = [
  { value: "applied_desc", label: "Newest applicants", column: "applied_at", ascending: false },
  { value: "applied_asc", label: "Oldest applicants", column: "applied_at", ascending: true },
  { value: "name_asc", label: "Name (A–Z)", column: "full_name", ascending: true },
  { value: "name_desc", label: "Name (Z–A)", column: "full_name", ascending: false },
  { value: "stage_asc", label: "Stage", column: "stage", ascending: true },
  { value: "position_asc", label: "Position", column: "position_applied", ascending: true },
];

function RecruitmentPage() {
  const { roles } = useAuth();
  const canManage = canManageEmployees(roles) || roles.includes("recruiter");

  const [search, setSearch] = useState("");
  const [stage, setStage] = useState(ALL);
  const [campaign, setCampaign] = useState(ALL);
  const [source, setSource] = useState(ALL);
  const [sort, setSort] = useState("applied_desc");
  const [page, setPage] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedApplicantId, setSelectedApplicantId] = useState<string | null>(null);

  const campaigns = useCampaignOptions();
  const sortConfig = SORTS.find((s) => s.value === sort) ?? SORTS[0]!;

  const filtersActive =
    search.trim() !== "" || stage !== ALL || campaign !== ALL || source !== ALL;

  const countsQuery = useQuery({
    queryKey: ["applicants", "stage-counts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("applicants").select("stage");
      if (error) throw error;
      const counts: Record<string, number> = {};
      for (const row of data ?? []) {
        counts[row.stage] = (counts[row.stage] ?? 0) + 1;
      }
      return counts;
    },
  });

  const query = useQuery({
    queryKey: ["applicants", { search, stage, campaign, source, sort, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let builder = supabase
        .from("applicants")
        .select("id, full_name, email, phone, position_applied, stage, source, applied_at, campaign:campaigns(id, name)", {
          count: "exact",
        });

      const term = search.trim();
      if (term) {
        const escaped = term.replace(/[%,()]/g, "");
        builder = builder.or(
          [
            `full_name.ilike.%${escaped}%`,
            `email.ilike.%${escaped}%`,
            `position_applied.ilike.%${escaped}%`,
          ].join(","),
        );
      }
      if (stage !== ALL) builder = builder.eq("stage", stage as ApplicantStage);
      if (campaign !== ALL) builder = builder.eq("campaign_id", campaign);
      if (source !== ALL) builder = builder.eq("source", source);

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
    setSearch("");
    setStage(ALL);
    setCampaign(ALL);
    setSource(ALL);
    setPage(0);
  };

  const onFilterChange = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  const summary = useMemo(() => {
    const total = query.data?.count ?? 0;
    if (total === 0) return "No applicants";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, (page + 1) * PAGE_SIZE);
    return `Showing ${from}–${to} of ${total}`;
  }, [query.data?.count, page]);

  const counts = countsQuery.data ?? {};

  return (
    <div className="space-y-5">
      <PageHeader
        title="Recruitment"
        description="Applicant pipeline from application through to hire."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add applicant
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {APPLICANT_STAGE_ORDER.map((s) => (
          <Card key={s} className="shadow-none">
            <CardContent className="space-y-1 px-3 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {APPLICANT_STAGE[s].label}
              </p>
              <p className="text-xl font-semibold text-foreground">{counts[s] ?? 0}</p>
            </CardContent>
          </Card>
        ))}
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
                placeholder="Search by name, email or position"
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
            <Select value={stage} onValueChange={onFilterChange(setStage)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Stage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All stages</SelectItem>
                {APPLICANT_STAGE_ORDER.map((s) => (
                  <SelectItem key={s} value={s}>
                    {APPLICANT_STAGE[s].label}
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

            <Select value={source} onValueChange={onFilterChange(setSource)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All sources</SelectItem>
                {SOURCE_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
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
          icon={UserSearch}
          title={filtersActive ? "No applicants match these filters" : "No applicants yet"}
          description={
            filtersActive
              ? "Adjust or clear the filters to see more candidates."
              : canManage
                ? "Add your first candidate to start building the pipeline."
                : "Applicants will appear here once recruiting adds them."
          }
          action={
            filtersActive ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : canManage ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add applicant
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
                  <TableHead>Candidate</TableHead>
                  <TableHead>Position</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Applied</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedApplicantId(row.id)}
                  >
                    <TableCell>
                      <span className="block truncate font-medium text-foreground">{row.full_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {row.email || "No email"}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.position_applied || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={APPLICANT_STAGE[row.stage].variant}>
                        {APPLICANT_STAGE[row.stage].label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.campaign?.name || "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{row.source || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(row.applied_at)}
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

      <ApplicantFormDialog open={formOpen} onOpenChange={setFormOpen} />
      <ApplicantDetailSheet applicantId={selectedApplicantId} onOpenChange={() => setSelectedApplicantId(null)} />
    </div>
  );
}
