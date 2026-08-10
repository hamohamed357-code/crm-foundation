import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { hireApplicant } from "@/lib/account.functions";
import { NONE } from "@/lib/crm";
import { EMPLOYMENT_TYPE_OPTIONS, type EmploymentType } from "@/lib/crm";
import { useCampaignOptions, useTeamOptions } from "@/hooks/use-crm-refs";

export function ApplicantHireDialog({
  open,
  onOpenChange,
  applicantId,
  defaultJobTitle,
  defaultCampaignId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicantId: string;
  defaultJobTitle: string | null;
  defaultCampaignId: string | null;
}) {
  const queryClient = useQueryClient();
  const hire = useServerFn(hireApplicant);
  const teams = useTeamOptions();
  const campaigns = useCampaignOptions();

  const [jobTitle, setJobTitle] = useState(defaultJobTitle ?? "");
  const [department, setDepartment] = useState("");
  const [employmentType, setEmploymentType] = useState<EmploymentType>("full_time");
  const [dateJoined, setDateJoined] = useState(new Date().toISOString().slice(0, 10));
  const [teamId, setTeamId] = useState(NONE);
  const [campaignId, setCampaignId] = useState(defaultCampaignId ?? NONE);
  const [createAccount, setCreateAccount] = useState(true);

  const [result, setResult] = useState<{
    employeeId: string;
    employeeNumber: string | null;
    credentials: { email: string; tempPassword: string } | null;
  } | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      return hire({
        data: {
          applicantId,
          ...(jobTitle.trim() ? { jobTitle: jobTitle.trim() } : {}),
          ...(department.trim() ? { department: department.trim() } : {}),
          employmentType,
          ...(dateJoined ? { dateJoined } : {}),
          teamId: teamId === NONE ? null : teamId,
          campaignId: campaignId === NONE ? null : campaignId,
          createAccount,
        },
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      queryClient.invalidateQueries({ queryKey: ["applicant"] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
      setResult(data);
      toast.success(`Hired — employee ID ${data.employeeNumber ?? data.employeeId}`);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Could not complete hiring");
    },
  });

  const close = () => {
    setResult(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-md">
        {result ? (
          <>
            <DialogHeader>
              <DialogTitle>Candidate hired</DialogTitle>
              <DialogDescription>
                Employee ID <span className="font-medium text-foreground">{result.employeeNumber}</span> has
                been created.
              </DialogDescription>
            </DialogHeader>
            {result.credentials && (
              <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
                <p className="font-medium text-foreground">Temporary login credentials</p>
                <p>
                  Email: <span className="font-mono">{result.credentials.email}</span>
                </p>
                <p>
                  Password: <span className="font-mono">{result.credentials.tempPassword}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  This password is shown once. Share it securely with the new employee.
                </p>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Close
              </Button>
              <Button asChild>
                <Link to="/employees/$employeeId" params={{ employeeId: result.employeeId }}>
                  View employee
                </Link>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Hire candidate</DialogTitle>
              <DialogDescription>
                This creates a permanent employee record. An Employee ID is generated automatically —
                it can never be typed manually.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Job title</Label>
                  <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Department</Label>
                  <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Employment type</Label>
                  <Select value={employmentType} onValueChange={(v) => setEmploymentType(v as EmploymentType)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EMPLOYMENT_TYPE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Start date</Label>
                  <Input type="date" value={dateJoined} onChange={(e) => setDateJoined(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Team</Label>
                  <Select value={teamId} onValueChange={setTeamId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Unassigned</SelectItem>
                      {(teams.data ?? []).map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Campaign</Label>
                  <Select value={campaignId} onValueChange={setCampaignId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Unassigned</SelectItem>
                      {(campaigns.data ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={createAccount} onCheckedChange={(v) => setCreateAccount(v === true)} />
                Create a login account for this employee
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
                {mutation.isPending ? "Hiring…" : "Hire candidate"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
