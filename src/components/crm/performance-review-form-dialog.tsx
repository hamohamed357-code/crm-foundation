import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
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
import { useAuth } from "@/hooks/useAuth";
import { NONE, toNullable } from "@/lib/crm";
import { useCampaignOptions, useEmployeeOptions } from "@/hooks/use-crm-refs";

const metricRow = z.object({
  key: z.string().trim().max(80),
  value: z.string().trim().max(200),
});

const schema = z.object({
  employee_id: z.string().min(1, "Select an employee"),
  campaign_id: z.string(),
  period_start: z.string().min(1, "Period start is required"),
  period_end: z.string().min(1, "Period end is required"),
  overall_score: z
    .string()
    .trim()
    .refine((v) => v === "" || !Number.isNaN(Number(v)), "Enter a valid number")
    .optional()
    .or(z.literal("")),
  feedback: z.string().trim().max(4000).optional().or(z.literal("")),
  metrics: z.array(metricRow),
});

export type ReviewFormValues = z.infer<typeof schema>;

export type ReviewRecord = {
  id: string;
  employee_id: string;
  campaign_id: string | null;
  period_start: string;
  period_end: string;
  overall_score: number | null;
  feedback: string | null;
  metrics: Record<string, unknown> | null;
};

const emptyValues: ReviewFormValues = {
  employee_id: "",
  campaign_id: NONE,
  period_start: "",
  period_end: "",
  overall_score: "",
  feedback: "",
  metrics: [{ key: "", value: "" }],
};

function toValues(review: ReviewRecord): ReviewFormValues {
  const metricsEntries = review.metrics && typeof review.metrics === "object"
    ? Object.entries(review.metrics)
    : [];
  return {
    employee_id: review.employee_id,
    campaign_id: review.campaign_id ?? NONE,
    period_start: review.period_start,
    period_end: review.period_end,
    overall_score: review.overall_score !== null ? String(review.overall_score) : "",
    feedback: review.feedback ?? "",
    metrics:
      metricsEntries.length > 0
        ? metricsEntries.map(([key, value]) => ({ key, value: String(value) }))
        : [{ key: "", value: "" }],
  };
}

export function PerformanceReviewFormDialog({
  open,
  onOpenChange,
  review,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  review?: ReviewRecord | null;
}) {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const employees = useEmployeeOptions();
  const campaigns = useCampaignOptions();

  const form = useForm<ReviewFormValues>({
    resolver: zodResolver(schema),
    defaultValues: review ? toValues(review) : emptyValues,
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "metrics" });

  useEffect(() => {
    if (open) form.reset(review ? toValues(review) : emptyValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, review?.id]);

  const mutation = useMutation({
    mutationFn: async (values: ReviewFormValues) => {
      const metrics: Record<string, string> = {};
      values.metrics.forEach((m) => {
        const key = m.key.trim();
        if (key) metrics[key] = m.value.trim();
      });

      const payload = {
        employee_id: values.employee_id,
        campaign_id: toNullable(values.campaign_id),
        period_start: values.period_start,
        period_end: values.period_end,
        overall_score: values.overall_score && values.overall_score !== "" ? Number(values.overall_score) : null,
        feedback: toNullable(values.feedback),
        metrics,
        reviewer_id: profile?.id ?? null,
      };

      if (review) {
        const { error } = await supabase
          .from("performance_reviews")
          .update(payload)
          .eq("id", review.id);
        if (error) throw error;
        return review.id;
      }
      const { data, error } = await supabase
        .from("performance_reviews")
        .insert(payload)
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["performance-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["performance-stats"] });
      toast.success(review ? "Review updated" : "Review created");
      onOpenChange(false);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{review ? "Edit performance review" : "New performance review"}</DialogTitle>
          <DialogDescription>
            {review
              ? "Update the review period, score, metrics and feedback."
              : "Record a review period, score and metrics for an employee."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            className="space-y-5"
            onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="employee_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Employee</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select employee" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {(employees.data ?? []).map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.label}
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
                name="campaign_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Campaign</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="No campaign" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>No campaign</SelectItem>
                        {(campaigns.data ?? []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.label}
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
                name="period_start"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Period start</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="period_end"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Period end</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="overall_score"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Overall score (0–100)</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.1" min="0" max="100" placeholder="e.g. 87.5" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Metrics
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => append({ key: "", value: "" })}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add metric
                </Button>
              </div>
              <div className="space-y-2">
                {fields.map((field, index) => (
                  <div key={field.id} className="flex items-center gap-2">
                    <Input
                      placeholder="Metric name (e.g. Quality Score)"
                      {...form.register(`metrics.${index}.key` as const)}
                    />
                    <Input
                      placeholder="Value"
                      {...form.register(`metrics.${index}.value` as const)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => remove(index)}
                      disabled={fields.length === 1}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>

            <FormField
              control={form.control}
              name="feedback"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Feedback</FormLabel>
                  <FormControl>
                    <Textarea rows={4} placeholder="Manager feedback and notes" {...field} />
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
                {mutation.isPending ? "Saving…" : review ? "Save changes" : "Create review"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
