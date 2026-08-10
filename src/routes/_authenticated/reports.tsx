import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-primitives";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { staffingGap } from "@/lib/crm";
import { ErrorState, LoadingRows } from "@/components/crm/states";
import { BarList, ReportCard, ReportSection, StatCard } from "@/components/crm/report-sections";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports — PeakPoint Operations Platform" },
      { name: "description", content: "Operational and business reporting." },
    ],
  }),
  component: ReportsPage,
});

const FORMER_STATUSES = ["terminated", "resigned"];

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function ReportsPage() {
  const [attendanceFrom, setAttendanceFrom] = useState(isoDaysAgo(30));
  const [attendanceTo, setAttendanceTo] = useState(todayIso());

  const employeesQuery = useQuery({
    queryKey: ["reports", "employees"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, status, department, employment_type, campaign_id, team:teams(id, name)");
      if (error) throw error;
      return data ?? [];
    },
  });

  const attendanceQuery = useQuery({
    queryKey: ["reports", "attendance", attendanceFrom, attendanceTo],
    enabled: !!attendanceFrom && !!attendanceTo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, status, work_date")
        .gte("work_date", attendanceFrom)
        .lte("work_date", attendanceTo);
      if (error) throw error;
      return data ?? [];
    },
  });

  const applicantsQuery = useQuery({
    queryKey: ["reports", "applicants"],
    queryFn: async () => {
      const { data, error } = await supabase.from("applicants").select("id, stage");
      if (error) throw error;
      return data ?? [];
    },
  });

  const interviewsQuery = useQuery({
    queryKey: ["reports", "interviews"],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("interviews")
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });

  const campaignsQuery = useQuery({
    queryKey: ["reports", "campaigns"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select("id, name, status, required_agents");
      if (error) throw error;
      return data ?? [];
    },
  });

  const performanceQuery = useQuery({
    queryKey: ["reports", "performance"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("performance_reviews")
        .select(
          "id, overall_score, campaign_id, campaign:campaigns(name), employee:employees(team_id, team:teams(name))",
        );
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        overall_score: number | null;
        campaign_id: string | null;
        campaign: { name: string } | null;
        employee: { team_id: string | null; team: { name: string } | null } | null;
      }[];
    },
  });

  const employees = employeesQuery.data ?? [];
  const activeEmployees = employees.filter((e) => !FORMER_STATUSES.includes(e.status));
  const formerEmployees = employees.filter((e) => FORMER_STATUSES.includes(e.status));

  const byDepartment = useMemo(() => {
    const map = new Map<string, number>();
    activeEmployees.forEach((e) => {
      const key = e.department?.trim() || "Unassigned";
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeEmployees]);

  const byTeam = useMemo(() => {
    const map = new Map<string, number>();
    activeEmployees.forEach((e) => {
      const key = e.team?.name || "Unassigned";
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeEmployees]);

  const byEmploymentType = useMemo(() => {
    const map = new Map<string, number>();
    activeEmployees.forEach((e) => {
      const key = e.employment_type;
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [activeEmployees]);

  const attendance = attendanceQuery.data ?? [];
  const attendanceCounts = useMemo(() => {
    const counts = { present: 0, late: 0, absent: 0, on_leave: 0, holiday: 0, rest_day: 0 };
    attendance.forEach((a) => {
      if (a.status in counts) counts[a.status as keyof typeof counts] += 1;
    });
    return counts;
  }, [attendance]);
  const attendanceTotal = attendance.length;
  const attendanceRate =
    attendanceTotal > 0
      ? ((attendanceCounts.present + attendanceCounts.late) / attendanceTotal) * 100
      : null;

  const applicants = applicantsQuery.data ?? [];
  const byStage = useMemo(() => {
    const map = new Map<string, number>();
    applicants.forEach((a) => map.set(a.stage, (map.get(a.stage) ?? 0) + 1));
    return Array.from(map.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [applicants]);
  const hiredCount = applicants.filter((a) => a.stage === "hired").length;
  const rejectedCount = applicants.filter((a) => a.stage === "rejected").length;

  const campaigns = campaignsQuery.data ?? [];
  const activeCampaigns = campaigns.filter((c) => c.status === "active");
  const employeesPerCampaign = useMemo(() => {
    const map = new Map<string, number>();
    employees.forEach((e) => {
      if (e.campaign_id) map.set(e.campaign_id, (map.get(e.campaign_id) ?? 0) + 1);
    });
    return map;
  }, [employees]);

  const performance = performanceQuery.data ?? [];
  const scored = performance.filter((p) => p.overall_score !== null);
  const avgOverall = scored.length
    ? scored.reduce((sum, p) => sum + (p.overall_score ?? 0), 0) / scored.length
    : null;

  const avgByCampaign = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    scored.forEach((p) => {
      const key = p.campaign?.name || "No campaign";
      const entry = map.get(key) ?? { sum: 0, count: 0 };
      entry.sum += p.overall_score ?? 0;
      entry.count += 1;
      map.set(key, entry);
    });
    return Array.from(map.entries())
      .map(([label, { sum, count }]) => ({ label, value: Math.round((sum / count) * 10) / 10 }))
      .sort((a, b) => b.value - a.value);
  }, [scored]);

  const avgByTeam = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    scored.forEach((p) => {
      const key = p.employee?.team?.name || "Unassigned";
      const entry = map.get(key) ?? { sum: 0, count: 0 };
      entry.sum += p.overall_score ?? 0;
      entry.count += 1;
      map.set(key, entry);
    });
    return Array.from(map.entries())
      .map(([label, { sum, count }]) => ({ label, value: Math.round((sum / count) * 10) / 10 }))
      .sort((a, b) => b.value - a.value);
  }, [scored]);

  const isLoadingCore = employeesQuery.isLoading || campaignsQuery.isLoading;
  const coreError = employeesQuery.error || campaignsQuery.error;

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description="Operational and business reporting." />

      {isLoadingCore ? (
        <Card className="shadow-none">
          <LoadingRows />
        </Card>
      ) : coreError ? (
        <ErrorState
          {...(coreError instanceof Error ? { message: coreError.message } : {})}
          onRetry={() => {
            void employeesQuery.refetch();
            void campaignsQuery.refetch();
          }}
        />
      ) : (
        <>
          <ReportSection title="Employees" description="Headcount by status, department, team and type.">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Active employees" value={activeEmployees.length} />
              <StatCard label="Former employees" value={formerEmployees.length} />
              <StatCard label="Departments" value={byDepartment.length} />
              <StatCard label="Teams represented" value={byTeam.length} />
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <ReportCard title="By department">
                <BarList items={byDepartment} />
              </ReportCard>
              <ReportCard title="By team">
                <BarList items={byTeam} />
              </ReportCard>
              <ReportCard title="By employment type">
                <BarList items={byEmploymentType} />
              </ReportCard>
            </div>
          </ReportSection>

          <ReportSection title="Attendance" description="Select a date range to review attendance outcomes.">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">From</Label>
                <Input
                  type="date"
                  value={attendanceFrom}
                  onChange={(e) => setAttendanceFrom(e.target.value)}
                  className="w-40"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">To</Label>
                <Input
                  type="date"
                  value={attendanceTo}
                  onChange={(e) => setAttendanceTo(e.target.value)}
                  className="w-40"
                />
              </div>
            </div>

            {attendanceQuery.isLoading ? (
              <Card className="shadow-none">
                <LoadingRows rows={3} />
              </Card>
            ) : attendanceQuery.isError ? (
              <ErrorState
                {...(attendanceQuery.error instanceof Error ? { message: attendanceQuery.error.message } : {})}
                onRetry={() => void attendanceQuery.refetch()}
              />
            ) : attendanceTotal === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No attendance records"
                description="No attendance records exist for the selected date range."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <StatCard label="Present" value={attendanceCounts.present} />
                <StatCard label="Late" value={attendanceCounts.late} />
                <StatCard label="Absent" value={attendanceCounts.absent} />
                <StatCard label="On leave" value={attendanceCounts.on_leave} />
                <StatCard
                  label="Attendance rate"
                  value={attendanceRate !== null ? `${attendanceRate.toFixed(1)}%` : "—"}
                  hint={`${attendanceTotal} records`}
                />
              </div>
            )}
          </ReportSection>

          <ReportSection title="Recruitment" description="Applicant pipeline and interview activity.">
            {applicantsQuery.isLoading || interviewsQuery.isLoading ? (
              <Card className="shadow-none">
                <LoadingRows rows={3} />
              </Card>
            ) : applicants.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No recruitment activity"
                description="No applicants have been recorded yet."
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard label="Total applicants" value={applicants.length} />
                  <StatCard label="Interviews scheduled" value={interviewsQuery.data ?? 0} />
                  <StatCard label="Hired" value={hiredCount} />
                  <StatCard label="Rejected" value={rejectedCount} />
                </div>
                <ReportCard title="By stage">
                  <BarList items={byStage} />
                </ReportCard>
              </>
            )}
          </ReportSection>

          <ReportSection title="Campaigns" description="Staffing coverage across active campaigns.">
            {campaigns.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No campaigns"
                description="No campaigns have been created yet."
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <StatCard label="Active campaigns" value={activeCampaigns.length} />
                  <StatCard label="Total campaigns" value={campaigns.length} />
                  <StatCard
                    label="Understaffed campaigns"
                    value={
                      campaigns.filter(
                        (c) => staffingGap(employeesPerCampaign.get(c.id) ?? 0, c.required_agents).tone === "gap",
                      ).length
                    }
                  />
                </div>
                <ReportCard title="Employees vs. required agents">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Campaign</TableHead>
                        <TableHead>Assigned</TableHead>
                        <TableHead>Required</TableHead>
                        <TableHead>Coverage</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {campaigns.map((c) => {
                        const assigned = employeesPerCampaign.get(c.id) ?? 0;
                        const gap = staffingGap(assigned, c.required_agents);
                        return (
                          <TableRow key={c.id}>
                            <TableCell className="font-medium text-foreground">{c.name}</TableCell>
                            <TableCell>{assigned}</TableCell>
                            <TableCell>{c.required_agents}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{gap.label}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ReportCard>
              </>
            )}
          </ReportSection>

          <ReportSection title="Performance" description="Average scores overall, by campaign and by team.">
            {performanceQuery.isLoading ? (
              <Card className="shadow-none">
                <LoadingRows rows={3} />
              </Card>
            ) : performanceQuery.isError ? (
              <ErrorState
                {...(performanceQuery.error instanceof Error ? { message: performanceQuery.error.message } : {})}
                onRetry={() => void performanceQuery.refetch()}
              />
            ) : scored.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No performance data"
                description="No scored performance reviews exist yet."
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <StatCard label="Average score (all)" value={avgOverall !== null ? avgOverall.toFixed(1) : "—"} />
                  <StatCard label="Reviews scored" value={scored.length} />
                  <StatCard label="Campaigns covered" value={avgByCampaign.length} />
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <ReportCard title="Average score by campaign">
                    <BarList items={avgByCampaign.map((c) => ({ ...c, max: 100 }))} />
                  </ReportCard>
                  <ReportCard title="Average score by team">
                    <BarList items={avgByTeam.map((c) => ({ ...c, max: 100 }))} />
                  </ReportCard>
                </div>
              </>
            )}
          </ReportSection>
        </>
      )}
    </div>
  );
}
