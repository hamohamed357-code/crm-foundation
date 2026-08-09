import type { Database } from "@/integrations/supabase/types";

export type EmploymentStatus = Database["public"]["Enums"]["employment_status"];
export type EmploymentType = Database["public"]["Enums"]["employment_type"];
export type ClientStatus = Database["public"]["Enums"]["client_status"];
export type CampaignStatus = Database["public"]["Enums"]["campaign_status"];

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

export const EMPLOYMENT_STATUS: Record<
  EmploymentStatus,
  { label: string; variant: BadgeVariant }
> = {
  active: { label: "Active", variant: "default" },
  probation: { label: "Probation", variant: "secondary" },
  suspended: { label: "Suspended", variant: "destructive" },
  on_leave: { label: "On leave", variant: "secondary" },
  terminated: { label: "Terminated", variant: "destructive" },
  resigned: { label: "Resigned", variant: "outline" },
};

export const EMPLOYMENT_TYPE: Record<EmploymentType, { label: string }> = {
  full_time: { label: "Full time" },
  part_time: { label: "Part time" },
  contract: { label: "Contract" },
  intern: { label: "Intern" },
};

export const CLIENT_STATUS: Record<ClientStatus, { label: string; variant: BadgeVariant }> = {
  prospect: { label: "Prospect", variant: "secondary" },
  active: { label: "Active", variant: "default" },
  on_hold: { label: "On hold", variant: "outline" },
  churned: { label: "Churned", variant: "destructive" },
};

export const CAMPAIGN_STATUS: Record<CampaignStatus, { label: string; variant: BadgeVariant }> = {
  planned: { label: "Planned", variant: "secondary" },
  active: { label: "Active", variant: "default" },
  paused: { label: "Paused", variant: "outline" },
  completed: { label: "Completed", variant: "outline" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export const EMPLOYMENT_STATUS_OPTIONS = Object.entries(EMPLOYMENT_STATUS).map(([v, m]) => ({
  value: v as EmploymentStatus,
  label: m.label,
}));
export const EMPLOYMENT_TYPE_OPTIONS = Object.entries(EMPLOYMENT_TYPE).map(([v, m]) => ({
  value: v as EmploymentType,
  label: m.label,
}));
export const CLIENT_STATUS_OPTIONS = Object.entries(CLIENT_STATUS).map(([v, m]) => ({
  value: v as ClientStatus,
  label: m.label,
}));
export const CAMPAIGN_STATUS_OPTIONS = Object.entries(CAMPAIGN_STATUS).map(([v, m]) => ({
  value: v as CampaignStatus,
  label: m.label,
}));

/** Sentinel used by Select components, which cannot hold an empty string value. */
export const NONE = "__none__";

export function toNullable(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === NONE) return null;
  return trimmed;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function initialsOf(name: string | null | undefined): string {
  return (name || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function parseSkills(input: string): string[] {
  return input
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Staffing position for a campaign: negative means understaffed. */
export function staffingGap(assigned: number, required: number) {
  const delta = assigned - required;
  return {
    delta,
    short: delta < 0 ? -delta : 0,
    percent: required > 0 ? Math.min(100, Math.round((assigned / required) * 100)) : 100,
    label: delta === 0 ? "Fully staffed" : delta > 0 ? `+${delta} surplus` : `${delta} short`,
    tone: delta === 0 ? "ok" : delta > 0 ? "surplus" : "gap",
  } as const;
}
