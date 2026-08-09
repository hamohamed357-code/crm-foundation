-- 1. Automatic, permanent employee numbers -------------------------------
CREATE SEQUENCE IF NOT EXISTS public.employee_number_seq START 1;

CREATE OR REPLACE FUNCTION public.assign_employee_number()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.employee_number := 'EMP-' || lpad(nextval('public.employee_number_seq')::text, 6, '0');
  ELSE
    NEW.employee_number := OLD.employee_number;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_number ON public.employees;
CREATE TRIGGER trg_employees_number
BEFORE INSERT OR UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.assign_employee_number();

-- backfill any existing rows without a number
UPDATE public.employees SET full_name = full_name WHERE employee_number IS NULL;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS terminated_at date,
  ADD COLUMN IF NOT EXISTS termination_reason text,
  ADD COLUMN IF NOT EXISTS account_disabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS account_disabled_at timestamptz;

-- 2. Audit log ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  employee_number text,
  employee_name text,
  target_user_id uuid,
  actor_user_id uuid,
  actor_name text,
  previous_value text,
  new_value text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit read" ON public.audit_logs;
CREATE POLICY "audit read" ON public.audit_logs
FOR SELECT TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::app_role[]));

DROP POLICY IF EXISTS "audit insert" ON public.audit_logs;
CREATE POLICY "audit insert" ON public.audit_logs
FOR INSERT TO authenticated
WITH CHECK (actor_user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_employee ON public.audit_logs (employee_id);

-- 3. Role changes restricted to administrators ----------------------------
DROP POLICY IF EXISTS "roles manage" ON public.user_roles;
CREATE POLICY "roles manage" ON public.user_roles
FOR ALL TO authenticated
USING (
  public.has_any_role(auth.uid(), ARRAY['super_admin','admin']::app_role[])
  AND user_id <> auth.uid()
)
WITH CHECK (
  public.has_any_role(auth.uid(), ARRAY['super_admin','admin']::app_role[])
  AND user_id <> auth.uid()
);

-- 4. New auth accounts get a linked employee record automatically ---------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(COALESCE(NEW.email,''), '@', 1));
  v_employee_id uuid;
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, v_name, COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'employee') ON CONFLICT DO NOTHING;

  -- Link to an existing employee record with the same email, otherwise create one.
  SELECT id INTO v_employee_id
  FROM public.employees
  WHERE user_id IS NULL AND email IS NOT NULL AND lower(email) = lower(COALESCE(NEW.email,''))
  ORDER BY created_at
  LIMIT 1;

  IF v_employee_id IS NOT NULL THEN
    UPDATE public.employees SET user_id = NEW.id WHERE id = v_employee_id;
  ELSIF NOT EXISTS (SELECT 1 FROM public.employees WHERE user_id = NEW.id) THEN
    INSERT INTO public.employees (user_id, full_name, email, status, employment_type, date_joined)
    VALUES (NEW.id, v_name, COALESCE(NEW.email,''), 'probation', 'full_time', current_date);
  END IF;

  RETURN NEW;
END;
$$;