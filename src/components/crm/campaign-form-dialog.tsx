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
  FormDescription,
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
import { CAMPAIGN_STATUS_OPTIONS, NONE, toNullable, type CampaignStatus } from "@/lib/crm";
import { useClientOptions, useProfileOptions } from "@/hooks/use-crm-refs";

const schema = z
  .object({
    name: z.string().trim().min(2, "Enter a campaign name"),
    client_id: z.string(),
    status: z.string(),
    start_date: z.string().optional().or(z.literal("")),
    end_date: z.string().optional().or(z.literal("")),
    required_agents: z.coerce.number().int().min(0, "Cannot be negative").max(100000),
    team_leader_id: z.string(),
    shift: z.string().trim().max(120).optional().or(z.literal("")),
    description: z.string().trim().max(4000).optional().or(z.literal("")),
    notes: z.string().trim().max(4000).optional().or(z.literal("")),
  })
  .refine((v) => !v.start_date || !v.end_date || v.start_date <= v.end_date, {
    message: "End date must be after the start date",
    path: ["end_date"],
  });

export type CampaignFormValues = z.input<typeof schema>;

export type CampaignRecord = {
  id: string;
  name: string;
  client_id: string | null;
  status: CampaignStatus;
  start_date: string | null;
  end_date: string | null;
  required_agents: number;
  team_leader_id: string | null;
  shift: string | null;
  description: string | null;
  notes: string | null;
};

const emptyValues: CampaignFormValues = {
  name: "",
  client_id: NONE,
  status: "planned",
  start_date: "",
  end_date: "",
  required_agents: 0,
  team_leader_id: NONE,
  shift: "",
  description: "",
  notes: "",
};

export function CampaignFormDialog({
  open,
  onOpenChange,
  campaign,
  defaultClientId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign?: CampaignRecord | null;
  defaultClientId?: string;
}) {
  const queryClient = useQueryClient();
  const clients = useClientOptions();
  const leaders = useProfileOptions();

  const form = useForm<CampaignFormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues,
  });

  useEffect(() => {
    if (!open) return;
    form.reset(
      campaign
        ? {
            name: campaign.name ?? "",
            client_id: campaign.client_id ?? NONE,
            status: campaign.status,
            start_date: campaign.start_date ?? "",
            end_date: campaign.end_date ?? "",
            required_agents: campaign.required_agents ?? 0,
            team_leader_id: campaign.team_leader_id ?? NONE,
            shift: campaign.shift ?? "",
            description: campaign.description ?? "",
            notes: campaign.notes ?? "",
          }
        : { ...emptyValues, client_id: defaultClientId ?? NONE },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, campaign?.id, defaultClientId]);

  const mutation = useMutation({
    mutationFn: async (values: CampaignFormValues) => {
      const payload = {
        name: String(values.name).trim(),
        client_id: toNullable(values.client_id),
        status: values.status as CampaignStatus,
        start_date: toNullable(values.start_date),
        end_date: toNullable(values.end_date),
        required_agents: Number(values.required_agents) || 0,
        team_leader_id: toNullable(values.team_leader_id),
        shift: toNullable(values.shift),
        description: toNullable(values.description),
        notes: toNullable(values.notes),
      };
      if (campaign) {
        const { error } = await supabase.from("campaigns").update(payload).eq("id", campaign.id);
        if (error) throw error;
        return campaign.id;
      }
      const { data, error } = await supabase.from("campaigns").insert(payload).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["campaign"] });
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      queryClient.invalidateQueries({ queryKey: ["client"] });
      queryClient.invalidateQueries({ queryKey: ["ref"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
      toast.success(campaign ? "Campaign updated" : "Campaign created");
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
          <DialogTitle>{campaign ? "Edit campaign" : "Create campaign"}</DialogTitle>
          <DialogDescription>
            A campaign belongs to a client and is delivered by an assigned team.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Campaign name</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="client_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Client</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Unassigned" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Unassigned</SelectItem>
                        {(clients.data ?? []).map((c) => (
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
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CAMPAIGN_STATUS_OPTIONS.map((o) => (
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
              <FormField
                control={form.control}
                name="required_agents"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Required agents</FormLabel>
                    <FormControl>
                      <Input type="number" min={0} {...field} />
                    </FormControl>
                    <FormDescription>
                      Assigned headcount is derived from employee assignments.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="start_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Start date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="end_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>End date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="team_leader_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Team leader</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Unassigned" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Unassigned</SelectItem>
                        {(leaders.data ?? []).map((p) => (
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
              <FormField
                control={form.control}
                name="shift"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Shift</FormLabel>
                    <FormControl>
                      <Input placeholder="Night shift, 22:00–06:00" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Saving…" : campaign ? "Save changes" : "Create campaign"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
