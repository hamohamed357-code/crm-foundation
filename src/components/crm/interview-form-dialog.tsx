import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { NONE, toNullable } from "@/lib/crm";
import { useProfileOptions } from "@/hooks/use-crm-refs";

const MODE_OPTIONS = ["Phone", "Video call", "In person", "Panel"];
const RESULT_OPTIONS = ["pending", "passed", "failed", "no_show"];

const schema = z.object({
  scheduled_at: z.string().trim().min(1, "Pick a date and time"),
  interviewer_id: z.string(),
  mode: z.string(),
  result: z.string(),
  feedback: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type InterviewFormValues = z.infer<typeof schema>;

export type InterviewRecord = {
  id: string;
  scheduled_at: string;
  interviewer_id: string | null;
  mode: string | null;
  result: string | null;
  feedback: string | null;
};

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const emptyValues: InterviewFormValues = {
  scheduled_at: "",
  interviewer_id: NONE,
  mode: NONE,
  result: "pending",
  feedback: "",
};

function toValues(interview: InterviewRecord): InterviewFormValues {
  return {
    scheduled_at: toLocalInput(interview.scheduled_at),
    interviewer_id: interview.interviewer_id ?? NONE,
    mode: interview.mode ?? NONE,
    result: interview.result ?? "pending",
    feedback: interview.feedback ?? "",
  };
}

export function InterviewFormDialog({
  open,
  onOpenChange,
  applicantId,
  interview,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicantId: string;
  interview?: InterviewRecord | null;
}) {
  const queryClient = useQueryClient();
  const interviewers = useProfileOptions();

  const form = useForm<InterviewFormValues>({
    resolver: zodResolver(schema),
    defaultValues: interview ? toValues(interview) : emptyValues,
  });

  useEffect(() => {
    if (open) form.reset(interview ? toValues(interview) : emptyValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, interview?.id]);

  const mutation = useMutation({
    mutationFn: async (values: InterviewFormValues) => {
      const payload = {
        applicant_id: applicantId,
        scheduled_at: new Date(values.scheduled_at).toISOString(),
        interviewer_id: toNullable(values.interviewer_id),
        mode: toNullable(values.mode),
        result: toNullable(values.result),
        feedback: toNullable(values.feedback),
      };
      if (interview) {
        const { error } = await supabase.from("interviews").update(payload).eq("id", interview.id);
        if (error) throw error;
        return interview.id;
      }
      const { error } = await supabase.from("interviews").insert(payload);
      if (error) throw error;
      return applicantId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applicant-interviews", applicantId] });
      toast.success(interview ? "Interview updated" : "Interview scheduled");
      onOpenChange(false);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{interview ? "Edit interview" : "Schedule interview"}</DialogTitle>
          <DialogDescription>
            {interview ? "Update the interview details." : "Set up a new interview for this candidate."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form className="space-y-4" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
            <FormField
              control={form.control}
              name="scheduled_at"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Date &amp; time</FormLabel>
                  <FormControl>
                    <Input type="datetime-local" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="interviewer_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Interviewer</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Unassigned" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={NONE}>Unassigned</SelectItem>
                      {(interviewers.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="mode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Mode</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Unspecified" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Unspecified</SelectItem>
                        {MODE_OPTIONS.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="result"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Result</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {RESULT_OPTIONS.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r.replace("_", " ")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="feedback"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Feedback</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Saving…" : interview ? "Save changes" : "Schedule"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
