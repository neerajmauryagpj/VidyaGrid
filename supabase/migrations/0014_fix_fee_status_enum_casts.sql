-- 0014_fix_fee_status_enum_casts.sql
-- Fix CASE ... END enum type mismatch errors in generate_invoice, collect_fee,
-- and refund_payment (explicitly cast text results to public.invoice_status /
-- public.payment_status).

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
    0, p_due_date, (CASE WHEN v_total = 0 THEN 'paid' ELSE 'unpaid' END)::public.invoice_status, p_notes, public.current_profile_id()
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
  v_alloc_amt numeric(12,2);
  v_inv public.fee_invoices;
  v_new_paid numeric(12,2);
BEGIN
  IF NOT public.has_permission('fees.collect') THEN
    RAISE EXCEPTION 'Forbidden: fees.collect required.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_allocations IS NULL OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'At least one invoice allocation is required.';
  END IF;

  -- Idempotency guard
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.payments
    WHERE idempotency_key = p_idempotency_key;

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
    p_transaction_reference, p_idempotency_key, 'completed'::public.payment_status, public.current_profile_id(), p_notes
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
        status = (CASE WHEN v_new_paid >= total_amount THEN 'paid' ELSE 'partially_paid' END)::public.invoice_status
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
        status = (CASE
          WHEN GREATEST(paid_amount - v_deduct, 0) = 0 THEN 'unpaid'
          WHEN GREATEST(paid_amount - v_deduct, 0) < total_amount THEN 'partially_paid'
          ELSE 'paid'
        END)::public.invoice_status
    WHERE id = v_alloc.invoice_id;
    v_remaining := v_remaining - v_deduct;
  END LOOP;

  UPDATE public.payments
  SET status = (CASE WHEN (v_refunded_so_far + p_amount) >= amount THEN 'refunded' ELSE 'partially_refunded' END)::public.payment_status
  WHERE id = p_payment_id;

  PERFORM public.write_audit_log('fee.payment_refunded', 'payment_refunds', v_refund_id,
    jsonb_build_object('payment_id', p_payment_id, 'amount', p_amount, 'reason', p_reason));

  RETURN jsonb_build_object('refund_id', v_refund_id, 'status', 'processed');
END;
$$;
