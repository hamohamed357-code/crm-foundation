import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Pencil, Plus, Trash2, UserCheck, XCircle } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { canDeleteRecords } from "@/lib/permissions";
import { formatDate } from "@/lib/crm";
import { Field } from "@/components/crm/status-badges";
import { ConfirmDialog, ErrorState, LoadingRows } from "@/components/crm/states";
import {
  APPLICANT_STAGE,
  APPLICANT_STAGE_OPTIONS,
  nextStage,
  type ApplicantStage,
} from "@/components/crm/applicant-lib";
import { ApplicantFormDialog } from "@/components/crm/applicant-form-dialog";
import { ApplicantHireDialog } from "@/components/crm/applicant-hire-dialog";
import { InterviewFormDialog, type InterviewRecord } from "@/components/crm/interview-form-dialog";

type ApplicantDetail = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  position_applied: string | null;
  stage: ApplicantStage;
  source: string | null;
  notes: string | null;
  rejected_reason: string | null;
  hired_employee_id: string | null;
  applied_at: string;
  campaign_id: string | null;
  campaign: { id: string; name: string } | null;
  hired_employee: { id: string; full_name: string; employee_number: string | null } | null;
};

export function ApplicantDetailSheet({
  applicantId,
  onOpenChange,
}: {
  applicantId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { roles } = useAuth();
  const canDelete = canDeleteRecords(roles);
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [hireOpen, setHireOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [interviewFormOpen, setInterviewFormOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState<InterviewRecord | null>(null);
  const [deleteInterviewId, setDeleteInterviewId] = useState<string | null>(null);

  const open = Boolean(applicantId);

  const query = useQuery({
    queryKey: ["applicant", applicantId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applicants")
        .select(
          "*, campaign:campaigns(id, name), hired_employee:employees!applicants_hired_employee_id_fkey(id, full_name, employee_number)",
        )
        .eq("id", applicantId as string)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as ApplicantDetail | null;
    },
  });

  const interviews = useQuery({
    queryKey: ["applicant-interviews", applicantId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("interviews")
        .select("*, interviewer:profiles(id, full_name)")
        .eq("applicant_id", applicantId as string)
        .order("scheduled_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as (InterviewRecord & {
        interviewer: { id: string; full_name: string } | null;
      })[];
    },
  });

  const stageMutation = useMutation({
    mutationFn: async (stage: ApplicantStage) => {
      const { error } = await supabase.from("applicants").update({ stage }).eq("id", applicantId as string);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applicant", applicantId] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      toast.success("Stage updated");
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not update stage"),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("applicants")
        .update({ stage: "rejected", rejected_reason: rejectReason.trim() || null })
        .eq("id", applicantId as string);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applicant", applicantId] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      toast.success("Applicant rejected");
      setRejectOpen(false);
      setRejectReason("");
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not reject"),
  });

  const deleteInterviewMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("interviews").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applicant-interviews", applicantId] });
      toast.success("Interview removed");
      setDeleteInterviewId(null);
    },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not delete"),
  });

  const applicant = query.data;
  const next = applicant ? nextStage(applicant.stage) : null;
  const isFinal = applicant?.stage === "hired" || applicant?.stage === "rejected";

  return (
    <>
      <Sheet open={open} onOpenChange={(v) => !v && onOpenChange(false)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          {query.isLoading ? (
            <div className="mt-6">
              <LoadingRows rows={5} />
            </div>
          ) : query.isError ? (
            <div className="mt-6">
              <ErrorState
                {...(query.error instanceof Error ? { message: query.error.message } : {})}
                onRetry={() => void query.refetch()}
              />
            </div>
          ) : !applicant ? null : (
            <div className="space-y-6">
              <SheetHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <SheetTitle>{applicant.full_name}</SheetTitle>
                    <SheetDescription>
                      {applicant.position_applied || "No position specified"}
                    </SheetDescription>
                  </div>
                  <Badge variant={APPLICANT_STAGE[applicant.stage].variant}>
                    {APPLICANT_STAGE[applicant.stage].label}
                  </Badge>
                </div>
              </SheetHeader>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                  <Pencil className="mr-1.5 h-3.5 w-3.5" />
                  Edit
                </Button>
                {!isFinal && next && (
                  <Button size="sm" onClick={() => stageMutation.mutate(next)} disabled={stageMutation.isPending}>
                    Advance to {APPLICANT_STAGE[next].label}
                  </Button>
                )}
                {applicant.stage !== "hired" && applicant.stage !== "rejected" && (
                  <Button size="sm" variant="outline" onClick={() => setRejectOpen(true)}>
                    <XCircle className="mr-1.5 h-3.5 w-3.5" />
                    Reject
                  </Button>
                )}
                {applicant.stage !== "hired" && !applicant.hired_employee_id && (
                  <Button size="sm" variant="default" onClick={() => setHireOpen(true)}>
                    <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                    Hire candidate
                  </Button>
                )}
              </div>

              {applicant.stage !== "hired" && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Move to stage:</span>
                  <Select
                    value={applicant.stage}
                    onValueChange={(v) => stageMutation.mutate(v as ApplicantStage)}
                  >
                    <SelectTrigger className="h-8 w-44 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {APPLICANT_STAGE_OPTIONS.filter((o) => o.value !== "hired").map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {applicant.hired_employee_id && (
                <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                  <p className="font-medium text-foreground">Hired</p>
                  <p className="text-muted-foreground">
                    Linked employee:{" "}
                    {applicant.hired_employee ? (
                      <Link
                        to="/employees/$employeeId"
                        params={{ employeeId: applicant.hired_employee.id }}
                        className="text-foreground hover:underline"
                      >
                        {applicant.hired_employee.full_name} (
                        {applicant.hired_employee.employee_number ?? "—"})
                      </Link>
                    ) : (
                      "—"
                    )}
                  </p>
                </div>
              )}

              {applicant.stage === "rejected" && applicant.rejected_reason && (
                <Field label="Rejection reason" value={applicant.rejected_reason} />
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Email" value={applicant.email} />
                <Field label="Phone" value={applicant.phone} />
                <Field label="Campaign" value={applicant.campaign?.name} />
                <Field label="Source" value={applicant.source} />
                <Field label="Applied" value={formatDate(applicant.applied_at)} />
              </div>
              <Field label="Notes" value={applicant.notes} />

              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Interviews
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingInterview(null);
                      setInterviewFormOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Schedule
                  </Button>
                </div>

                {interviews.isLoading ? (
                  <LoadingRows rows={2} />
                ) : (interviews.data ?? []).length === 0 ? (
                  <p className="flex items-center gap-2 rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
                    <CalendarClock className="h-4 w-4" />
                    No interviews scheduled yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>When</TableHead>
                          <TableHead>Interviewer</TableHead>
                          <TableHead>Mode</TableHead>
                          <TableHead>Result</TableHead>
                          <TableHead />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(interviews.data ?? []).map((iv) => (
                          <TableRow key={iv.id}>
                            <TableCell className="whitespace-nowrap text-sm">
                              {new Date(iv.scheduled_at).toLocaleString(undefined, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {iv.interviewer?.full_name ?? "—"}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">{iv.mode ?? "—"}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {iv.result ? iv.result.replace("_", " ") : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7"
                                  onClick={() => {
                                    setEditingInterview(iv);
                                    setInterviewFormOpen(true);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                {canDelete && (
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-destructive"
                                    onClick={() => setDeleteInterviewId(iv.id)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {applicant && (
        <>
          <ApplicantFormDialog open={editOpen} onOpenChange={setEditOpen} applicant={applicant} />
          <ApplicantHireDialog
            open={hireOpen}
            onOpenChange={setHireOpen}
            applicantId={applicant.id}
            defaultJobTitle={applicant.position_applied}
            defaultCampaignId={applicant.campaign?.id ?? null}
          />
          <InterviewFormDialog
            open={interviewFormOpen}
            onOpenChange={setInterviewFormOpen}
            applicantId={applicant.id}
            interview={editingInterview}
          />
        </>
      )}

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject candidate</DialogTitle>
            <DialogDescription>Optionally record a reason for the rejection.</DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            placeholder="Reason (optional)"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => rejectMutation.mutate()}
              disabled={rejectMutation.isPending}
            >
              {rejectMutation.isPending ? "Rejecting…" : "Reject applicant"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteInterviewId)}
        onOpenChange={(v) => !v && setDeleteInterviewId(null)}
        title="Delete this interview?"
        description="This cannot be undone."
        onConfirm={() => deleteInterviewId && deleteInterviewMutation.mutate(deleteInterviewId)}
        pending={deleteInterviewMutation.isPending}
      />
    </>
  );
}
