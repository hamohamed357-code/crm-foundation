-- 1. Move role-check helpers out of the API-exposed schema
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION private.has_any_role(_user_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = ANY(_roles));
$$;

CREATE OR REPLACE FUNCTION private.is_leadership(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT private.has_any_role(_user_id, ARRAY['super_admin','admin','operations_manager']::public.app_role[]);
$$;

CREATE OR REPLACE FUNCTION private.current_employee_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.employees WHERE user_id = auth.uid() LIMIT 1;
$$;

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_any_role(uuid, public.app_role[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_leadership(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.current_employee_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_any_role(uuid, public.app_role[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_leadership(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.current_employee_id() TO authenticated, service_role;

-- Public wrappers become SECURITY INVOKER so no SECURITY DEFINER function is callable via the API schema
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT private.has_role(_user_id, _role);
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT private.has_any_role(_user_id, _roles);
$$;

CREATE OR REPLACE FUNCTION public.is_leadership(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT private.is_leadership(_user_id);
$$;

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT private.current_employee_id();
$$;

-- 2. Campaigns: restrict reads
DROP POLICY IF EXISTS "campaigns read" ON public.campaigns;
CREATE POLICY "campaigns read" ON public.campaigns
FOR SELECT TO authenticated
USING (
  private.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','sales','team_leader']::public.app_role[])
  OR team_leader_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.employees e
    WHERE e.user_id = auth.uid() AND e.campaign_id = campaigns.id
  )
);

-- 3. Teams: restrict reads
DROP POLICY IF EXISTS "teams read" ON public.teams;
CREATE POLICY "teams read" ON public.teams
FOR SELECT TO authenticated
USING (
  private.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[])
  OR team_leader_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.employees e
    WHERE e.user_id = auth.uid() AND e.team_id = teams.id
  )
);

-- 4. Attendance update: re-validate ownership on the new row
DROP POLICY IF EXISTS "attendance update" ON public.attendance;
CREATE POLICY "attendance update" ON public.attendance
FOR UPDATE TO authenticated
USING (
  employee_id = private.current_employee_id()
  OR private.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[])
)
WITH CHECK (
  employee_id = private.current_employee_id()
  OR private.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[])
);

-- 5. Tasks update: prevent reassignment/ownership tampering
DROP POLICY IF EXISTS "tasks update" ON public.tasks;
CREATE POLICY "tasks update" ON public.tasks
FOR UPDATE TO authenticated
USING (
  assignee_id = auth.uid()
  OR created_by = auth.uid()
  OR private.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','team_leader']::public.app_role[])
)
WITH CHECK (
  created_by = auth.uid()
  OR private.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','team_leader']::public.app_role[])
  OR assignee_id = auth.uid()
);
