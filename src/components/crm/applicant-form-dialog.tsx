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
import { useCampaignOptions } from "@/hooks/use-crm-refs";
import { APPLICANT_STAGE_OPTIONS, SOURCE_OPTIONS, type ApplicantStage } from "@/components/crm/applicant-lib";

const schema = z.object({
  full_name: z.string().trim().min(2, "Enter the applicant's full name"),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  position_applied: z.string().trim().max(120).optional().or(z.literal("")),
  campaign_id: z.string(),
  source: z.string(),
  stage: z.string(),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type ApplicantFormValues = z.infer<typeof schema>;

export type ApplicantRecord = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  position_applied: string | null;
  campaign_id: string | null;
  source: string | null;
  stage: ApplicantStage;
  notes: string | null;
};

const emptyValues: ApplicantFormValues = {
  full_name: "",
  email: "",
  phone: "",
  position_applied: "",
  campaign_id: NONE,
  source: NONE,
  stage: "applied",
  notes: "",
};

function toValues(applicant: ApplicantRecord): ApplicantFormValues {
  return {
    full_name: applicant.full_name ?? "",
    email: applicant.email ?? "",
    phone: applicant.phone ?? "",
    position_applied: applicant.position_applied ?? "",
    campaign_id: applicant.campaign_id ?? NONE,
    source: applicant.source ?? NONE,
    stage: applicant.stage,
    notes: applicant.notes ?? "",
  };
}

export function ApplicantFormDialog({
  open,
  onOpenChange,
  applicant,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicant?: ApplicantRecord | null;
}) {
  const queryClient = useQueryClient();
  const campaigns = useCampaignOptions();

  const form = useForm<ApplicantFormValues>({
    resolver: zodResolver(schema),
    defaultValues: applicant ? toValues(applicant) : emptyValues,
  });

  useEffect(() => {
    if (open) form.reset(applicant ? toValues(applicant) : emptyValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, applicant?.id]);

  const mutation = useMutation({
    mutationFn: async (values: ApplicantFormValues) => {
      const payload = {
        full_name: values.full_name.trim(),
        email: toNullable(values.email),
        phone: toNullable(values.phone),
        position_applied: toNullable(values.position_applied),
        campaign_id: toNullable(values.campaign_id),
        source: toNullable(values.source),
        stage: values.stage as ApplicantStage,
        notes: toNullable(values.notes),
      };

      if (applicant) {
        const { error } = await supabase.from("applicants").update(payload).eq("id", applicant.id);
        if (error) throw error;
        return applicant.id;
      }
      const { data, error } = await supabase.from("applicants").insert(payload).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      queryClient.invalidateQueries({ queryKey: ["applicant"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
      toast.success(applicant ? "Applicant updated" : "Applicant added");
      onOpenChange(false);
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{applicant ? "Edit applicant" : "Add applicant"}</DialogTitle>
          <DialogDescription>
            {applicant
              ? "Update this candidate's details."
              : "Record a new candidate in the recruitment pipeline."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form className="space-y-4" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="full_name"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>Full name</FormLabel>
                    <FormControl>
                      <Input placeholder="Jane Doe" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="name@example.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="position_applied"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Position applied</FormLabel>
                    <FormControl>
                      <Input placeholder="Customer Service Agent" {...field} />
                    </FormControl>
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
                          <SelectValue placeholder="Unassigned" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Unassigned</SelectItem>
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
                name="source"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Source</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Unspecified" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Unspecified</SelectItem>
                        {SOURCE_OPTIONS.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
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
                name="stage"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Stage</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {APPLICANT_STAGE_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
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
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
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
                {mutation.isPending ? "Saving…" : applicant ? "Save changes" : "Add applicant"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
