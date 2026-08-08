-- ENUMS
CREATE TYPE public.app_role AS ENUM ('super_admin','admin','operations_manager','team_leader','hr','recruiter','sales','employee');
CREATE TYPE public.employment_status AS ENUM ('active','probation','suspended','on_leave','terminated','resigned');
CREATE TYPE public.employment_type AS ENUM ('full_time','part_time','contract','intern');
CREATE TYPE public.client_status AS ENUM ('prospect','active','on_hold','churned');
CREATE TYPE public.campaign_status AS ENUM ('planned','active','paused','completed','cancelled');
CREATE TYPE public.applicant_stage AS ENUM ('applied','screening','interview','assessment','offer','hired','rejected');
CREATE TYPE public.task_status AS ENUM ('todo','in_progress','blocked','done','cancelled');
CREATE TYPE public.task_priority AS ENUM ('low','medium','high','urgent');
CREATE TYPE public.attendance_status AS ENUM ('present','late','absent','on_leave','holiday','rest_day');
CREATE TYPE public.document_category AS ENUM ('cv','identification','contract','certificate','policy','other');

-- UTILITY
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT,
  avatar_url TEXT,
  job_title TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ROLES
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id UUID, _roles public.app_role[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = ANY(_roles));
$$;

CREATE OR REPLACE FUNCTION public.is_leadership(_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_any_role(_user_id, ARRAY['super_admin','admin','operations_manager']::public.app_role[]);
$$;

CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','team_leader']::public.app_role[]));
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin']::public.app_role[])) WITH CHECK (id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin']::public.app_role[]));
CREATE POLICY "profile insert self" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

CREATE POLICY "roles read" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[]));
CREATE POLICY "roles manage" ON public.user_roles FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin']::public.app_role[]));

-- SIGNUP TRIGGER
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', ''), COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'employee') ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- FIRST SUPER ADMIN (verified email only)
CREATE OR REPLACE FUNCTION public.grant_founder_role()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND lower(NEW.email) = 'peakpointoutsourcing@outlook.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'super_admin') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created_founder AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.grant_founder_role();
CREATE TRIGGER on_auth_user_confirmed_founder AFTER UPDATE OF email_confirmed_at ON auth.users FOR EACH ROW WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL) EXECUTE FUNCTION public.grant_founder_role();

-- CLIENTS
CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  industry TEXT,
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  location TEXT,
  website TEXT,
  status public.client_status NOT NULL DEFAULT 'prospect',
  contract_start DATE,
  contract_end DATE,
  account_manager_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_clients_updated BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "clients read" ON public.clients FOR SELECT TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','sales','team_leader']::public.app_role[]));
CREATE POLICY "clients write" ON public.clients FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','sales']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','sales']::public.app_role[]));

-- CAMPAIGNS
CREATE TABLE public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  status public.campaign_status NOT NULL DEFAULT 'planned',
  start_date DATE,
  end_date DATE,
  required_agents INTEGER NOT NULL DEFAULT 0,
  team_leader_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  shift TEXT,
  description TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaigns TO authenticated;
GRANT ALL ON public.campaigns TO service_role;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_campaigns_updated BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "campaigns read" ON public.campaigns FOR SELECT TO authenticated USING (true);
CREATE POLICY "campaigns write" ON public.campaigns FOR ALL TO authenticated USING (public.is_leadership(auth.uid())) WITH CHECK (public.is_leadership(auth.uid()));

-- TEAMS
CREATE TABLE public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  team_leader_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teams TO authenticated;
GRANT ALL ON public.teams TO service_role;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_teams_updated BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "teams read" ON public.teams FOR SELECT TO authenticated USING (true);
CREATE POLICY "teams write" ON public.teams FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[]));

-- EMPLOYEES
CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  avatar_url TEXT,
  date_of_birth DATE,
  address TEXT,
  job_title TEXT,
  department TEXT,
  status public.employment_status NOT NULL DEFAULT 'probation',
  employment_type public.employment_type NOT NULL DEFAULT 'full_time',
  date_joined DATE,
  manager_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  skills TEXT[] NOT NULL DEFAULT '{}',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employees TO authenticated;
GRANT ALL ON public.employees TO service_role;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_employees_updated BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "employees read" ON public.employees FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter','team_leader']::public.app_role[]));
CREATE POLICY "employees write" ON public.employees FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[]));

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.employees WHERE user_id = auth.uid() LIMIT 1;
$$;

-- APPLICANTS
CREATE TABLE public.applicants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  position_applied TEXT,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  stage public.applicant_stage NOT NULL DEFAULT 'applied',
  source TEXT,
  resume_path TEXT,
  notes TEXT,
  rejected_reason TEXT,
  hired_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.applicants TO authenticated;
GRANT ALL ON public.applicants TO service_role;
ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_applicants_updated BEFORE UPDATE ON public.applicants FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "applicants read" ON public.applicants FOR SELECT TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter']::public.app_role[]));
CREATE POLICY "applicants write" ON public.applicants FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','hr','recruiter']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','hr','recruiter']::public.app_role[]));

-- INTERVIEWS
CREATE TABLE public.interviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id UUID NOT NULL REFERENCES public.applicants(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  interviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  mode TEXT,
  result TEXT,
  feedback TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interviews TO authenticated;
GRANT ALL ON public.interviews TO service_role;
ALTER TABLE public.interviews ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_interviews_updated BEFORE UPDATE ON public.interviews FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "interviews read" ON public.interviews FOR SELECT TO authenticated USING (interviewer_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter']::public.app_role[]));
CREATE POLICY "interviews write" ON public.interviews FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','hr','recruiter']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','hr','recruiter']::public.app_role[]));

-- TASKS
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  status public.task_status NOT NULL DEFAULT 'todo',
  priority public.task_priority NOT NULL DEFAULT 'medium',
  due_date DATE,
  assignee_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_tasks_updated BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "tasks read" ON public.tasks FOR SELECT TO authenticated USING (assignee_id = auth.uid() OR created_by = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','team_leader']::public.app_role[]));
CREATE POLICY "tasks insert" ON public.tasks FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "tasks update" ON public.tasks FOR UPDATE TO authenticated USING (assignee_id = auth.uid() OR created_by = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','team_leader']::public.app_role[])) WITH CHECK (true);
CREATE POLICY "tasks delete" ON public.tasks FOR DELETE TO authenticated USING (created_by = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager']::public.app_role[]));

-- ATTENDANCE
CREATE TABLE public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date DATE NOT NULL DEFAULT CURRENT_DATE,
  clock_in TIMESTAMPTZ,
  clock_out TIMESTAMPTZ,
  status public.attendance_status NOT NULL DEFAULT 'present',
  worked_minutes INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance TO authenticated;
GRANT ALL ON public.attendance TO service_role;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_attendance_updated BEFORE UPDATE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "attendance read" ON public.attendance FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','team_leader']::public.app_role[]));
CREATE POLICY "attendance self insert" ON public.attendance FOR INSERT TO authenticated WITH CHECK (employee_id = public.current_employee_id() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[]));
CREATE POLICY "attendance update" ON public.attendance FOR UPDATE TO authenticated USING (employee_id = public.current_employee_id() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr']::public.app_role[])) WITH CHECK (true);
CREATE POLICY "attendance delete" ON public.attendance FOR DELETE TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','hr']::public.app_role[]));

-- PERFORMANCE
CREATE TABLE public.performance_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  overall_score NUMERIC(5,2),
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  feedback TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.performance_reviews TO authenticated;
GRANT ALL ON public.performance_reviews TO service_role;
ALTER TABLE public.performance_reviews ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_perf_updated BEFORE UPDATE ON public.performance_reviews FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "performance read" ON public.performance_reviews FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','team_leader']::public.app_role[]));
CREATE POLICY "performance write" ON public.performance_reviews FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','team_leader']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','team_leader']::public.app_role[]));

-- DOCUMENTS
CREATE TABLE public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category public.document_category NOT NULL DEFAULT 'other',
  storage_path TEXT,
  employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE CASCADE,
  applicant_id UUID REFERENCES public.applicants(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;
GRANT ALL ON public.documents TO service_role;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_documents_updated BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY "documents read" ON public.documents FOR SELECT TO authenticated USING (employee_id = public.current_employee_id() OR uploaded_by = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter']::public.app_role[]));
CREATE POLICY "documents write" ON public.documents FOR ALL TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter']::public.app_role[])) WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter']::public.app_role[]));

-- NOTIFICATIONS
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT,
  type TEXT NOT NULL DEFAULT 'general',
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notifications read own" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "notifications update own" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "notifications insert" ON public.notifications FOR INSERT TO authenticated WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','team_leader']::public.app_role[]));

CREATE INDEX idx_employees_team ON public.employees(team_id);
CREATE INDEX idx_employees_campaign ON public.employees(campaign_id);
CREATE INDEX idx_campaigns_client ON public.campaigns(client_id);
CREATE INDEX idx_tasks_assignee ON public.tasks(assignee_id);
CREATE INDEX idx_attendance_emp_date ON public.attendance(employee_id, work_date DESC);
CREATE INDEX idx_notifications_user ON public.notifications(user_id, is_read);