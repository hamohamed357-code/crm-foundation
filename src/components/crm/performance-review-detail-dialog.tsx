import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, initialsOf } from "@/lib/crm";
import { Field } from "@/components/crm/status-badges";
import { LoadingRows } from "@/components/crm/states";

export type ReviewDetail = {
  id: string;
  employee_id: string;
  period_start: string;
  period_end: string;
  overall_score: number | null;
  feedback: string | null;
  created_at: string;
  metrics: Record<string, unknown> | null;
  employee: { id: string; full_name: string; avatar_url: string | null; employee_number: string | null } | null;
  campaign: { id: string; name: string } | null;
  reviewer: { id: string; full_name: string } | null;
};

export function PerformanceReviewDetailDialog({
  open,
  onOpenChange,
  review,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  review: ReviewDetail | null;
}) {
  const history = useQuery({
    queryKey: ["performance-reviews", "history", review?.employee_id],
    enabled: open && !!review?.employee_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("performance_reviews")
        .select("id, period_start, period_end, overall_score")
        .eq("employee_id", review!.employee_id)
        .order("period_start", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (!review) return null;

  const metricsEntries = review.metrics && typeof review.metrics === "object"
    ? Object.entries(review.metrics)
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10">
              <AvatarImage src={review.employee?.avatar_url ?? undefined} />
              <AvatarFallback>{initialsOf(review.employee?.full_name)}</AvatarFallback>
            </Avatar>
            <div>
              <DialogTitle>{review.employee?.full_name ?? "Unknown employee"}</DialogTitle>
              <DialogDescription>
                {review.employee?.employee_number ?? "—"} · {formatDate(review.period_start)} –{" "}
                {formatDate(review.period_end)}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Campaign" value={review.campaign?.name} />
            <Field label="Reviewer" value={review.reviewer?.full_name} />
            <Field label="Created" value={formatDate(review.created_at)} />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Overall score</span>
              <span>{review.overall_score !== null ? review.overall_score.toFixed(1) : "—"}/100</span>
            </div>
            <Progress value={review.overall_score ?? 0} />
          </div>

          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Metrics
            </p>
            {metricsEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No metrics recorded for this review.</p>
            ) : (
              <div className="divide-y rounded-md border">
                {metricsEntries.map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className="text-muted-foreground">{key}</span>
                    <span className="font-medium text-foreground">{String(value)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Feedback
            </p>
            <p className="whitespace-pre-wrap text-sm text-foreground">
              {review.feedback || <span className="text-muted-foreground">No feedback provided.</span>}
            </p>
          </section>

          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Score history
            </p>
            {history.isLoading ? (
              <LoadingRows rows={3} />
            ) : (history.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No prior reviews on record.</p>
            ) : (
              <div className="space-y-2">
                {(history.data ?? []).map((h) => (
                  <div key={h.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {formatDate(h.period_start)} – {formatDate(h.period_end)}
                      </span>
                      <span>{h.overall_score !== null ? h.overall_score.toFixed(1) : "—"}</span>
                    </div>
                    <Progress value={h.overall_score ?? 0} className="h-1.5" />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
