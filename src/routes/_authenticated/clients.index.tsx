import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, Plus, Search } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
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
import { canManageClients, canReadClients } from "@/lib/permissions";
import { CLIENT_STATUS_OPTIONS, formatDate, type ClientStatus } from "@/lib/crm";
import { ClientStatusBadge } from "@/components/crm/status-badges";
import { AccessDenied, ErrorState, LoadingRows } from "@/components/crm/states";
import { ClientFormDialog } from "@/components/crm/client-form-dialog";

export const Route = createFileRoute("/_authenticated/clients/")({
  head: () => ({
    meta: [
      { title: "Clients — PeakPoint Operations Platform" },
      { name: "description", content: "Client accounts, contracts and campaign coverage." },
    ],
  }),
  component: ClientsPage,
});

const ALL = "all";

type ClientRow = {
  id: string;
  company_name: string;
  industry: string | null;
  location: string | null;
  status: ClientStatus;
  contact_name: string | null;
  contract_start: string | null;
  contract_end: string | null;
  account_manager_id: string | null;
  campaigns: { count: number }[];
};

function ClientsPage() {
  const { roles } = useAuth();
  const canRead = canReadClients(roles);
  const canManage = canManageClients(roles);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [formOpen, setFormOpen] = useState(false);

  const query = useQuery({
    queryKey: ["clients", "list"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select(
          `id, company_name, industry, location, status, contact_name,
           contract_start, contract_end, account_manager_id, campaigns(count)`,
        )
        .order("company_name");
      if (error) throw error;
      return (data ?? []) as unknown as ClientRow[];
    },
  });

  if (!canRead) return <AccessDenied resource="clients" />;

  const term = search.trim().toLowerCase();
  const clients = (query.data ?? []).filter((c) => {
    const matchesTerm =
      !term ||
      c.company_name.toLowerCase().includes(term) ||
      (c.industry ?? "").toLowerCase().includes(term) ||
      (c.location ?? "").toLowerCase().includes(term) ||
      (c.contact_name ?? "").toLowerCase().includes(term);
    return matchesTerm && (status === ALL || c.status === status);
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clients"
        description="Client accounts, contracts and campaign coverage."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add client
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, industry, location or contact"
            className="pl-8"
          />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="sm:w-48">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {CLIENT_STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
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
      ) : clients.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title={term || status !== ALL ? "No clients match your filters" : "No clients yet"}
          description={
            term || status !== ALL
              ? "Adjust the search or status filter."
              : canManage
                ? "Add your first client account to start tracking campaigns."
                : "Client accounts will appear here once sales adds them."
          }
          action={
            !term && status === ALL && canManage ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add client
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
                  <TableHead>Company</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Primary contact</TableHead>
                  <TableHead>Campaigns</TableHead>
                  <TableHead>Contract</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {clients.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Link
                        to="/clients/$clientId"
                        params={{ clientId: c.id }}
                        className="font-medium text-foreground hover:underline"
                      >
                        {c.company_name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{c.industry || "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{c.location || "—"}</TableCell>
                    <TableCell>
                      <ClientStatusBadge status={c.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{c.contact_name || "—"}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {c.campaigns?.[0]?.count ?? 0}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(c.contract_start)} → {formatDate(c.contract_end)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      <ClientFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
