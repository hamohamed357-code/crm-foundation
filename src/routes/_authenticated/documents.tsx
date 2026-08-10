import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FolderLock, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, EmptyState } from "@/components/page-primitives";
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
import { formatDate } from "@/lib/crm";
import { ErrorState, LoadingRows, ConfirmDialog } from "@/components/crm/states";
import { DocumentUploadDialog } from "@/components/crm/document-upload-dialog";
import {
  DOCUMENT_CATEGORY,
  DOCUMENT_CATEGORY_OPTIONS,
  LINK_TYPE_OPTIONS,
  type DocumentCategory,
  type LinkType,
} from "@/components/crm/document-shared";

export const Route = createFileRoute("/_authenticated/documents")({
  head: () => ({
    meta: [
      { title: "Documents — PeakPoint Operations Platform" },
      { name: "description", content: "Secure documents linked to records." },
    ],
  }),
  component: DocumentsPage,
});

const PAGE_SIZE = 20;
const ALL = "all";

type Row = {
  id: string;
  title: string;
  category: DocumentCategory;
  storage_path: string | null;
  created_at: string;
  uploaded_by: string | null;
  employee: { id: string; full_name: string } | null;
  client: { id: string; company_name: string } | null;
  campaign: { id: string; name: string } | null;
  applicant: { id: string; full_name: string } | null;
};

const canDeleteDocuments = (roles: string[]) =>
  ["super_admin", "admin", "hr"].some((r) => roles.includes(r));

function DocumentsPage() {
  const { roles, user } = useAuth();
  const queryClient = useQueryClient();
  const canDelete = canDeleteDocuments(roles);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>(ALL);
  const [linkType, setLinkType] = useState<string>(ALL);
  const [page, setPage] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);

  const filtersActive = search.trim() !== "" || category !== ALL || linkType !== ALL;

  const query = useQuery({
    queryKey: ["documents", { search, category, linkType, page }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let builder = supabase
        .from("documents")
        .select(
          `id, title, category, storage_path, created_at, uploaded_by,
           employee:employees(id, full_name),
           client:clients(id, company_name),
           campaign:campaigns(id, name),
           applicant:applicants(id, full_name)`,
          { count: "exact" },
        );

      const term = search.trim();
      if (term) {
        const escaped = term.replace(/[%,()]/g, "");
        builder = builder.ilike("title", `%${escaped}%`);
      }
      if (category !== ALL) builder = builder.eq("category", category as DocumentCategory);
      if (linkType !== ALL) {
        const column =
          linkType === "employee"
            ? "employee_id"
            : linkType === "client"
              ? "client_id"
              : linkType === "campaign"
                ? "campaign_id"
                : "applicant_id";
        builder = builder.not(column, "is", null);
      }

      const { data, error, count } = await builder
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (error) throw error;
      return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
    },
  });

  const rows = query.data?.rows ?? [];
  const totalPages = Math.max(1, Math.ceil((query.data?.count ?? 0) / PAGE_SIZE));

  const uploaderIds = useMemo(
    () => Array.from(new Set(rows.map((r) => r.uploaded_by).filter((id): id is string => !!id))),
    [rows],
  );

  const uploaders = useQuery({
    queryKey: ["document-uploaders", uploaderIds],
    enabled: uploaderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", uploaderIds);
      if (error) throw error;
      return new Map((data ?? []).map((p) => [p.id, p.full_name || p.email]));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (row: Row) => {
      if (row.storage_path) {
        const { error: storageError } = await supabase.storage
          .from("documents")
          .remove([row.storage_path]);
        if (storageError) throw storageError;
      }
      const { error } = await supabase.from("documents").delete().eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      toast.success("Document deleted");
      setPendingDelete(null);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Failed to delete document");
    },
  });

  const handleView = async (row: Row) => {
    if (!row.storage_path) {
      toast.error("This document has no file attached");
      return;
    }
    const { data, error } = await supabase.storage
      .from("documents")
      .createSignedUrl(row.storage_path, 60);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Could not generate a download link");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const resetFilters = () => {
    setSearch("");
    setCategory(ALL);
    setLinkType(ALL);
    setPage(0);
  };

  const onFilterChange = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(0);
  };

  const summary = useMemo(() => {
    const total = query.data?.count ?? 0;
    if (total === 0) return "No documents";
    const from = page * PAGE_SIZE + 1;
    const to = Math.min(total, (page + 1) * PAGE_SIZE);
    return `Showing ${from}–${to} of ${total}`;
  }, [query.data?.count, page]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Documents"
        description="Secure documents linked to employees, clients, campaigns and applicants."
        actions={
          <Button size="sm" onClick={() => setUploadOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Upload document
          </Button>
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
                placeholder="Search by document title"
                className="pl-8"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={category} onValueChange={onFilterChange(setCategory)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All categories</SelectItem>
                {DOCUMENT_CATEGORY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={linkType} onValueChange={onFilterChange(setLinkType)}>
              <SelectTrigger className="w-full sm:w-44">
                <SelectValue placeholder="Linked to" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Linked to anything</SelectItem>
                {LINK_TYPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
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
          icon={FolderLock}
          title={filtersActive ? "No documents match these filters" : "No documents yet"}
          description={
            filtersActive
              ? "Adjust or clear the filters to see more records."
              : "Upload your first document to start building the library."
          }
          action={
            filtersActive ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : (
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Upload document
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Linked record</TableHead>
                  <TableHead>Uploaded by</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const link = row.employee
                    ? { label: row.employee.full_name, to: "/employees/$employeeId", params: { employeeId: row.employee.id } }
                    : row.client
                      ? { label: row.client.company_name, to: "/clients/$clientId", params: { clientId: row.client.id } }
                      : row.campaign
                        ? { label: row.campaign.name, to: "/campaigns/$campaignId", params: { campaignId: row.campaign.id } }
                        : row.applicant
                          ? { label: row.applicant.full_name, to: null, params: null }
                          : null;
                  const uploaderName = row.uploaded_by
                    ? uploaders.data?.get(row.uploaded_by) ?? (row.uploaded_by === user?.id ? "You" : "—")
                    : "—";

                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium text-foreground">{row.title}</TableCell>
                      <TableCell>
                        <Badge variant={DOCUMENT_CATEGORY[row.category].variant}>
                          {DOCUMENT_CATEGORY[row.category].label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {link ? (
                          link.to ? (
                            <Link to={link.to} params={link.params as never} className="hover:underline">
                              {link.label}
                            </Link>
                          ) : (
                            link.label
                          )
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{uploaderName}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(row.created_at)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => void handleView(row)}>
                            <Download className="h-4 w-4" />
                          </Button>
                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setPendingDelete(row)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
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

      <DocumentUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete this document?"
        description={`"${pendingDelete?.title ?? ""}" will be permanently removed, including its stored file. This cannot be undone.`}
        onConfirm={() => pendingDelete && deleteMutation.mutate(pendingDelete)}
        pending={deleteMutation.isPending}
      />
    </div>
  );
}
