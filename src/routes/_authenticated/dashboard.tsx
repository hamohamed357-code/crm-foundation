import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  Building2,
  Megaphone,
  UserSearch,
  CalendarCheck,
  ListChecks,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { useAuth } from "@/hooks/useAuth";
import { LEADERSHIP, ROLE_LABELS, primaryRole } from "@/lib/permissions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — PeakPoint Operations Platform" },
      {
        name: "description",
        content: "Role-aware operational overview for PeakPoint Outsourcing staff.",
      },
    ],
  }),
  component: DashboardPage,
});

type Counts = {
  employees: number;
  clients: number;
  campaigns: number;
  applicants: number;
  myTasks: number;
};

function DashboardPage() {
  const { profile, user, roles } = useAuth();
  const isManagement = roles.some((r) => LEADERSHIP.includes(r));

  const { data, isLoading } = useQuery<Counts>({
    queryKey: ["dashboard-counts", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const head = { count: "exact" as const, head: true };
      const [employees, clients, campaigns, applicants, myTasks] = await Promise.all([
        supabase.from("employees").select("id", head).eq("status", "active"),
        supabase.from("clients").select("id", head).eq("status", "active"),
        supabase.from("campaigns").select("id", head).eq("status", "active"),
        supabase.from("applicants").select("id", head).not("stage", "in", "(hired,rejected)"),
        supabase.from("tasks").select("id", head).eq("assignee_id", user!.id).neq("status", "done"),
      ]);
      return {
        employees: employees.count ?? 0,
        clients: clients.count ?? 0,
        campaigns: campaigns.count ?? 0,
        applicants: applicants.count ?? 0,
        myTasks: myTasks.count ?? 0,
      };
    },
  });

  const firstName = (profile?.full_name || user?.email || "there").split(" ")[0];

  const managementStats = [
    { label: "Active employees", value: data?.employees, icon: Users },
    { label: "Active clients", value: data?.clients, icon: Building2 },
    { label: "Active campaigns", value: data?.campaigns, icon: Megaphone },
    { label: "Open applicants", value: data?.applicants, icon: UserSearch },
  ];

  const employeeStats = [
    { label: "My open tasks", value: data?.myTasks, icon: ListChecks },
    { label: "Active campaigns", value: data?.campaigns, icon: Megaphone },
  ];

  const stats = isManagement ? managementStats : employeeStats;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Good to see you, ${firstName}`}
        description="Live figures from your workspace. You only see what your role permits."
        actions={<Badge variant="secondary">{ROLE_LABELS[primaryRole(roles)]}</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="shadow-none">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {stat.label}
              </CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-8 w-14" />
              ) : (
                <p className="text-3xl font-semibold tabular-nums text-foreground">
                  {stat.value ?? 0}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Recent activity</CardTitle>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={CalendarCheck}
              title="No activity recorded yet"
              description="Activity appears here as your team adds employees, campaigns, applicants and tasks. Nothing is simulated — every figure on this page comes from your own database."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your access</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-start gap-2 rounded-md bg-muted p-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p className="text-sm text-muted-foreground">
                Role-based access is enforced in the database itself, not only in the interface.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roles.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No role assigned yet. Ask an administrator to grant you access.
                </p>
              ) : (
                roles.map((r) => (
                  <Badge key={r} variant="outline">
                    {ROLE_LABELS[r]}
                  </Badge>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
