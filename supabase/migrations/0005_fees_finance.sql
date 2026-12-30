-- =============================================================================
-- VidyaGrid School ERP — Migration 0005: Fees & Finance
-- Strict Financial Integrity (§5.9):
--   - All monetary values use numeric(12,2), NEVER float
--   - Payments cannot be deleted; reversals/refunds use separate records
--   - Payments support idempotency_key to prevent duplicate collections
--   - Multi-invoice settlement via payment_allocations
-- =============================================================================

CREATE TABLE public.fee_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  is_recurring boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_fee_category_name UNIQUE (school_id, name)
);

CREATE TABLE public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  name text NOT NULL,
  frequency text NOT NULL DEFAULT 'annual' CHECK (frequency IN ('monthly', 'quarterly', 'half_yearly', 'annual', 'one_time')),
  total_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_fee_structure_session_class_name UNIQUE (session_id, class_id, name)
);

CREATE TABLE public.fee_structure_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_structure_id uuid NOT NULL REFERENCES public.fee_structures(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  due_day int CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_structure_category UNIQUE (fee_structure_id, category_id)
);

CREATE TABLE public.student_fee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  fee_structure_id uuid NOT NULL REFERENCES public.fee_structures(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_student_fee_assignment UNIQUE (student_id, fee_structure_id)
);

CREATE TABLE public.fee_discounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  session_id uuid REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  title text NOT NULL,
  discount_type public.discount_type NOT NULL,
  discount_value numeric(12,2) NOT NULL CHECK (discount_value >= 0),
  reason text,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.fee_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL,
  subtotal_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (subtotal_amount >= 0),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  late_fee_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (late_fee_amount >= 0),
  total_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  paid_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  due_date date NOT NULL,
  status public.invoice_status NOT NULL DEFAULT 'unpaid',
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_invoice_number UNIQUE (school_id, invoice_number)
);

CREATE TABLE public.fee_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.fee_invoices(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.fee_categories(id) ON DELETE RESTRICT,
  description text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  receipt_number text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  payment_method public.payment_method_type NOT NULL,
  transaction_reference text,
  gateway_name text,
  gateway_payload jsonb,
  idempotency_key text UNIQUE,
  status public.payment_status NOT NULL DEFAULT 'completed',
  paid_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  collected_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_payment_receipt_number UNIQUE (school_id, receipt_number)
);

CREATE TABLE public.payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES public.fee_invoices(id) ON DELETE RESTRICT,
  allocated_amount numeric(12,2) NOT NULL CHECK (allocated_amount > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_payment_invoice_allocation UNIQUE (payment_id, invoice_id)
);

CREATE TABLE public.payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  refund_reference text,
  status public.refund_status NOT NULL DEFAULT 'pending',
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_expense_category UNIQUE (school_id, name)
);

CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.expense_categories(id) ON DELETE RESTRICT,
  title text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  payment_method public.payment_method_type NOT NULL DEFAULT 'bank_transfer',
  vendor_name text,
  reference_number text,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX idx_fee_invoices_student_status ON public.fee_invoices(student_id, status);
CREATE INDEX idx_fee_invoices_due_date ON public.fee_invoices(school_id, due_date) WHERE status IN ('unpaid', 'partially_paid', 'overdue');
CREATE INDEX idx_payments_school_paid_at ON public.payments(school_id, paid_at DESC);
CREATE INDEX idx_payments_student ON public.payments(student_id, paid_at DESC);
CREATE INDEX idx_payment_allocations_invoice ON public.payment_allocations(invoice_id);
CREATE INDEX idx_expenses_school_date ON public.expenses(school_id, expense_date DESC);

-- Triggers
CREATE TRIGGER trg_fee_categories_updated_at BEFORE UPDATE ON public.fee_categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_fee_structures_updated_at BEFORE UPDATE ON public.fee_structures FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_fee_invoices_updated_at BEFORE UPDATE ON public.fee_invoices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payment_refunds_updated_at BEFORE UPDATE ON public.payment_refunds FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_expenses_updated_at BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Immutability guard: NEVER delete payments, NEVER silently alter completed payment amount
CREATE OR REPLACE FUNCTION public.guard_payment_integrity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Financial integrity violation: payment records cannot be deleted. Use payment_refunds instead.';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IN ('completed', 'partially_refunded', 'refunded') THEN
    IF NEW.amount <> OLD.amount OR NEW.receipt_number <> OLD.receipt_number OR NEW.student_id <> OLD.student_id THEN
      RAISE EXCEPTION 'Financial integrity violation: completed payment amount, receipt number, and student cannot be modified.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_payment_integrity
  BEFORE UPDATE OR DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_integrity();

-- -----------------------------------------------------------------------------
-- RPC: generate_invoice
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_invoice(
  p_student_id uuid,
  p_session_id uuid,
  p_due_date date,
  p_items jsonb,
  p_discount_amount numeric DEFAULT 0,
  p_late_fee_amount numeric DEFAULT 0,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_invoice_id uuid;
  v_invoice_no text;
  v_item jsonb;
  v_subtotal numeric(12,2) := 0;
  v_total numeric(12,2);
BEGIN
  IF NOT public.has_permission('fees.create_invoice') THEN
    RAISE EXCEPTION 'Forbidden: fees.create_invoice required.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.students WHERE id = p_student_id AND school_id = v_school_id) THEN
    RAISE EXCEPTION 'Student not found in school.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_subtotal := v_subtotal + COALESCE((v_item ->> 'amount')::numeric(12,2), 0);
  END LOOP;

  v_total := GREATEST(v_subtotal - COALESCE(p_discount_amount, 0) + COALESCE(p_late_fee_amount, 0), 0);
  v_invoice_no := public.next_document_number(v_school_id, 'invoice_number', 'VG-INV-');

  INSERT INTO public.fee_invoices (
    school_id, session_id, student_id, invoice_number,
    subtotal_amount, discount_amount, late_fee_amount, total_amount,
    paid_amount, due_date, status, notes, created_by
  ) VALUES (
    v_school_id, p_session_id, p_student_id, v_invoice_no,
    v_subtotal, COALESCE(p_discount_amount, 0), COALESCE(p_late_fee_amount, 0), v_total,
    0, p_due_date, CASE WHEN v_total = 0 THEN 'paid' ELSE 'unpaid' END, p_notes, public.current_profile_id()
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    INSERT INTO public.fee_invoice_items (invoice_id, category_id, description, amount)
    VALUES (
      v_invoice_id,
      NULLIF(v_item ->> 'category_id', '')::uuid,
      COALESCE(v_item ->> 'description', 'Fee Item'),
      (v_item ->> 'amount')::numeric(12,2)
    );
  END LOOP;

  PERFORM public.write_audit_log('fee.invoice_created', 'fee_invoices', v_invoice_id,
    jsonb_build_object('invoice_number', v_invoice_no, 'student_id', p_student_id, 'total_amount', v_total));

  RETURN jsonb_build_object('invoice_id', v_invoice_id, 'invoice_number', v_invoice_no, 'total_amount', v_total);
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: collect_fee (atomic, idempotent, multi-invoice allocation)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.collect_fee(
  p_student_id uuid,
  p_amount numeric,
  p_payment_method public.payment_method_type,
  p_allocations jsonb,
  p_transaction_reference text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_existing public.payments;
  v_payment_id uuid;
  v_receipt_no text;
  v_alloc jsonb;
  v_alloc_total numeric(12,2) := 0;
  v_inv public.fee_invoices;
  v_alloc_amt numeric(12,2);
  v_new_paid numeric(12,2);
BEGIN
  IF NOT public.has_permission('fees.collect') THEN
    RAISE EXCEPTION 'Forbidden: fees.collect required.';
  END IF;

  IF p_payment_method = 'online_gateway' THEN
    RAISE EXCEPTION 'Online gateway payments must be verified server-side via the verify-payment Edge Function.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.payments WHERE idempotency_key = p_idempotency_key;
    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'payment_id', v_existing.id,
        'receipt_number', v_existing.receipt_number,
        'status', 'idempotent_replay',
        'amount', v_existing.amount
      );
    END IF;
  END IF;

  -- Sum & verify allocations
  FOR v_alloc IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_alloc_amt := (v_alloc ->> 'amount')::numeric(12,2);
    IF v_alloc_amt <= 0 THEN
      RAISE EXCEPTION 'Allocation amount must be positive.';
    END IF;
    v_alloc_total := v_alloc_total + v_alloc_amt;
  END LOOP;

  IF v_alloc_total <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Total allocated amount (%) must equal payment amount (%).', v_alloc_total, round(p_amount, 2);
  END IF;

  v_receipt_no := public.next_document_number(v_school_id, 'receipt_number', 'VG-RCP-');

  INSERT INTO public.payments (
    school_id, student_id, receipt_number, amount, payment_method,
    transaction_reference, idempotency_key, status, collected_by, notes
  ) VALUES (
    v_school_id, p_student_id, v_receipt_no, round(p_amount, 2), p_payment_method,
    p_transaction_reference, p_idempotency_key, 'completed', public.current_profile_id(), p_notes
  ) RETURNING id INTO v_payment_id;

  FOR v_alloc IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_alloc_amt := (v_alloc ->> 'amount')::numeric(12,2);

    SELECT * INTO v_inv
    FROM public.fee_invoices
    WHERE id = (v_alloc ->> 'invoice_id')::uuid
      AND student_id = p_student_id
      AND school_id = v_school_id
    FOR UPDATE;

    IF v_inv.id IS NULL THEN
      RAISE EXCEPTION 'Invoice not found for this student.';
    END IF;

    IF v_inv.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot allocate payment to a cancelled invoice.';
    END IF;

    v_new_paid := v_inv.paid_amount + v_alloc_amt;
    IF v_new_paid > v_inv.total_amount THEN
      RAISE EXCEPTION 'Overpayment prevented on invoice %. Due: %, Attempted: %.',
        v_inv.invoice_number, (v_inv.total_amount - v_inv.paid_amount), v_alloc_amt;
    END IF;

    INSERT INTO public.payment_allocations (payment_id, invoice_id, allocated_amount)
    VALUES (v_payment_id, v_inv.id, v_alloc_amt);

    UPDATE public.fee_invoices
    SET paid_amount = v_new_paid,
        status = CASE WHEN v_new_paid >= total_amount THEN 'paid' ELSE 'partially_paid' END
    WHERE id = v_inv.id;
  END LOOP;

  PERFORM public.write_audit_log('fee.payment_collected', 'payments', v_payment_id,
    jsonb_build_object('receipt_number', v_receipt_no, 'student_id', p_student_id, 'amount', p_amount, 'method', p_payment_method));

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'receipt_number', v_receipt_no,
    'status', 'completed',
    'amount', round(p_amount, 2)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- RPC: refund_payment (auditable reversal, never deletes payment)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_payment(
  p_payment_id uuid,
  p_amount numeric,
  p_reason text,
  p_refund_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_payment public.payments;
  v_refunded_so_far numeric(12,2);
  v_refund_id uuid;
  v_remaining numeric(12,2);
  v_alloc public.payment_allocations;
  v_deduct numeric(12,2);
BEGIN
  IF NOT public.has_permission('fees.refund') THEN
    RAISE EXCEPTION 'Forbidden: fees.refund required.';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF v_payment.id IS NULL OR v_payment.school_id <> public.current_school_id() THEN
    RAISE EXCEPTION 'Payment not found.';
  END IF;

  IF v_payment.status NOT IN ('completed', 'partially_refunded') THEN
    RAISE EXCEPTION 'Payment cannot be refunded in status %.', v_payment.status;
  END IF;

  SELECT COALESCE(sum(amount), 0) INTO v_refunded_so_far
  FROM public.payment_refunds
  WHERE payment_id = p_payment_id AND status IN ('approved', 'processed');

  IF v_refunded_so_far + p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund amount exceeds remaining refundable balance (%).', (v_payment.amount - v_refunded_so_far);
  END IF;

  INSERT INTO public.payment_refunds (
    school_id, payment_id, amount, reason, refund_reference, status,
    requested_by, approved_by, processed_at
  ) VALUES (
    v_payment.school_id, p_payment_id, round(p_amount, 2), p_reason, p_refund_reference, 'processed',
    public.current_profile_id(), public.current_profile_id(), timezone('utc', now())
  ) RETURNING id INTO v_refund_id;

  -- Reconcile invoice paid amounts LIFO across allocations
  v_remaining := round(p_amount, 2);
  FOR v_alloc IN
    SELECT * FROM public.payment_allocations WHERE payment_id = p_payment_id ORDER BY created_at DESC
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_deduct := LEAST(v_remaining, v_alloc.allocated_amount);
    UPDATE public.fee_invoices
    SET paid_amount = GREATEST(paid_amount - v_deduct, 0),
        status = CASE
          WHEN GREATEST(paid_amount - v_deduct, 0) = 0 THEN 'unpaid'
          WHEN GREATEST(paid_amount - v_deduct, 0) < total_amount THEN 'partially_paid'
          ELSE 'paid'
        END
    WHERE id = v_alloc.invoice_id;
    v_remaining := v_remaining - v_deduct;
  END LOOP;

  UPDATE public.payments
  SET status = CASE WHEN (v_refunded_so_far + p_amount) >= amount THEN 'refunded' ELSE 'partially_refunded' END
  WHERE id = p_payment_id;

  PERFORM public.write_audit_log('fee.payment_refunded', 'payment_refunds', v_refund_id,
    jsonb_build_object('payment_id', p_payment_id, 'amount', p_amount, 'reason', p_reason));

  RETURN jsonb_build_object('refund_id', v_refund_id, 'status', 'processed');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_payment_receipt(p_payment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_payment public.payments;
  v_school public.schools;
  v_student public.students;
  v_allocs jsonb;
BEGIN
  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id;
  IF v_payment.id IS NULL THEN
    RAISE EXCEPTION 'Receipt not found.';
  END IF;

  IF NOT (public.has_permission('fees.view') OR public.is_parent_of(v_payment.student_id) OR public.is_student_self(v_payment.student_id)) THEN
    RAISE EXCEPTION 'Forbidden: unauthorized receipt access.';
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_payment.school_id;
  SELECT * INTO v_student FROM public.students WHERE id = v_payment.student_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'invoice_id', fi.id,
    'invoice_number', fi.invoice_number,
    'allocated_amount', pa.allocated_amount,
    'invoice_total', fi.total_amount,
    'invoice_paid', fi.paid_amount
  )), '[]'::jsonb) INTO v_allocs
  FROM public.payment_allocations pa
  JOIN public.fee_invoices fi ON fi.id = pa.invoice_id
  WHERE pa.payment_id = v_payment.id;

  RETURN jsonb_build_object(
    'payment', to_jsonb(v_payment),
    'school', jsonb_build_object('name', v_school.name, 'address', v_school.address, 'phone', v_school.phone, 'currency', v_school.currency),
    'student', jsonb_build_object('id', v_student.id, 'admission_number', v_student.admission_number, 'name', v_student.first_name || ' ' || v_student.last_name),
    'allocations', v_allocs
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_fee_dues(p_student_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_school_id uuid := public.current_school_id();
  v_rows jsonb;
BEGIN
  IF p_student_id IS NOT NULL THEN
    IF NOT (public.has_permission('fees.view') OR public.is_parent_of(p_student_id) OR public.is_student_self(p_student_id)) THEN
      RAISE EXCEPTION 'Forbidden.';
    END IF;
  ELSIF NOT public.has_permission('fees.view') THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      fi.student_id,
      s.admission_number,
      s.first_name || ' ' || s.last_name AS student_name,
      count(*) AS open_invoices,
      sum(fi.total_amount - fi.paid_amount) AS total_due,
      min(fi.due_date) AS earliest_due_date,
      bool_or(fi.due_date < CURRENT_DATE) AS has_overdue
    FROM public.fee_invoices fi
    JOIN public.students s ON s.id = fi.student_id
    WHERE fi.school_id = v_school_id
      AND fi.status IN ('unpaid', 'partially_paid', 'overdue')
      AND (p_student_id IS NULL OR fi.student_id = p_student_id)
    GROUP BY fi.student_id, s.admission_number, s.first_name, s.last_name
    ORDER BY total_due DESC
  ) t;

  RETURN v_rows;
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_invoice(uuid, uuid, date, jsonb, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.collect_fee(uuid, numeric, public.payment_method_type, jsonb, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refund_payment(uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_payment_receipt(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_fee_dues(uuid) TO authenticated;
