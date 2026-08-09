import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canDeleteRecords, canManageCampaigns, canManageClients, canReadClients } from "@/lib/permissions";
import { formatDate, staffingGap, type CampaignStatus } from "@/lib/crm";
import { CampaignStatusBadge, ClientStatusBadge, Field } from "@/components/crm/status-badges";
import { AccessDenied, ConfirmDialog, ErrorState, LoadingRows } from "@/components/crm/states";
import { ClientFormDialog, type ClientRecord } from "@/components/crm/client-form-dialog";
import { CampaignFormDialog } from "@/components/crm/campaign-form-dialog";
import { useProfileOptions } from "@/hooks/use-crm-refs";

export const Route = createFileRoute("/_authenticated/clients/$clientId")({
  head: () => ({
    meta: [
      { title: "Client account — PeakPoint Operations Platform" },
      { name: "description", content: "Client contract details, contacts and active campaigns." },
    ],
  }),
  component: ClientDetailPage,
});

type CampaignRow = {
  id: string;
  name: string;
  status: CampaignStatus;
  required_agents: number;
  start_date: string | null;
  end_date: string | null;
  employees: { count: number }[];
};

function ClientDetailPage() {
  const { clientId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { roles } = useAuth();
  const canRead = canReadClients(roles);
  const canManage = canManageClients(roles);
  const canAddCampaign = canManageCampaigns(roles);
  const canDelete = canDeleteRecords(roles);

  const [editOpen, setEditOpen] = useState(false);
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const profiles = useProfileOptions();

  const query = useQuery({
    queryKey: ["client", clientId],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .eq("id", clientId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as ClientRecord | null;
    },
  });

  const campaigns = useQuery({
    queryKey: ["client", clientId, "campaigns"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select("id, name, status, required_agents, start_date, end_date, employees(count)")
        .eq("client_id", clientId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as CampaignRow[];
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("clients").delete().eq("id", clientId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      toast.success("Client deleted");
      void navigate({ to: "/clients" });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not delete client"),
  });

  if (!canRead) return <AccessDenied resource="clients" />;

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

  const client = query.data;
  if (!client) {
    return (
      <Card className="shadow-none">
        <CardContent className="py-10 text-center">
          <p className="text-sm text-muted-foreground">This client no longer exists.</p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/clients">Back to clients</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const managerName = client.account_manager_id
    ? ((profiles.data ?? []).find((p) => p.id === client.account_manager_id)?.label ?? "Unknown")
    : null;

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/clients">
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          All clients
        </Link>
      </Button>

      <Card className="shadow-none">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-foreground">{client.company_name}</h1>
              <ClientStatusBadge status={client.status} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {[client.industry, client.location].filter(Boolean).join(" · ") ||
                "No industry or location recorded"}
            </p>
            {client.website && (
              <a
                href={client.website}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1 inline-flex items-center gap-1 text-sm text-primary hover:underline"
              >
                {client.website}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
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

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Primary contact</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" value={client.contact_name} />
            <Field label="Email" value={client.contact_email} />
            <Field label="Phone" value={client.contact_phone} />
            <Field label="Account manager" value={managerName} />
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Contract</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Start" value={formatDate(client.contract_start)} />
            <Field label="End" value={formatDate(client.contract_end)} />
            <div className="sm:col-span-2">
              <Field label="Notes" value={client.notes} />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-none">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-semibold">
            Campaigns ({campaigns.data?.length ?? 0})
          </CardTitle>
          {canAddCampaign && (
            <Button size="sm" variant="outline" onClick={() => setCampaignOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              New campaign
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {campaigns.isLoading ? (
            <LoadingRows rows={3} />
          ) : (campaigns.data?.length ?? 0) === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              No campaigns are running for this client yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {(campaigns.data ?? []).map((c) => {
                const assigned = c.employees?.[0]?.count ?? 0;
                const gap = staffingGap(assigned, c.required_agents);
                return (
                  <li
                    key={c.id}
                    className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <Link
                        to="/campaigns/$campaignId"
                        params={{ campaignId: c.id }}
                        className="text-sm font-medium text-foreground hover:underline"
                      >
                        {c.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(c.start_date)} → {formatDate(c.end_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">
                        {assigned}/{c.required_agents} staffed
                        {gap.short > 0 ? ` · ${gap.short} short` : ""}
                      </span>
                      <CampaignStatusBadge status={c.status} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <ClientFormDialog open={editOpen} onOpenChange={setEditOpen} client={client} />
      <CampaignFormDialog
        open={campaignOpen}
        onOpenChange={setCampaignOpen}
        defaultClientId={clientId}
      />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this client?"
        description="Campaigns linked to this client will lose their client association."
        confirmLabel="Delete client"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
