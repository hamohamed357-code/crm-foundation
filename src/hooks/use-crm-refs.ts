import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Lightweight reference lists used to populate assignment selects across the
 * People & Business modules. Each list is filtered by RLS, so a role that
 * cannot read a table simply receives an empty list.
 */

export type Ref = { id: string; label: string };

export function useTeamOptions() {
  return useQuery<Ref[]>({
    queryKey: ["ref", "teams"],
    queryFn: async () => {
      const { data, error } = await supabase.from("teams").select("id, name").order("name");
      if (error) throw error;
      return (data ?? []).map((t) => ({ id: t.id, label: t.name }));
    },
  });
}

export function useCampaignOptions() {
  return useQuery<Ref[]>({
    queryKey: ["ref", "campaigns"],
    queryFn: async () => {
      const { data, error } = await supabase.from("campaigns").select("id, name").order("name");
      if (error) throw error;
      return (data ?? []).map((c) => ({ id: c.id, label: c.name }));
    },
  });
}

export function useClientOptions() {
  return useQuery<Ref[]>({
    queryKey: ["ref", "clients"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, company_name")
        .order("company_name");
      if (error) throw error;
      return (data ?? []).map((c) => ({ id: c.id, label: c.company_name }));
    },
  });
}

export function useEmployeeOptions() {
  return useQuery<Ref[]>({
    queryKey: ["ref", "employees"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("id, full_name, job_title")
        .order("full_name");
      if (error) throw error;
      return (data ?? []).map((e) => ({
        id: e.id,
        label: e.job_title ? `${e.full_name} — ${e.job_title}` : e.full_name,
      }));
    },
  });
}

/** Staff accounts (profiles) — used for team leaders and account managers. */
export function useProfileOptions() {
  return useQuery<Ref[]>({
    queryKey: ["ref", "profiles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, is_active")
        .eq("is_active", true)
        .order("full_name");
      if (error) throw error;
      return (data ?? []).map((p) => ({ id: p.id, label: p.full_name || p.email }));
    },
  });
}

/** Distinct departments already in use, for the directory filter. */
export function useDepartmentOptions() {
  return useQuery<string[]>({
    queryKey: ["ref", "departments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employees")
        .select("department")
        .not("department", "is", null);
      if (error) throw error;
      const set = new Set(
        (data ?? []).map((r) => (r.department ?? "").trim()).filter((d) => d.length > 0),
      );
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    },
  });
}
