import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, Plus, Search } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canManageCampaigns } from "@/lib/permissions";
import { CAMPAIGN_STATUS_OPTIONS, formatDate, staffingGap, type CampaignStatus } from "@/lib/crm";
import { CampaignStatusBadge } from "@/components/crm/status-badges";
import { ErrorState, LoadingRows } from "@/components/crm/states";
import { CampaignFormDialog } from "@/components/crm/campaign-form-dialog";
import { useClientOptions } from "@/hooks/use-crm-refs";

export const Route = createFileRoute("/_authenticated/campaigns/")({
  head: () => ({
    meta: [
      { title: "Campaigns — PeakPoint Operations Platform" },
      { name: "description", content: "Client campaigns, staffing coverage and delivery teams." },
    ],
  }),
  component: CampaignsPage,
});

const ALL = "all";

type CampaignRow = {
  id: string;
  name: string;
  status: CampaignStatus;
  required_agents: number;
  shift: string | null;
  start_date: string | null;
  end_date: string | null;
  client: { id: string; company_name: string } | null;
  employees: { count: number }[];
  teams: { count: number }[];
};

function CampaignsPage() {
  const { roles } = useAuth();
  const canManage = canManageCampaigns(roles);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [client, setClient] = useState(ALL);
  const [formOpen, setFormOpen] = useState(false);

  const clients = useClientOptions();

  const query = useQuery({
    queryKey: ["campaigns", "list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select(
          `id, name, status, required_agents, shift, start_date, end_date,
           client:clients(id, company_name), employees(count), teams(count)`,
        )
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as CampaignRow[];
    },
  });

  const term = search.trim().toLowerCase();
  const rows = (query.data ?? []).filter((c) => {
    const matchesTerm =
      !term ||
      c.name.toLowerCase().includes(term) ||
      (c.client?.company_name ?? "").toLowerCase().includes(term) ||
      (c.shift ?? "").toLowerCase().includes(term);
    return (
      matchesTerm &&
      (status === ALL || c.status === status) &&
      (client === ALL || c.client?.id === client)
    );
  });

  const totals = rows.reduce(
    (acc, c) => {
      const assigned = c.employees?.[0]?.count ?? 0;
      acc.assigned += assigned;
      acc.required += c.required_agents;
      if (c.status === "active") acc.active += 1;
      return acc;
    },
    { assigned: 0, required: 0, active: 0 },
  );
  const overallGap = staffingGap(totals.assigned, totals.required);
  const filtersActive = term !== "" || status !== ALL || client !== ALL;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Campaigns"
        description="Client campaigns, staffing coverage and delivery teams."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              New campaign
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="shadow-none">
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Active campaigns</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{totals.active}</p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Agents assigned</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">
              {totals.assigned}
              <span className="text-base font-normal text-muted-foreground">
                {" "}
                / {totals.required}
              </span>
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="py-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Staffing gap</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{overallGap.short}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search campaigns, clients or shifts"
            className="pl-8"
          />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="lg:w-44">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {CAMPAIGN_STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={client} onValueChange={setClient}>
          <SelectTrigger className="lg:w-52">
            <SelectValue placeholder="Client" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All clients</SelectItem>
            {(clients.data ?? []).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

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
          icon={Megaphone}
          title={filtersActive ? "No campaigns match your filters" : "No campaigns yet"}
          description={
            filtersActive
              ? "Adjust the search or filters to see more campaigns."
              : canManage
                ? "Create a campaign and link it to a client to start tracking staffing."
                : "Campaigns will appear here once operations creates them."
          }
          action={
            !filtersActive && canManage ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                New campaign
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => {
            const assigned = c.employees?.[0]?.count ?? 0;
            const gap = staffingGap(assigned, c.required_agents);
            return (
              <Card key={c.id} className="shadow-none transition-colors hover:border-primary/40">
                <CardContent className="space-y-3 py-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to="/campaigns/$campaignId"
                        params={{ campaignId: c.id }}
                        className="block truncate text-base font-semibold text-foreground hover:underline"
                      >
                        {c.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.client ? c.client.company_name : "No client assigned"}
                      </p>
                    </div>
                    <CampaignStatusBadge status={c.status} />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Staffing</span>
                      <span>
                        {assigned}/{c.required_agents}
                        {gap.short > 0 ? ` · ${gap.short} short` : " · fully staffed"}
                      </span>
                    </div>
                    <Progress value={gap.percent} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                    <span>Teams: {c.teams?.[0]?.count ?? 0}</span>
                    <span>Shift: {c.shift || "—"}</span>
                    <span className="col-span-2">
                      {formatDate(c.start_date)} → {formatDate(c.end_date)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <CampaignFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
