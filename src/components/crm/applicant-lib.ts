import type { Database } from "@/integrations/supabase/types";
import type { BadgeVariant } from "@/lib/crm";

export type ApplicantStage = Database["public"]["Enums"]["applicant_stage"];

export const APPLICANT_STAGE: Record<ApplicantStage, { label: string; variant: BadgeVariant }> = {
  applied: { label: "Applied", variant: "secondary" },
  screening: { label: "Screening", variant: "secondary" },
  interview: { label: "Interview", variant: "outline" },
  assessment: { label: "Assessment", variant: "outline" },
  offer: { label: "Offer", variant: "default" },
  hired: { label: "Hired", variant: "default" },
  rejected: { label: "Rejected", variant: "destructive" },
};

export const APPLICANT_STAGE_ORDER: ApplicantStage[] = [
  "applied",
  "screening",
  "interview",
  "assessment",
  "offer",
  "hired",
  "rejected",
];

export const APPLICANT_STAGE_OPTIONS = APPLICANT_STAGE_ORDER.map((v) => ({
  value: v,
  label: APPLICANT_STAGE[v].label,
}));

/** The next logical stage in the pipeline, if any (excludes rejected which is a side branch). */
export function nextStage(stage: ApplicantStage): ApplicantStage | null {
  const forward: ApplicantStage[] = ["applied", "screening", "interview", "assessment", "offer", "hired"];
  const idx = forward.indexOf(stage);
  if (idx === -1 || idx === forward.length - 1) return null;
  return forward[idx + 1] ?? null;
}

export const SOURCE_OPTIONS = [
  "Careers site",
  "Referral",
  "LinkedIn",
  "Job board",
  "Walk-in",
  "Agency",
  "Other",
];
