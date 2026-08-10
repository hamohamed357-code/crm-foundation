import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Users,
  UserSearch,
  Building2,
  Megaphone,
  UsersRound,
  CalendarClock,
  ListChecks,
  Gauge,
  BarChart3,
  FolderLock,
  Settings,
  ScrollText,
} from "lucide-react";

export type AppRole =
  | "super_admin"
  | "admin"
  | "operations_manager"
  | "team_leader"
  | "hr"
  | "recruiter"
  | "sales"
  | "employee";

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin",
  admin: "Administrator",
  operations_manager: "Operations Manager",
  team_leader: "Team Leader",
  hr: "HR",
  recruiter: "Recruiter",
  sales: "Sales",
  employee: "Employee",
};

export const LEADERSHIP: AppRole[] = ["super_admin", "admin", "operations_manager"];

export type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  roles: AppRole[];
  group: "Overview" | "People" | "Business" | "Operations" | "Insights" | "System";
};

const ALL: AppRole[] = [
  "super_admin",
  "admin",
  "operations_manager",
  "team_leader",
  "hr",
  "recruiter",
  "sales",
  "employee",
];

export const NAV_ITEMS: NavItem[] = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, roles: ALL, group: "Overview" },
  {
    title: "Employees",
    url: "/employees",
    icon: Users,
    roles: [...LEADERSHIP, "hr", "team_leader"],
    group: "People",
  },
  {
    title: "Recruitment",
    url: "/recruitment",
    icon: UserSearch,
    roles: [...LEADERSHIP, "hr", "recruiter"],
    group: "People",
  },
  {
    title: "Teams",
    url: "/teams",
    icon: UsersRound,
    roles: [...LEADERSHIP, "hr", "team_leader"],
    group: "People",
  },
  {
    title: "Clients",
    url: "/clients",
    icon: Building2,
    roles: [...LEADERSHIP, "sales", "team_leader"],
    group: "Business",
  },
  {
    title: "Campaigns",
    url: "/campaigns",
    icon: Megaphone,
    roles: [...LEADERSHIP, "sales", "team_leader", "employee", "hr"],
    group: "Business",
  },
  { title: "Attendance", url: "/attendance", icon: CalendarClock, roles: ALL, group: "Operations" },
  { title: "Tasks", url: "/tasks", icon: ListChecks, roles: ALL, group: "Operations" },
  {
    title: "Performance",
    url: "/performance",
    icon: Gauge,
    roles: [...LEADERSHIP, "hr", "team_leader", "employee"],
    group: "Operations",
  },
  {
    title: "Reports",
    url: "/reports",
    icon: BarChart3,
    roles: [...LEADERSHIP, "hr", "team_leader"],
    group: "Insights",
  },
  {
    title: "Documents",
    url: "/documents",
    icon: FolderLock,
    roles: [...LEADERSHIP, "hr", "recruiter", "employee"],
    group: "Insights",
  },
  {
    title: "Audit log",
    url: "/audit-log",
    icon: ScrollText,
    roles: [...LEADERSHIP, "hr"],
    group: "System",
  },
  { title: "Settings", url: "/settings", icon: Settings, roles: ALL, group: "System" },
];

export const NAV_GROUP_ORDER: NavItem["group"][] = [
  "Overview",
  "People",
  "Business",
  "Operations",
  "Insights",
  "System",
];

export function visibleNav(roles: AppRole[]): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.some((r) => roles.includes(r)));
}

export function canAccess(path: string, roles: AppRole[]): boolean {
  const item = NAV_ITEMS.find((i) => i.url === path);
  if (!item) return true;
  return item.roles.some((r) => roles.includes(r));
}

export function primaryRole(roles: AppRole[]): AppRole {
  const order: AppRole[] = [
    "super_admin",
    "admin",
    "operations_manager",
    "hr",
    "recruiter",
    "sales",
    "team_leader",
    "employee",
  ];
  return order.find((r) => roles.includes(r)) ?? "employee";
}

/*
 * Module capability helpers.
 *
 * These mirror the RLS policies already enforced in the database so the UI
 * hides actions the database would reject. They are a convenience layer only —
 * the database remains the source of truth.
 */
const HR_SET: AppRole[] = [...LEADERSHIP, "hr"];
const SALES_SET: AppRole[] = [...LEADERSHIP, "sales"];

function any(roles: AppRole[], allowed: AppRole[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

/** employees "write" policy: super_admin, admin, operations_manager, hr */
export const canManageEmployees = (roles: AppRole[]) => any(roles, HR_SET);
/** teams "write" policy: super_admin, admin, operations_manager, hr */
export const canManageTeams = (roles: AppRole[]) => any(roles, HR_SET);
/** clients "write" policy: super_admin, admin, operations_manager, sales */
export const canManageClients = (roles: AppRole[]) => any(roles, SALES_SET);
/** campaigns "write" policy: super_admin, admin, operations_manager */
export const canManageCampaigns = (roles: AppRole[]) => any(roles, LEADERSHIP);
/** clients "read" policy also includes sales and team_leader */
export const canReadClients = (roles: AppRole[]) =>
  any(roles, [...LEADERSHIP, "sales", "team_leader"]);
/** Only admins may permanently delete records. */
export const canDeleteRecords = (roles: AppRole[]) => any(roles, ["super_admin", "admin"]);
