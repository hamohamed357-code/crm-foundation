import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canDeleteRecords, canManageTeams } from "@/lib/permissions";
import { initialsOf } from "@/lib/crm";
import { EmploymentStatusBadge, Field } from "@/components/crm/status-badges";
import { ConfirmDialog, ErrorState, LoadingRows } from "@/components/crm/states";
import { TeamFormDialog, type TeamRecord } from "@/components/crm/team-form-dialog";
import { useProfileOptions } from "@/hooks/use-crm-refs";

export const Route = createFileRoute("/_authenticated/teams/$teamId")({
  head: () => ({
    meta: [
      { title: "Team — PeakPoint Operations Platform" },
      { name: "description", content: "Team roster, leader and campaign assignment." },
    ],
  }),
  component: TeamDetailPage,
});

type Detail = TeamRecord & {
  campaign: { id: string; name: string; client: { id: string; company_name: string } | null } | null;
};

function TeamDetailPage() {
  const { teamId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { roles } = useAuth();
  const canManage = canManageTeams(roles);
  const canDelete = canDeleteRecords(roles);

  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [addValue, setAddValue] = useState("");

  const profiles = useProfileOptions();

  const query = useQuery({
    queryKey: ["team", teamId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teams")
        .select(`*, campaign:campaigns(id, name, client:clients(id, company_name))`)
        .eq("id", teamId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Detail | null;
    },
  });

  const members = useQuery({
    queryKey: ["team", teamId, "members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name, job_title, status, avatar_url")
        .eq("team_id", teamId)
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const unassigned = useQuery({
    queryKey: ["team", teamId, "assignable"],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name")
        .is("team_id", null)
        .order("full_name")
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["team", teamId] });
    queryClient.invalidateQueries({ queryKey: ["teams"] });
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    queryClient.invalidateQueries({ queryKey: ["campaigns"] });
  };

  const assign = useMutation({
    mutationFn: async (employeeId: string) => {
      const campaignId = query.data?.campaign_id ?? null;
      const { error } = await supabase
        .from("employees")
        .update({ team_id: teamId, ...(campaignId ? { campaign_id: campaignId } : {}) })
        .eq("id", employeeId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      setAddValue("");
      toast.success("Employee added to the team");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not add employee"),
  });

  const unassign = useMutation({
    mutationFn: async (employeeId: string) => {
      const { error } = await supabase
        .from("employees")
        .update({ team_id: null })
        .eq("id", employeeId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Employee removed from the team");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not remove employee"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("teams").delete().eq("id", teamId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Team deleted");
      void navigate({ to: "/teams" });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not delete team"),
  });

  if (query.isLoading) {
    return (
      <Card className="shadow-none">
        <LoadingRows />
      </Card>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        {...(query.error instanceof Error ? { message: query.error.message } : {})}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const team = query.data;
  if (!team) {
    return (
      <Card className="shadow-none">
        <CardContent className="py-10 text-center">
          <p className="text-sm text-muted-foreground">This team no longer exists.</p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/teams">Back to teams</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const leaderName = team.team_leader_id
    ? ((profiles.data ?? []).find((p) => p.id === team.team_leader_id)?.label ?? "Unknown")
    : null;
  const roster = members.data ?? [];

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/teams">
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          All teams
        </Link>
      </Button>

      <Card className="shadow-none">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-foreground">{team.name}</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {team.description || "No description."}
            </p>
          </div>
          {canManage && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-1.5 h-4 w-4" />
                Edit
              </Button>
              {canDelete && (
                <Button variant="outline" size="sm" onClick={() => setConfirmOpen(true)}>
                  <Trash2 className="mr-1.5 h-4 w-4" />
                  Delete
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardContent className="grid gap-3 py-5 sm:grid-cols-4">
          <Field label="Team leader" value={leaderName} />
          <Field
            label="Campaign"
            value={
              team.campaign ? (
                <Link
                  to="/campaigns/$campaignId"
                  params={{ campaignId: team.campaign.id }}
                  className="hover:underline"
                >
                  {team.campaign.name}
                </Link>
              ) : null
            }
          />
          <Field
            label="Client"
            value={
              team.campaign?.client ? (
                <Link
                  to="/clients/$clientId"
                  params={{ clientId: team.campaign.client.id }}
                  className="hover:underline"
                >
                  {team.campaign.client.company_name}
                </Link>
              ) : null
            }
          />
          <Field label="Headcount" value={String(roster.length)} />
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-sm font-semibold">Roster ({roster.length})</CardTitle>
          {canManage && (
            <div className="flex items-center gap-2">
              <Select value={addValue} onValueChange={setAddValue}>
                <SelectTrigger className="w-56">
                  <SelectValue placeholder="Add unassigned employee" />
                </SelectTrigger>
                <SelectContent>
                  {(unassigned.data ?? []).length === 0 ? (
                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                      No unassigned employees
                    </div>
                  ) : (
                    (unassigned.data ?? []).map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.full_name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                disabled={!addValue || assign.isPending}
                onClick={() => assign.mutate(addValue)}
              >
                <UserPlus className="mr-1.5 h-4 w-4" />
                Add
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {members.isLoading ? (
            <LoadingRows rows={4} />
          ) : roster.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No employees are assigned to this team yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {roster.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                  <Link
                    to="/employees/$employeeId"
                    params={{ employeeId: m.id }}
                    className="flex min-w-0 items-center gap-2.5"
                  >
                    <Avatar className="h-8 w-8">
                      {m.avatar_url && <AvatarImage src={m.avatar_url} alt="" />}
                      <AvatarFallback className="text-xs">{initialsOf(m.full_name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {m.full_name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {m.job_title || "No job title"}
                      </span>
                    </span>
                  </Link>
                  <div className="flex items-center gap-2">
                    <EmploymentStatusBadge status={m.status} />
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={unassign.isPending}
                        onClick={() => unassign.mutate(m.id)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <TeamFormDialog open={editOpen} onOpenChange={setEditOpen} team={team} />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this team?"
        description="Members will be unassigned from the team but their employee records stay intact."
        confirmLabel="Delete team"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
