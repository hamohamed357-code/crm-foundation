import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { LoadingRows, ErrorState } from "@/components/crm/states";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/audit-log")({
  head: () => ({
    meta: [
      { title: "Audit log — PeakPoint Operations Platform" },
      {
        name: "description",
        content:
          "Immutable record of role changes, account access decisions and employee lifecycle events.",
      },
      { property: "og:title", content: "Audit log — PeakPoint Operations Platform" },
      {
        property: "og:description",
        content: "Immutable record of role, account and lifecycle changes across the platform.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuditLogPage,
});

type AuditRow = {
  id: string;
  action: string;
  employee_name: string | null;
  employee_number: string | null;
  actor_name: string | null;
  previous_value: string | null;
  new_value: string | null;
  created_at: string;
};

const PAGE_SIZE = 25;

function label(action: string) {
  return action.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function AuditLogPage() {
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("all");
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ["audit-logs", search, action, page],
    queryFn: async () => {
      let q = supabase
        .from("audit_logs")
        .select(
          "id, action, employee_name, employee_number, actor_name, previous_value, new_value, created_at",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (action !== "all") q = q.eq("action", action);
      if (search.trim()) {
        const term = `%${search.trim()}%`;
        q = q.or(
          `employee_name.ilike.${term},employee_number.ilike.${term},actor_name.ilike.${term}`,
        );
      }

      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: (data ?? []) as AuditRow[], count: count ?? 0 };
    },
  });

  const actions = useQuery({
    queryKey: ["audit-log-actions"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_logs").select("action").limit(500);
      if (error) throw error;
      return Array.from(new Set((data ?? []).map((r) => r.action))).sort();
    },
  });

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil((query.data?.count ?? 0) / PAGE_SIZE)),
    [query.data?.count],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit log"
        description="Every role change, account suspension and lifecycle event, recorded permanently."
        actions={<Badge variant="secondary">{query.data?.count ?? 0} entries</Badge>}
      />

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              placeholder="Search employee, ID or actor…"
              value={search}
              onChange={(e) => {
                setPage(0);
                setSearch(e.target.value);
              }}
              className="sm:max-w-sm"
            />
            <Select
              value={action}
              onValueChange={(v) => {
                setPage(0);
                setAction(v);
              }}
            >
              <SelectTrigger className="sm:w-56">
                <SelectValue placeholder="All actions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All actions</SelectItem>
                {(actions.data ?? []).map((a) => (
                  <SelectItem key={a} value={a}>
                    {label(a)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {query.isError ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Action</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Change</TableHead>
                    <TableHead>Performed by</TableHead>
                    <TableHead className="text-right">When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.isLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="p-0">
                        <LoadingRows rows={6} />
                      </TableCell>
                    </TableRow>
                  ) : (query.data?.rows.length ?? 0) === 0 ? (

                    <TableRow>
                      <TableCell colSpan={5} className="p-0">
                        <EmptyState
                          icon={ScrollText}
                          title="No audit entries"
                          description="Role changes, account suspensions and terminations will appear here as they happen."
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    query.data?.rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <Badge variant="outline">{label(row.action)}</Badge>
                        </TableCell>
                        <TableCell>
                          <span className="font-medium text-foreground">
                            {row.employee_name ?? "—"}
                          </span>
                          {row.employee_number ? (
                            <span className="block text-xs text-muted-foreground">
                              {row.employee_number}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {row.previous_value || row.new_value
                            ? `${row.previous_value ?? "—"} → ${row.new_value ?? "—"}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-sm">{row.actor_name ?? "System"}</TableCell>
                        <TableCell className="text-right text-xs tabular-nums text-muted-foreground">
                          {new Date(row.created_at).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          {totalPages > 1 ? (
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                Page {page + 1} of {totalPages}
              </p>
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
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
