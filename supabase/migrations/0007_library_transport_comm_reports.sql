-- =============================================================================
-- VidyaGrid School ERP — Migration 0007: Library, Transport, Communication,
-- Certificates & Inventory (§6.11)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Library Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  isbn text,
  title text NOT NULL,
  author text NOT NULL,
  publisher text,
  category text,
  edition text,
  total_copies int NOT NULL DEFAULT 0 CHECK (total_copies >= 0),
  available_copies int NOT NULL DEFAULT 0 CHECK (available_copies >= 0),
  shelf_location text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.book_copies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE RESTRICT,
  accession_number text NOT NULL,
  status public.book_copy_status NOT NULL DEFAULT 'available',
  acquired_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_book_copy_accession UNIQUE (school_id, accession_number)
);

CREATE TABLE public.book_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  book_copy_id uuid NOT NULL REFERENCES public.book_copies(id) ON DELETE RESTRICT,
  borrower_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  issue_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date NOT NULL,
  status public.book_issue_status NOT NULL DEFAULT 'issued',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_issue_due_date CHECK (due_date >= issue_date)
);

CREATE TABLE public.book_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  issue_id uuid NOT NULL UNIQUE REFERENCES public.book_issues(id) ON DELETE RESTRICT,
  returned_date date NOT NULL DEFAULT CURRENT_DATE,
  received_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  condition_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.library_fines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  issue_id uuid NOT NULL REFERENCES public.book_issues(id) ON DELETE RESTRICT,
  borrower_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  overdue_days int NOT NULL DEFAULT 0 CHECK (overdue_days >= 0),
  status public.fine_status NOT NULL DEFAULT 'unpaid',
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- Transport Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  vehicle_number text NOT NULL,
  vehicle_type text NOT NULL DEFAULT 'bus',
  capacity int NOT NULL CHECK (capacity > 0),
  insurance_expiry date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_vehicle_number UNIQUE (school_id, vehicle_number)
);

CREATE TABLE public.drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  full_name text NOT NULL,
  phone text NOT NULL,
  license_number text NOT NULL,
  license_expiry date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_driver_license UNIQUE (school_id, license_number)
);

CREATE TABLE public.transport_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  driver_id uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  monthly_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_transport_route_name UNIQUE (school_id, name)
);

CREATE TABLE public.route_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES public.transport_routes(id) ON DELETE CASCADE,
  stop_name text NOT NULL,
  stop_order int NOT NULL CHECK (stop_order > 0),
  pickup_time time,
  drop_time time,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_route_stop_order UNIQUE (route_id, stop_order)
);

CREATE TABLE public.student_transport (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  route_id uuid NOT NULL REFERENCES public.transport_routes(id) ON DELETE RESTRICT,
  stop_id uuid REFERENCES public.route_stops(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_student_transport_session UNIQUE (student_id, session_id)
);

-- -----------------------------------------------------------------------------
-- Communication & Notification Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  title text NOT NULL,
  body text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  target_scope text NOT NULL DEFAULT 'all' CHECK (target_scope IN ('all', 'role', 'class', 'section', 'individual')),
  target_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  status public.announcement_status NOT NULL DEFAULT 'published',
  published_at timestamptz,
  expires_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.announcement_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_announcement_recipient UNIQUE (announcement_id, user_id)
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  channel public.notification_channel NOT NULL,
  status public.delivery_status NOT NULL DEFAULT 'pending',
  attempts int NOT NULL DEFAULT 0,
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- Certificates Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  certificate_type text NOT NULL CHECK (certificate_type IN ('bonafide', 'transfer', 'character', 'completion', 'custom')),
  template_body text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.issued_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  template_id uuid NOT NULL REFERENCES public.certificate_templates(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  certificate_number text NOT NULL,
  issued_date date NOT NULL DEFAULT CURRENT_DATE,
  file_path text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_certificate_number UNIQUE (school_id, certificate_number)
);

-- -----------------------------------------------------------------------------
-- Inventory Tables
-- -----------------------------------------------------------------------------
CREATE TABLE public.inventory_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_inventory_category UNIQUE (school_id, name)
);

CREATE TABLE public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.inventory_categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  sku text,
  unit text NOT NULL DEFAULT 'pcs',
  quantity_on_hand numeric(12,2) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  reorder_level numeric(12,2) NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.stock_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  transaction_type public.stock_tx_type NOT NULL,
  quantity numeric(12,2) NOT NULL CHECK (quantity > 0),
  notes text,
  performed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX idx_book_copies_book ON public.book_copies(book_id, status);
CREATE INDEX idx_book_issues_borrower ON public.book_issues(borrower_profile_id, status);
CREATE INDEX idx_student_transport_student ON public.student_transport(student_id);
CREATE INDEX idx_announcements_school_pub ON public.announcements(school_id, published_at DESC);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX idx_notification_logs_status ON public.notification_logs(status);
CREATE INDEX idx_inventory_items_school ON public.inventory_items(school_id);
CREATE INDEX idx_stock_tx_item ON public.stock_transactions(item_id, created_at DESC);

-- Triggers
CREATE TRIGGER trg_books_updated_at BEFORE UPDATE ON public.books FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_book_copies_updated_at BEFORE UPDATE ON public.book_copies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_book_issues_updated_at BEFORE UPDATE ON public.book_issues FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_library_fines_updated_at BEFORE UPDATE ON public.library_fines FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_vehicles_updated_at BEFORE UPDATE ON public.vehicles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_drivers_updated_at BEFORE UPDATE ON public.drivers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transport_routes_updated_at BEFORE UPDATE ON public.transport_routes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_student_transport_updated_at BEFORE UPDATE ON public.student_transport FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_announcements_updated_at BEFORE UPDATE ON public.announcements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_notification_logs_updated_at BEFORE UPDATE ON public.notification_logs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_certificate_templates_updated_at BEFORE UPDATE ON public.certificate_templates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_inventory_items_updated_at BEFORE UPDATE ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Library Atomic RPCs: issue_book, return_book
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_book(
  p_book_copy_id uuid,
  p_borrower_profile_id uuid,
  p_due_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_copy public.book_copies;
  v_issue_id uuid;
BEGIN
  IF NOT public.has_permission('library.manage') THEN
    RAISE EXCEPTION 'Forbidden: library.manage required.';
  END IF;

  SELECT * INTO v_copy FROM public.book_copies WHERE id = p_book_copy_id FOR UPDATE;
  IF v_copy.id IS NULL OR v_copy.school_id <> public.current_school_id() THEN
    RAISE EXCEPTION 'Book copy not found.';
  END IF;

  IF v_copy.status <> 'available' THEN
    RAISE EXCEPTION 'Book copy is not available (current status: %).', v_copy.status;
  END IF;

  INSERT INTO public.book_issues (school_id, book_copy_id, borrower_profile_id, issued_by, issue_date, due_date, status)
  VALUES (v_copy.school_id, v_copy.id, p_borrower_profile_id, public.current_profile_id(), CURRENT_DATE, p_due_date, 'issued')
  RETURNING id INTO v_issue_id;

  UPDATE public.book_copies SET status = 'issued' WHERE id = v_copy.id;
  UPDATE public.books SET available_copies = GREATEST(available_copies - 1, 0) WHERE id = v_copy.book_id;

  RETURN jsonb_build_object('issue_id', v_issue_id, 'status', 'issued');
END;
$$;

CREATE OR REPLACE FUNCTION public.return_book(
  p_issue_id uuid,
  p_fine_per_day numeric DEFAULT 5,
  p_condition_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_issue public.book_issues;
  v_copy public.book_copies;
  v_overdue_days int := 0;
  v_fine_amount numeric(10,2) := 0;
  v_fine_id uuid;
BEGIN
  IF NOT public.has_permission('library.manage') THEN
    RAISE EXCEPTION 'Forbidden: library.manage required.';
  END IF;

  SELECT * INTO v_issue FROM public.book_issues WHERE id = p_issue_id FOR UPDATE;
  IF v_issue.id IS NULL OR v_issue.school_id <> public.current_school_id() THEN
    RAISE EXCEPTION 'Book issue record not found.';
  END IF;

  IF v_issue.status = 'returned' THEN
    RAISE EXCEPTION 'Book has already been returned.';
  END IF;

  SELECT * INTO v_copy FROM public.book_copies WHERE id = v_issue.book_copy_id FOR UPDATE;

  INSERT INTO public.book_returns (school_id, issue_id, returned_date, received_by, condition_notes)
  VALUES (v_issue.school_id, v_issue.id, CURRENT_DATE, public.current_profile_id(), p_condition_notes);

  UPDATE public.book_issues SET status = 'returned' WHERE id = v_issue.id;
  UPDATE public.book_copies SET status = 'available' WHERE id = v_copy.id;
  UPDATE public.books SET available_copies = available_copies + 1 WHERE id = v_copy.book_id;

  IF CURRENT_DATE > v_issue.due_date THEN
    v_overdue_days := CURRENT_DATE - v_issue.due_date;
    v_fine_amount := round(v_overdue_days * COALESCE(p_fine_per_day, 5), 2);
    INSERT INTO public.library_fines (school_id, issue_id, borrower_profile_id, amount, overdue_days, status)
    VALUES (v_issue.school_id, v_issue.id, v_issue.borrower_profile_id, v_fine_amount, v_overdue_days, 'unpaid')
    RETURNING id INTO v_fine_id;
  END IF;

  RETURN jsonb_build_object('issue_id', v_issue.id, 'overdue_days', v_overdue_days, 'fine_amount', v_fine_amount, 'fine_id', v_fine_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.issue_book(uuid, uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.return_book(uuid, numeric, text) TO authenticated;
