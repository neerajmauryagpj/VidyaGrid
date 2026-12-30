-- =============================================================================
-- VidyaGrid School ERP — Migration 0001: Foundation, Enums & School Admin
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- -----------------------------------------------------------------------------
-- Controlled ENUM types
-- -----------------------------------------------------------------------------
CREATE TYPE public.permission_effect AS ENUM ('allow', 'deny');
CREATE TYPE public.gender_type AS ENUM ('male', 'female', 'other', 'prefer_not_to_say');
CREATE TYPE public.holiday_type AS ENUM ('national', 'festival', 'school', 'exam', 'vacation');
CREATE TYPE public.enquiry_status AS ENUM ('new', 'contacted', 'visited', 'converted', 'closed');
CREATE TYPE public.application_status AS ENUM ('new', 'under_review', 'approved', 'rejected', 'enrolled');
CREATE TYPE public.enrollment_status AS ENUM ('active', 'promoted', 'transferred', 'withdrawn', 'alumni');
CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'late', 'half_day', 'leave');
CREATE TYPE public.attendance_session_status AS ENUM ('draft', 'submitted', 'locked');
CREATE TYPE public.correction_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE public.leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
CREATE TYPE public.payroll_status AS ENUM ('draft', 'processed', 'paid');
CREATE TYPE public.invoice_status AS ENUM ('draft', 'unpaid', 'partially_paid', 'paid', 'overdue', 'cancelled');
CREATE TYPE public.payment_method_type AS ENUM ('cash', 'bank_transfer', 'cheque', 'upi', 'online_gateway');
CREATE TYPE public.payment_status AS ENUM ('pending', 'completed', 'failed', 'reversed', 'partially_refunded', 'refunded');
CREATE TYPE public.refund_status AS ENUM ('pending', 'approved', 'processed', 'rejected');
CREATE TYPE public.discount_type AS ENUM ('percentage', 'fixed');
CREATE TYPE public.exam_status AS ENUM ('scheduled', 'ongoing', 'marks_entry', 'review', 'published', 'archived');
CREATE TYPE public.report_card_status AS ENUM ('draft', 'approved', 'published');
CREATE TYPE public.homework_submission_status AS ENUM ('pending', 'submitted', 'reviewed', 'late');
CREATE TYPE public.book_copy_status AS ENUM ('available', 'issued', 'reserved', 'lost', 'damaged');
CREATE TYPE public.book_issue_status AS ENUM ('issued', 'returned', 'overdue', 'lost');
CREATE TYPE public.fine_status AS ENUM ('unpaid', 'paid', 'waived');
CREATE TYPE public.announcement_status AS ENUM ('draft', 'published', 'archived');
CREATE TYPE public.notification_channel AS ENUM ('in_app', 'push', 'email', 'sms', 'whatsapp');
CREATE TYPE public.delivery_status AS ENUM ('pending', 'sent', 'delivered', 'failed', 'retrying');
CREATE TYPE public.stock_tx_type AS ENUM ('in', 'out', 'adjustment', 'damaged', 'returned');

-- -----------------------------------------------------------------------------
-- Shared updated_at trigger helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- School and Administration Tables (§6.2)
-- -----------------------------------------------------------------------------
CREATE TABLE public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text UNIQUE,
  address text,
  city text,
  state text,
  postal_code text,
  phone text,
  email text,
  website text,
  logo_path text,
  affiliation_number text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency text NOT NULL DEFAULT 'INR',
  default_locale text NOT NULL DEFAULT 'en',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.academic_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_session_dates CHECK (end_date > start_date),
  CONSTRAINT uq_session_name_per_school UNIQUE (school_id, name)
);

-- Enforce at most one active academic session per school
CREATE UNIQUE INDEX idx_academic_sessions_one_active
  ON public.academic_sessions (school_id)
  WHERE is_active = true;

CREATE TABLE public.school_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  description text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_school_setting_key UNIQUE (school_id, setting_key)
);

CREATE TABLE public.holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  title text NOT NULL,
  holiday_date date NOT NULL,
  end_date date,
  type public.holiday_type NOT NULL DEFAULT 'school',
  description text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_holiday_dates CHECK (end_date IS NULL OR end_date >= holiday_date)
);

CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  code text,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_department_name UNIQUE (school_id, name)
);

CREATE TABLE public.designations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_designation_name UNIQUE (school_id, name)
);

-- Indexes
CREATE INDEX idx_academic_sessions_school ON public.academic_sessions(school_id);
CREATE INDEX idx_holidays_school_date ON public.holidays(school_id, holiday_date);
CREATE INDEX idx_departments_school ON public.departments(school_id);
CREATE INDEX idx_designations_school ON public.designations(school_id);

-- Number sequence generator table (race-safe per school/prefix/session)
CREATE TABLE public.document_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  sequence_key text NOT NULL,
  prefix text NOT NULL,
  last_value bigint NOT NULL DEFAULT 0,
  padding int NOT NULL DEFAULT 5,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_doc_sequence UNIQUE (school_id, sequence_key)
);

CREATE OR REPLACE FUNCTION public.next_document_number(
  p_school_id uuid,
  p_sequence_key text,
  p_default_prefix text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq public.document_sequences;
BEGIN
  INSERT INTO public.document_sequences (school_id, sequence_key, prefix, last_value)
  VALUES (p_school_id, p_sequence_key, p_default_prefix, 1)
  ON CONFLICT (school_id, sequence_key)
  DO UPDATE SET
    last_value = public.document_sequences.last_value + 1,
    updated_at = timezone('utc', now())
  RETURNING * INTO v_seq;

  RETURN v_seq.prefix || lpad(v_seq.last_value::text, v_seq.padding, '0');
END;
$$;

-- Updated_at triggers
CREATE TRIGGER trg_schools_updated_at BEFORE UPDATE ON public.schools FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_academic_sessions_updated_at BEFORE UPDATE ON public.academic_sessions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_school_settings_updated_at BEFORE UPDATE ON public.school_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_holidays_updated_at BEFORE UPDATE ON public.holidays FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_departments_updated_at BEFORE UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_designations_updated_at BEFORE UPDATE ON public.designations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
