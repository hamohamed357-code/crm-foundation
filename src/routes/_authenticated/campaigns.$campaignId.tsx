import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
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
import { canDeleteRecords, canManageCampaigns, canManageEmployees } from "@/lib/permissions";
import { formatDate, initialsOf, staffingGap } from "@/lib/crm";
import { CampaignStatusBadge, EmploymentStatusBadge, Field } from "@/components/crm/status-badges";
import { ConfirmDialog, ErrorState, LoadingRows } from "@/components/crm/states";
import { CampaignFormDialog, type CampaignRecord } from "@/components/crm/campaign-form-dialog";
import { useProfileOptions } from "@/hooks/use-crm-refs";

export const Route = createFileRoute("/_authenticated/campaigns/$campaignId")({
  head: () => ({
    meta: [
      { title: "Campaign — PeakPoint Operations Platform" },
      { name: "description", content: "Campaign staffing, delivery teams and assigned agents." },
    ],
  }),
  component: CampaignDetailPage,
});

type Detail = CampaignRecord & {
  client: { id: string; company_name: string } | null;
};

function CampaignDetailPage() {
  const { campaignId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { roles } = useAuth();
  const canManage = canManageCampaigns(roles);
  const canAssign = canManageEmployees(roles) || canManage;
  const canDelete = canDeleteRecords(roles);

  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [addValue, setAddValue] = useState("");

  const profiles = useProfileOptions();

  const query = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select("*, client:clients(id, company_name)")
        .eq("id", campaignId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Detail | null;
    },
  });

  const teams = useQuery({
    queryKey: ["campaign", campaignId, "teams"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teams")
        .select("id, name, team_leader_id, employees(count)")
        .eq("campaign_id", campaignId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        name: string;
        team_leader_id: string | null;
        employees: { count: number }[];
      }[];
    },
  });

  const agents = useQuery({
    queryKey: ["campaign", campaignId, "agents"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name, job_title, status, avatar_url, team:teams(id, name)")
        .eq("campaign_id", campaignId)
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        full_name: string;
        job_title: string | null;
        status: "active" | "probation" | "on_leave" | "resigned" | "terminated";
        avatar_url: string | null;
        team: { id: string; name: string } | null;
      }[];
    },
  });

  const assignable = useQuery({
    queryKey: ["campaign", campaignId, "assignable"],
    enabled: canAssign,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name")
        .is("campaign_id", null)
        .order("full_name")
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
    queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    queryClient.invalidateQueries({ queryKey: ["client"] });
  };

  const assign = useMutation({
    mutationFn: async (employeeId: string) => {
      const { error } = await supabase
        .from("employees")
        .update({ campaign_id: campaignId })
        .eq("id", employeeId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      setAddValue("");
      toast.success("Agent assigned to the campaign");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not assign agent"),
  });

  const unassign = useMutation({
    mutationFn: async (employeeId: string) => {
      const { error } = await supabase
        .from("employees")
        .update({ campaign_id: null })
        .eq("id", employeeId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Agent removed from the campaign");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not remove agent"),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("campaigns").delete().eq("id", campaignId);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Campaign deleted");
      void navigate({ to: "/campaigns" });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not delete campaign"),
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

  const campaign = query.data;
  if (!campaign) {
    return (
      <Card className="shadow-none">
        <CardContent className="py-10 text-center">
          <p className="text-sm text-muted-foreground">This campaign no longer exists.</p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/campaigns">Back to campaigns</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const roster = agents.data ?? [];
  const gap = staffingGap(roster.length, campaign.required_agents);
  const leaderName = campaign.team_leader_id
    ? ((profiles.data ?? []).find((p) => p.id === campaign.team_leader_id)?.label ?? "Unknown")
    : null;

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/campaigns">
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          All campaigns
        </Link>
      </Button>

      <Card className="shadow-none">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-foreground">{campaign.name}</h1>
              <CampaignStatusBadge status={campaign.status} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {campaign.client ? (
                <Link
                  to="/clients/$clientId"
                  params={{ clientId: campaign.client.id }}
                  className="hover:underline"
                >
                  {campaign.client.company_name}
                </Link>
              ) : (
                "No client assigned"
              )}
            </p>
            {campaign.description && (
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                {campaign.description}
              </p>
            )}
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
        <CardContent className="space-y-4 py-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Team leader" value={leaderName} />
            <Field label="Shift" value={campaign.shift} />
            <Field label="Start date" value={formatDate(campaign.start_date)} />
            <Field label="End date" value={formatDate(campaign.end_date)} />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Staffing coverage</span>
              <span>
                {roster.length}/{campaign.required_agents} · {gap.label}
              </span>
            </div>
            <Progress value={gap.percent} />
          </div>
          {campaign.notes && (
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{campaign.notes}</p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Delivery teams ({teams.data?.length ?? 0})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {teams.isLoading ? (
              <LoadingRows rows={3} />
            ) : (teams.data?.length ?? 0) === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                No teams are assigned to this campaign yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {(teams.data ?? []).map((t) => (
                  <li key={t.id} className="flex items-center justify-between py-2.5">
                    <Link
                      to="/teams/$teamId"
                      params={{ teamId: t.id }}
                      className="text-sm font-medium text-foreground hover:underline"
                    >
                      {t.name}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {t.employees?.[0]?.count ?? 0} members
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-sm font-semibold">
              Assigned agents ({roster.length})
            </CardTitle>
            {canAssign && (
              <div className="flex items-center gap-2">
                <Select value={addValue} onValueChange={setAddValue}>
                  <SelectTrigger className="w-48">
                    <SelectValue placeholder="Assign agent" />
                  </SelectTrigger>
                  <SelectContent>
                    {(assignable.data ?? []).length === 0 ? (
                      <div className="px-2 py-1.5 text-sm text-muted-foreground">
                        No unassigned employees
                      </div>
                    ) : (
                      (assignable.data ?? []).map((e) => (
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
                  <UserPlus className="h-4 w-4" />
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {agents.isLoading ? (
              <LoadingRows rows={4} />
            ) : roster.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                No agents are assigned to this campaign yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {roster.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                    <Link
                      to="/employees/$employeeId"
                      params={{ employeeId: a.id }}
                      className="flex min-w-0 items-center gap-2.5"
                    >
                      <Avatar className="h-8 w-8">
                        {a.avatar_url && <AvatarImage src={a.avatar_url} alt="" />}
                        <AvatarFallback className="text-xs">
                          {initialsOf(a.full_name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {a.full_name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {a.team?.name ?? "No team"} · {a.job_title || "No job title"}
                        </span>
                      </span>
                    </Link>
                    <div className="flex items-center gap-2">
                      <EmploymentStatusBadge status={a.status} />
                      {canAssign && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={unassign.isPending}
                          onClick={() => unassign.mutate(a.id)}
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
      </div>

      <CampaignFormDialog open={editOpen} onOpenChange={setEditOpen} campaign={campaign} />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this campaign?"
        description="Teams and employees assigned to this campaign will be unassigned."
        confirmLabel="Delete campaign"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
