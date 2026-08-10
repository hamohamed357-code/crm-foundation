import type { Database } from "@/integrations/supabase/types";
import type { BadgeVariant } from "@/lib/crm";

export type DocumentCategory = Database["public"]["Enums"]["document_category"];

export const DOCUMENT_CATEGORY: Record<DocumentCategory, { label: string; variant: BadgeVariant }> = {
  cv: { label: "CV", variant: "secondary" },
  identification: { label: "Identification", variant: "outline" },
  contract: { label: "Contract", variant: "default" },
  certificate: { label: "Certificate", variant: "secondary" },
  policy: { label: "Policy", variant: "outline" },
  other: { label: "Other", variant: "outline" },
};

export const DOCUMENT_CATEGORY_OPTIONS = Object.entries(DOCUMENT_CATEGORY).map(([v, m]) => ({
  value: v as DocumentCategory,
  label: m.label,
}));

export type LinkType = "employee" | "client" | "campaign" | "applicant";

export const LINK_TYPE_OPTIONS: { value: LinkType; label: string }[] = [
  { value: "employee", label: "Employee" },
  { value: "client", label: "Client" },
  { value: "campaign", label: "Campaign" },
  { value: "applicant", label: "Applicant" },
];
