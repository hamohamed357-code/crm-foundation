import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search, UsersRound } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canManageTeams } from "@/lib/permissions";
import { ErrorState, LoadingRows } from "@/components/crm/states";
import { TeamFormDialog } from "@/components/crm/team-form-dialog";

export const Route = createFileRoute("/_authenticated/teams/")({
  head: () => ({
    meta: [
      { title: "Teams — PeakPoint Operations Platform" },
      { name: "description", content: "Operational teams, their leaders and campaign coverage." },
    ],
  }),
  component: TeamsPage,
});

type TeamRow = {
  id: string;
  name: string;
  description: string | null;
  team_leader_id: string | null;
  campaign_id: string | null;
  campaign: { id: string; name: string; client: { id: string; company_name: string } | null } | null;
  employees: { count: number }[];
};

function TeamsPage() {
  const { roles } = useAuth();
  const canManage = canManageTeams(roles);
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  const query = useQuery({
    queryKey: ["teams", "list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teams")
        .select(
          `id, name, description, team_leader_id, campaign_id,
           campaign:campaigns(id, name, client:clients(id, company_name)),
           employees(count)`,
        )
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as TeamRow[];
    },
  });

  const leaders = useQuery({
    queryKey: ["ref", "profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name");
      if (error) throw error;
      return new Map((data ?? []).map((p) => [p.id, p.full_name] as const));
    },
  });

  const term = search.trim().toLowerCase();
  const teams = (query.data ?? []).filter(
    (t) =>
      !term ||
      t.name.toLowerCase().includes(term) ||
      (t.campaign?.name ?? "").toLowerCase().includes(term) ||
      (t.campaign?.client?.company_name ?? "").toLowerCase().includes(term),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Teams"
        description="Operational teams, their leaders and campaign coverage."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Create team
            </Button>
          ) : undefined
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teams, campaigns or clients"
          className="pl-8"
        />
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
      ) : teams.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={term ? "No teams match your search" : "No teams yet"}
          description={
            term
              ? "Try a different search term."
              : canManage
                ? "Create a team, assign a leader, then attach it to a campaign."
                : "Teams will appear here once operations creates them."
          }
          action={
            !term && canManage ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Create team
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {teams.map((team) => {
            const headcount = team.employees?.[0]?.count ?? 0;
            const leaderName = team.team_leader_id
              ? (leaders.data?.get(team.team_leader_id) ?? "Unknown leader")
              : null;
            return (
              <Card key={team.id} className="shadow-none transition-colors hover:border-primary/40">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    <Link
                      to="/teams/$teamId"
                      params={{ teamId: team.id }}
                      className="hover:underline"
                    >
                      {team.name}
                    </Link>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {team.description || "No description."}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">
                      {headcount} member{headcount === 1 ? "" : "s"}
                    </Badge>
                    {leaderName ? (
                      <Badge variant="outline">Lead: {leaderName}</Badge>
                    ) : (
                      <Badge variant="outline">No leader</Badge>
                    )}
                  </div>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p>
                      Campaign:{" "}
                      {team.campaign ? (
                        <Link
                          to="/campaigns/$campaignId"
                          params={{ campaignId: team.campaign.id }}
                          className="text-foreground hover:underline"
                        >
                          {team.campaign.name}
                        </Link>
                      ) : (
                        "Unassigned"
                      )}
                    </p>
                    <p>
                      Client:{" "}
                      {team.campaign?.client ? (
                        <Link
                          to="/clients/$clientId"
                          params={{ clientId: team.campaign.client.id }}
                          className="text-foreground hover:underline"
                        >
                          {team.campaign.client.company_name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <TeamFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
