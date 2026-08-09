import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ShieldCheck, KeyRound, UserMinus, UserCheck, UserPlus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/crm/states";
import { useAuth } from "@/hooks/useAuth";
import { ROLE_LABELS, type AppRole } from "@/lib/permissions";
import { formatDate } from "@/lib/crm";
import {
  changeEmployeeRole,
  createEmployeeAccount,
  getAccountStatus,
  setAccountDisabled,
  terminateEmployee,
} from "@/lib/account.functions";

const ROLE_ORDER: AppRole[] = [
  "employee",
  "team_leader",
  "recruiter",
  "sales",
  "hr",
  "operations_manager",
  "admin",
  "super_admin",
];

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

export function AccountManagementCard({
  employeeId,
  employeeEmail,
}: {
  employeeId: string;
  employeeEmail: string | null;
}) {
  const { roles, user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = roles.includes("super_admin") || roles.includes("admin");

  const fetchStatus = useServerFn(getAccountStatus);
  const changeRole = useServerFn(changeEmployeeRole);
  const setDisabled = useServerFn(setAccountDisabled);
  const terminate = useServerFn(terminateEmployee);
  const createAccount = useServerFn(createEmployeeAccount);

  const [nextRole, setNextRole] = useState<string>("");
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const [reason, setReason] = useState("");
  const [inviteEmail, setInviteEmail] = useState(employeeEmail ?? "");
  const [issued, setIssued] = useState<{ email: string; tempPassword: string } | null>(null);

  const status = useQuery({
    queryKey: ["account-status", employeeId],
    queryFn: () => fetchStatus({ data: { employeeId } }),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["account-status", employeeId] });
    void queryClient.invalidateQueries({ queryKey: ["employee", employeeId] });
    void queryClient.invalidateQueries({ queryKey: ["employees"] });
    void queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
  };

  const roleMutation = useMutation({
    mutationFn: (role: string) => changeRole({ data: { employeeId, role } }),
    onSuccess: () => {
      toast.success("Role updated");
      setNextRole("");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const disableMutation = useMutation({
    mutationFn: (disabled: boolean) => setDisabled({ data: { employeeId, disabled } }),
    onSuccess: (_d, disabled) => {
      toast.success(disabled ? "Account disabled" : "Account re-enabled");
      setConfirmDisable(false);
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const terminateMutation = useMutation({
    mutationFn: () =>
      terminate({
        data: reason.trim() ? { employeeId, reason: reason.trim() } : { employeeId },
      }),
    onSuccess: () => {
      toast.success("Employee terminated — record and history preserved");
      setConfirmTerminate(false);
      setReason("");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const accountMutation = useMutation({
    mutationFn: () => createAccount({ data: { employeeId, email: inviteEmail.trim() } }),
    onSuccess: (result) => {
      setIssued(result);
      toast.success("Login account created");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!isAdmin && !roles.includes("hr") && !roles.includes("operations_manager")) return null;

  const data = status.data;
  const isSelf = Boolean(data?.userId && user?.id === data.userId);

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          Account management
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.isLoading && <Skeleton className="h-24 w-full" />}
        {status.isError && (
          <p className="text-sm text-destructive">{errorMessage(status.error)}</p>
        )}

        {data && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  Account status
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {!data.hasAccount ? (
                    <Badge variant="outline">No login account</Badge>
                  ) : data.disabled ? (
                    <Badge variant="destructive">Disabled</Badge>
                  ) : (
                    <Badge>Active</Badge>
                  )}
                  {data.email && (
                    <span className="text-sm text-muted-foreground">{data.email}</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  Current role
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {data.roles.length > 0 ? (
                    data.roles.map((r) => (
                      <Badge key={r} variant="secondary">
                        {ROLE_LABELS[r as AppRole] ?? r}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </div>
                {data.lastSignInAt && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Last sign-in {formatDate(data.lastSignInAt)}
                  </p>
                )}
              </div>
            </div>

            {!data.hasAccount && (
              <div className="space-y-2 rounded-lg border border-dashed p-3">
                <Label htmlFor="invite-email" className="text-xs">
                  Create a login account
                </Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="invite-email"
                    type="email"
                    value={inviteEmail}
                    placeholder="name@peakpointoutsourcing.com"
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={!inviteEmail.trim() || accountMutation.isPending}
                    onClick={() => accountMutation.mutate()}
                  >
                    <UserPlus className="mr-1.5 h-4 w-4" />
                    {accountMutation.isPending ? "Creating…" : "Create account"}
                  </Button>
                </div>
                {issued && (
                  <p className="rounded-md bg-accent px-3 py-2 text-xs text-accent-foreground">
                    Share these once: <strong>{issued.email}</strong> / temporary password{" "}
                    <strong>{issued.tempPassword}</strong>. Ask them to reset it after first
                    sign-in.
                  </p>
                )}
              </div>
            )}

            {isAdmin && data.hasAccount && !isSelf && (
              <div className="space-y-3 border-t pt-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Label className="text-xs">Change role</Label>
                    <Select value={nextRole} onValueChange={setNextRole}>
                      <SelectTrigger className="mt-1">
                        <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_ORDER.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!nextRole || roleMutation.isPending}
                    onClick={() => roleMutation.mutate(nextRole)}
                  >
                    <KeyRound className="mr-1.5 h-4 w-4" />
                    {roleMutation.isPending ? "Saving…" : "Apply role"}
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {data.disabled ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disableMutation.isPending}
                      onClick={() => disableMutation.mutate(false)}
                    >
                      <UserCheck className="mr-1.5 h-4 w-4" />
                      Re-enable account
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmDisable(true)}
                    >
                      <UserMinus className="mr-1.5 h-4 w-4" />
                      Disable account
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => setConfirmTerminate(true)}
                  >
                    Terminate employment
                  </Button>
                </div>
              </div>
            )}

            {isAdmin && !data.hasAccount && data.status !== "terminated" && data.status !== "resigned" && (
              <div className="border-t pt-3">
                <Button size="sm" variant="destructive" onClick={() => setConfirmTerminate(true)}>
                  Terminate employment
                </Button>
              </div>
            )}

            {isSelf && (
              <p className="text-xs text-muted-foreground">
                You cannot change your own role or account status.
              </p>
            )}
          </>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmDisable}
        onOpenChange={setConfirmDisable}
        title="Disable this account?"
        description="The employee will no longer be able to sign in. Their employee record, Employee ID and all history are kept and the account can be re-enabled later."
        confirmLabel="Disable account"
        pending={disableMutation.isPending}
        onConfirm={() => disableMutation.mutate(true)}
      />

      <ConfirmDialog
        open={confirmTerminate}
        onOpenChange={setConfirmTerminate}
        title="Terminate this employee?"
        description={
          <span className="block space-y-3">
            <span className="block">
              The login account is permanently removed and the employee becomes a Former Employee.
              The Employee ID, profile, attendance, performance, tasks, documents and audit history
              are all preserved.
            </span>
            <Textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (optional): end of contract, resignation, performance…"
            />
          </span>
        }
        confirmLabel="Terminate employment"
        pending={terminateMutation.isPending}
        onConfirm={() => terminateMutation.mutate()}
      />
    </Card>
  );
}
