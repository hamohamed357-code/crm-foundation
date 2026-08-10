import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Administrative account lifecycle operations.
 *
 * Everything here runs server-side: the caller is authenticated by the
 * middleware, their role is re-checked against the database (never trusted
 * from the client) and only then is the privileged client loaded.
 */

const APP_ROLES = [
  "super_admin",
  "admin",
  "operations_manager",
  "team_leader",
  "hr",
  "recruiter",
  "sales",
  "employee",
] as const;

type Ctx = { supabase: any; userId: string };

const BAN_FOREVER = "876000h";

async function assertRoles(context: Ctx, allowed: readonly string[]) {
  const { data, error } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.some((r: string) => allowed.includes(r))) {
    throw new Error("You do not have permission to perform this action.");
  }
  return roles;
}

async function actorName(context: Ctx) {
  const { data } = await context.supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", context.userId)
    .maybeSingle();
  return (data?.full_name as string) || (data?.email as string) || "Unknown";
}

async function loadEmployee(admin: any, employeeId: string) {
  const { data, error } = await admin
    .from("employees")
    .select("id, employee_number, full_name, email, status, user_id, account_disabled")
    .eq("id", employeeId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Employee record not found.");
  return data;
}

async function writeAudit(
  admin: any,
  context: Ctx,
  entry: {
    action: string;
    employee: { id: string; employee_number: string | null; full_name: string; user_id: string | null };
    previous_value?: string | null;
    new_value?: string | null;
    details?: Record<string, unknown>;
  },
) {
  await admin.from("audit_logs").insert({
    action: entry.action,
    employee_id: entry.employee.id,
    employee_number: entry.employee.employee_number,
    employee_name: entry.employee.full_name,
    target_user_id: entry.employee.user_id,
    actor_user_id: context.userId,
    actor_name: await actorName(context),
    previous_value: entry.previous_value ?? null,
    new_value: entry.new_value ?? null,
    details: entry.details ?? {},
  });
}

/** Account status for the Account Management panel. */
export const getAccountStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { employeeId: string }) =>
    z.object({ employeeId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(context as Ctx, ["super_admin", "admin", "operations_manager", "hr"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const employee = await loadEmployee(supabaseAdmin, data.employeeId);

    let email: string | null = employee.email;
    let banned = false;
    let lastSignInAt: string | null = null;

    if (employee.user_id) {
      const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(employee.user_id);
      const user = userRes?.user as { email?: string; banned_until?: string; last_sign_in_at?: string } | undefined;
      if (user) {
        email = user.email ?? email;
        lastSignInAt = user.last_sign_in_at ?? null;
        banned = Boolean(user.banned_until && new Date(user.banned_until) > new Date());
      }
    }

    const { data: roleRows } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", employee.user_id ?? "00000000-0000-0000-0000-000000000000");

    return {
      hasAccount: Boolean(employee.user_id),
      userId: employee.user_id as string | null,
      email,
      disabled: banned || employee.account_disabled,
      lastSignInAt,
      roles: (roleRows ?? []).map((r: { role: string }) => r.role as string),
      status: employee.status as string,
    };
  });

/** Promote / change an employee's role. Admins only; never your own account. */
export const changeEmployeeRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { employeeId: string; role: string }) =>
    z.object({ employeeId: z.string().uuid(), role: z.enum(APP_ROLES) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(context as Ctx, ["super_admin", "admin"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const employee = await loadEmployee(supabaseAdmin, data.employeeId);
    if (!employee.user_id) throw new Error("This employee has no login account yet.");
    if (employee.user_id === (context as Ctx).userId) {
      throw new Error("You cannot change your own role.");
    }

    const { data: existing } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", employee.user_id);
    const previous = (existing ?? []).map((r: { role: string }) => r.role).join(", ") || "none";

    await supabaseAdmin.from("user_roles").delete().eq("user_id", employee.user_id);
    const { error } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: employee.user_id, role: data.role });
    if (error) throw new Error(error.message);

    await writeAudit(supabaseAdmin, context as Ctx, {
      action: "role_changed",
      employee,
      previous_value: previous,
      new_value: data.role,
    });
    return { ok: true };
  });

/** Disable / re-enable sign-in without touching any history. */
export const setAccountDisabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { employeeId: string; disabled: boolean }) =>
    z.object({ employeeId: z.string().uuid(), disabled: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(context as Ctx, ["super_admin", "admin"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const employee = await loadEmployee(supabaseAdmin, data.employeeId);
    if (!employee.user_id) throw new Error("This employee has no login account.");
    if (employee.user_id === (context as Ctx).userId) {
      throw new Error("You cannot disable your own account.");
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(employee.user_id, {
      ban_duration: data.disabled ? BAN_FOREVER : "none",
    });
    if (error) throw new Error(error.message);

    await supabaseAdmin
      .from("employees")
      .update({
        account_disabled: data.disabled,
        account_disabled_at: data.disabled ? new Date().toISOString() : null,
        ...(data.disabled && employee.status === "active" ? { status: "suspended" } : {}),
        ...(!data.disabled && employee.status === "suspended" ? { status: "active" } : {}),
      })
      .eq("id", employee.id);

    await writeAudit(supabaseAdmin, context as Ctx, {
      action: data.disabled ? "account_disabled" : "account_enabled",
      employee,
      previous_value: employee.account_disabled ? "disabled" : "enabled",
      new_value: data.disabled ? "disabled" : "enabled",
    });
    return { ok: true };
  });

/** Offboarding: employee becomes a former employee, auth account is removed. */
export const terminateEmployee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { employeeId: string; reason?: string; terminationDate?: string; resigned?: boolean }) =>
    z
      .object({
        employeeId: z.string().uuid(),
        reason: z.string().trim().max(500).optional(),
        terminationDate: z.string().optional(),
        resigned: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(context as Ctx, ["super_admin", "admin"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const employee = await loadEmployee(supabaseAdmin, data.employeeId);
    if (employee.user_id === (context as Ctx).userId) {
      throw new Error("You cannot terminate your own account.");
    }

    if (employee.user_id) {
      // Ban first so the session dies even if deletion is rejected.
      await supabaseAdmin.auth.admin.updateUserById(employee.user_id, { ban_duration: BAN_FOREVER });
      const { error } = await supabaseAdmin.auth.admin.deleteUser(employee.user_id);
      if (error) throw new Error(error.message);
    }

    const { error: updateError } = await supabaseAdmin
      .from("employees")
      .update({
        status: data.resigned ? "resigned" : "terminated",
        terminated_at: data.terminationDate || new Date().toISOString().slice(0, 10),
        termination_reason: data.reason ?? null,
        account_disabled: true,
        account_disabled_at: new Date().toISOString(),
        user_id: null,
      })
      .eq("id", employee.id);
    if (updateError) throw new Error(updateError.message);

    await writeAudit(supabaseAdmin, context as Ctx, {
      action: "account_terminated",
      employee,
      previous_value: employee.status,
      new_value: data.resigned ? "resigned" : "terminated",
      details: { reason: data.reason ?? null, terminated_at: data.terminationDate ?? null },
    });
    return { ok: true };
  });

/** Create a login account for an existing employee record. */
export const createEmployeeAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { employeeId: string; email: string }) =>
    z.object({ employeeId: z.string().uuid(), email: z.string().trim().email() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(context as Ctx, ["super_admin", "admin", "hr"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const employee = await loadEmployee(supabaseAdmin, data.employeeId);
    if (employee.user_id) throw new Error("This employee already has a login account.");

    const tempPassword = `Pp-${crypto.randomUUID().slice(0, 12)}!`;
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: employee.full_name },
    });
    if (error || !created?.user) throw new Error(error?.message ?? "Could not create the account.");

    // The signup trigger may have created a stray employee row for this user.
    await supabaseAdmin
      .from("employees")
      .delete()
      .eq("user_id", created.user.id)
      .neq("id", employee.id);

    await supabaseAdmin
      .from("employees")
      .update({ user_id: created.user.id, email: data.email, account_disabled: false })
      .eq("id", employee.id);

    await writeAudit(supabaseAdmin, context as Ctx, {
      action: "account_created",
      employee: { ...employee, user_id: created.user.id },
      new_value: data.email,
    });

    return { email: data.email, tempPassword };
  });

/** Recruitment: convert a hired applicant into a permanent employee record. */
export const hireApplicant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      applicantId: string;
      jobTitle?: string;
      department?: string;
      employmentType?: string;
      dateJoined?: string;
      teamId?: string | null;
      campaignId?: string | null;
      createAccount?: boolean;
    }) =>
      z
        .object({
          applicantId: z.string().uuid(),
          jobTitle: z.string().trim().max(120).optional(),
          department: z.string().trim().max(120).optional(),
          employmentType: z
            .enum(["full_time", "part_time", "contract", "intern"])
            .optional(),
          dateJoined: z.string().optional(),
          teamId: z.string().uuid().nullable().optional(),
          campaignId: z.string().uuid().nullable().optional(),
          createAccount: z.boolean().optional(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertRoles(context as Ctx, ["super_admin", "admin", "operations_manager", "hr", "recruiter"]);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: applicant, error: applicantError } = await supabaseAdmin
      .from("applicants")
      .select("id, full_name, email, phone, position_applied, campaign_id, hired_employee_id")
      .eq("id", data.applicantId)
      .maybeSingle();
    if (applicantError) throw new Error(applicantError.message);
    if (!applicant) throw new Error("Applicant not found.");

    // Never create a second employee record for the same person.
    let employeeId = applicant.hired_employee_id as string | null;
    if (!employeeId && applicant.email) {
      const { data: existing } = await supabaseAdmin
        .from("employees")
        .select("id")
        .ilike("email", applicant.email)
        .maybeSingle();
      employeeId = existing?.id ?? null;
    }

    if (!employeeId) {
      const { data: inserted, error: insertError } = await supabaseAdmin
        .from("employees")
        .insert({
          full_name: applicant.full_name,
          email: applicant.email,
          phone: applicant.phone,
          job_title: data.jobTitle || applicant.position_applied || null,
          department: data.department || null,
          status: "active",
          employment_type: data.employmentType ?? "full_time",
          date_joined: data.dateJoined || new Date().toISOString().slice(0, 10),
          team_id: data.teamId ?? null,
          campaign_id: data.campaignId ?? applicant.campaign_id ?? null,
        })
        .select("id, employee_number, full_name, user_id")
        .single();
      if (insertError) throw new Error(insertError.message);
      employeeId = inserted.id;
    }

    await supabaseAdmin
      .from("applicants")
      .update({ stage: "hired", hired_employee_id: employeeId })
      .eq("id", applicant.id);

    const employee = await loadEmployee(supabaseAdmin, employeeId!);

    let credentials: { email: string; tempPassword: string } | null = null;
    if (data.createAccount && !employee.user_id && applicant.email) {
      const tempPassword = `Pp-${crypto.randomUUID().slice(0, 12)}!`;
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
        email: applicant.email,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { full_name: applicant.full_name },
      });
      if (error) throw new Error(error.message);
      if (created?.user) {
        await supabaseAdmin
          .from("employees")
          .delete()
          .eq("user_id", created.user.id)
          .neq("id", employee.id);
        await supabaseAdmin
          .from("employees")
          .update({ user_id: created.user.id })
          .eq("id", employee.id);
        credentials = { email: applicant.email, tempPassword };
      }
    }

    await writeAudit(supabaseAdmin, context as Ctx, {
      action: "applicant_hired",
      employee,
      new_value: employee.employee_number,
      details: { applicant_id: applicant.id },
    });

    return { employeeId: employee.id, employeeNumber: employee.employee_number, credentials };
  });
