import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import {
  CAMPAIGN_STATUS,
  CLIENT_STATUS,
  EMPLOYMENT_STATUS,
  type CampaignStatus,
  type ClientStatus,
  type EmploymentStatus,
} from "@/lib/crm";

export function EmploymentStatusBadge({ status }: { status: EmploymentStatus }) {
  const meta = EMPLOYMENT_STATUS[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  const meta = CLIENT_STATUS[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const meta = CAMPAIGN_STATUS[status];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function Field({
  label,
  value,
  children,
}: {
  label: string;
  value?: ReactNode;
  children?: ReactNode;
}) {
  const content = children ?? value;
  const isEmpty = content === null || content === undefined || content === "";
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="text-sm text-foreground">
        {isEmpty ? <span className="text-muted-foreground">—</span> : content}
      </div>
    </div>
  );
}

export function TextValue({ value }: { value: string | number | null | undefined }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">—</span>;
  }
  return <span>{value}</span>;
}
