import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canDeleteRecords, canManageEmployees } from "@/lib/permissions";
import { EMPLOYMENT_TYPE, formatDate, initialsOf } from "@/lib/crm";
import { EmploymentStatusBadge, Field } from "@/components/crm/status-badges";
import { ConfirmDialog, ErrorState, LoadingRows } from "@/components/crm/states";
import { AccountManagementCard } from "@/components/crm/account-management-card";
import {
  EmployeeFormDialog,
  type EmployeeRecord,
} from "@/components/crm/employee-form-dialog";

export const Route = createFileRoute("/_authenticated/employees/$employeeId")({
  head: () => ({
    meta: [
      { title: "Employee profile — PeakPoint Operations Platform" },
      { name: "description", content: "Full employment record, assignments and reporting line." },
    ],
  }),
  component: EmployeeDetailPage,
});

type Detail = EmployeeRecord & {
  created_at: string;
  updated_at: string;
  manager: { id: string; full_name: string } | null;
  team: { id: string; name: string } | null;
  campaign: { id: string; name: string; client: { id: string; company_name: string } | null } | null;
};

function EmployeeDetailPage() {
  const { employeeId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { roles } = useAuth();
  const canManage = canManageEmployees(roles);
  const canDelete = canDeleteRecords(roles);

  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const query = useQuery({
    queryKey: ["employee", employeeId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select(
          `*, manager:employees!manager_id(id, full_name),
           team:teams(id, name),
           campaign:campaigns(id, name, client:clients(id, company_name))`,
        )
        .eq("id", employeeId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Detail | null;
    },
  });

  const reports = useQuery({
    queryKey: ["employee", employeeId, "reports"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name, job_title, status, avatar_url")
        .eq("manager_id", employeeId)
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("employees").delete().eq("id", employeeId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
      toast.success("Employee deleted");
      void navigate({ to: "/employees" });
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "Could not delete employee"),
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

  const employee = query.data;
  if (!employee) {
    return (
      <Card className="shadow-none">
        <CardContent className="py-10 text-center">
          <p className="text-sm text-muted-foreground">
            This employee record no longer exists or you don't have access to it.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/employees">Back to employees</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link to="/employees">
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          All employees
        </Link>
      </Button>

      <Card className="shadow-none">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar className="h-14 w-14">
              {employee.avatar_url && <AvatarImage src={employee.avatar_url} alt="" />}
              <AvatarFallback>{initialsOf(employee.full_name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold text-foreground">
                {employee.full_name}
              </h1>
              <p className="truncate text-sm text-muted-foreground">
                {employee.job_title || "No job title"}
                {employee.department ? ` · ${employee.department}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <EmploymentStatusBadge status={employee.status} />
                <Badge variant="outline">{EMPLOYMENT_TYPE[employee.employment_type].label}</Badge>
                {employee.employee_number && (
                  <span className="text-xs text-muted-foreground">
                    ID {employee.employee_number}
                  </span>
                )}
              </div>
            </div>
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
            <CardTitle className="text-sm font-semibold">Contact & personal</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Email" value={employee.email} />
            <Field label="Phone" value={employee.phone} />
            <Field label="Date of birth" value={formatDate(employee.date_of_birth)} />
            <Field label="Address" value={employee.address} />
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Employment</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field label="Employee ID" value={employee.employee_number ?? "—"} />
            <Field label="Date joined" value={formatDate(employee.date_joined)} />
            <Field
              label="Reports to"
              value={
                employee.manager ? (
                  <Link
                    to="/employees/$employeeId"
                    params={{ employeeId: employee.manager.id }}
                    className="hover:underline"
                  >
                    {employee.manager.full_name}
                  </Link>
                ) : null
              }
            />
            <Field
              label="Team"
              value={
                employee.team ? (
                  <Link
                    to="/teams/$teamId"
                    params={{ teamId: employee.team.id }}
                    className="hover:underline"
                  >
                    {employee.team.name}
                  </Link>
                ) : null
              }
            />
            <Field
              label="Campaign"
              value={
                employee.campaign ? (
                  <Link
                    to="/campaigns/$campaignId"
                    params={{ campaignId: employee.campaign.id }}
                    className="hover:underline"
                  >
                    {employee.campaign.name}
                  </Link>
                ) : null
              }
            />
            <Field
              label="Client"
              value={
                employee.campaign?.client ? (
                  <Link
                    to="/clients/$clientId"
                    params={{ clientId: employee.campaign.client.id }}
                    className="hover:underline"
                  >
                    {employee.campaign.client.company_name}
                  </Link>
                ) : null
              }
            />
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Skills & notes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {employee.skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {employee.skills.map((skill) => (
                  <Badge key={skill} variant="secondary">
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No skills recorded.</p>
            )}
            <Separator />
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {employee.notes || "No notes."}
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Direct reports ({reports.data?.length ?? 0})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {reports.isLoading ? (
              <LoadingRows rows={3} />
            ) : (reports.data?.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">
                This employee has no direct reports.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {(reports.data ?? []).map((r) => (
                  <li key={r.id} className="flex items-center justify-between py-2">
                    <Link
                      to="/employees/$employeeId"
                      params={{ employeeId: r.id }}
                      className="flex items-center gap-2.5"
                    >
                      <Avatar className="h-7 w-7">
                        {r.avatar_url && <AvatarImage src={r.avatar_url} alt="" />}
                        <AvatarFallback className="text-[10px]">
                          {initialsOf(r.full_name)}
                        </AvatarFallback>
                      </Avatar>
                      <span>
                        <span className="block text-sm font-medium text-foreground">
                          {r.full_name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {r.job_title || "No job title"}
                        </span>
                      </span>
                    </Link>
                    <EmploymentStatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <AccountManagementCard employeeId={employee.id} employeeEmail={employee.email} />

      <EmployeeFormDialog open={editOpen} onOpenChange={setEditOpen} employee={employee} />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this employee?"
        description="This permanently removes the employment record. Team and campaign assignments will be cleared."
        confirmLabel="Delete employee"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}
