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
import { toNullable } from "@/lib/crm";
import { useEmployeeOptions } from "@/hooks/use-crm-refs";
import { ATTENDANCE_STATUS_OPTIONS, type AttendanceStatus } from "@/components/crm/attendance-status";

const schema = z.object({
  employee_id: z.string().min(1, "Select an employee"),
  work_date: z.string().min(1, "Select a date"),
  status: z.string(),
  clock_in: z.string().optional().or(z.literal("")),
  clock_out: z.string().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type AttendanceFormValues = z.infer<typeof schema>;

export type AttendanceRecord = {
  id: string;
  employee_id: string;
  work_date: string;
  status: AttendanceStatus;
  clock_in: string | null;
  clock_out: string | null;
  notes: string | null;
};

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const todayStr = () => new Date().toISOString().slice(0, 10);

const emptyValues: AttendanceFormValues = {
  employee_id: "",
  work_date: todayStr(),
  status: "present",
  clock_in: "",
  clock_out: "",
  notes: "",
};

function toValues(record: AttendanceRecord): AttendanceFormValues {
  return {
    employee_id: record.employee_id,
    work_date: record.work_date,
    status: record.status,
    clock_in: toLocalInput(record.clock_in),
    clock_out: toLocalInput(record.clock_out),
    notes: record.notes ?? "",
  };
}

function computeWorkedMinutes(clockIn: string, clockOut: string): number | null {
  if (!clockIn || !clockOut) return null;
  const inMs = new Date(clockIn).getTime();
  const outMs = new Date(clockOut).getTime();
  if (Number.isNaN(inMs) || Number.isNaN(outMs) || outMs <= inMs) return null;
  return Math.round((outMs - inMs) / 60000);
}

export function AttendanceFormDialog({
  open,
  onOpenChange,
  record,
  defaultEmployeeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record?: AttendanceRecord | null;
  defaultEmployeeId?: string;
}) {
  const queryClient = useQueryClient();
  const employees = useEmployeeOptions();

  const form = useForm<AttendanceFormValues>({
    resolver: zodResolver(schema),
    defaultValues: record
      ? toValues(record)
      : { ...emptyValues, employee_id: defaultEmployeeId ?? "" },
  });

  useEffect(() => {
    if (open) {
      form.reset(record ? toValues(record) : { ...emptyValues, employee_id: defaultEmployeeId ?? "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record?.id]);

  const mutation = useMutation({
    mutationFn: async (values: AttendanceFormValues) => {
      const clockIn = values.clock_in ? new Date(values.clock_in).toISOString() : null;
      const clockOut = values.clock_out ? new Date(values.clock_out).toISOString() : null;
      const payload = {
        employee_id: values.employee_id,
        work_date: values.work_date,
        status: values.status as AttendanceStatus,
        clock_in: clockIn,
        clock_out: clockOut,
        worked_minutes: computeWorkedMinutes(clockIn ?? "", clockOut ?? ""),
        notes: toNullable(values.notes),
      };

      const { error } = await supabase
        .from("attendance")
        .upsert(payload, { onConflict: "employee_id,work_date" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      toast.success(record ? "Attendance record updated" : "Attendance record saved");
      onOpenChange(false);
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : "Something went wrong";
      toast.error(message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{record ? "Edit attendance record" : "Add attendance record"}</DialogTitle>
          <DialogDescription>
            {record
              ? "Update the status, times or notes for this record."
              : "Record attendance for an employee on a given date."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          >
            <FormField
              control={form.control}
              name="employee_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Employee</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange} disabled={!!record}>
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

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="work_date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} disabled={!!record} />
                    </FormControl>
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
                        {ATTENDANCE_STATUS_OPTIONS.map((o) => (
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

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="clock_in"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Clock in</FormLabel>
                    <FormControl>
                      <Input type="datetime-local" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="clock_out"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Clock out</FormLabel>
                    <FormControl>
                      <Input type="datetime-local" {...field} />
                    </FormControl>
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
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Saving…" : record ? "Save changes" : "Add record"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
