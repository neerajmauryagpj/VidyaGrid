-- =============================================================================
-- VidyaGrid School ERP — Migration 0006: Examinations, Results & Homework
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Examination Tables (§6.9)
-- -----------------------------------------------------------------------------
CREATE TABLE public.exam_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  name text NOT NULL,
  weightage numeric(5,2) NOT NULL DEFAULT 100 CHECK (weightage >= 0 AND weightage <= 100),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_exam_type_name UNIQUE (school_id, name)
);

CREATE TABLE public.examinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  exam_type_id uuid REFERENCES public.exam_types(id) ON DELETE SET NULL,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status public.exam_status NOT NULL DEFAULT 'scheduled',
  published_at timestamptz,
  published_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_exam_dates CHECK (end_date >= start_date)
);

CREATE TABLE public.exam_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  examination_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  max_marks numeric(6,2) NOT NULL CHECK (max_marks > 0),
  pass_marks numeric(6,2) NOT NULL CHECK (pass_marks >= 0 AND pass_marks <= max_marks),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_exam_class_subject UNIQUE (examination_id, class_id, subject_id)
);

CREATE TABLE public.exam_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  exam_subject_id uuid NOT NULL REFERENCES public.exam_subjects(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid REFERENCES public.sections(id) ON DELETE RESTRICT,
  exam_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  room_number text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_exam_schedule_time CHECK (end_time > start_time)
);

CREATE TABLE public.marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  exam_subject_id uuid NOT NULL REFERENCES public.exam_subjects(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  obtained_marks numeric(6,2) CHECK (obtained_marks IS NULL OR obtained_marks >= 0),
  is_absent boolean NOT NULL DEFAULT false,
  remarks text,
  entered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_marks_exam_subject_student UNIQUE (exam_subject_id, student_id)
);

CREATE TABLE public.grading_scales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  grade text NOT NULL,
  min_percentage numeric(5,2) NOT NULL CHECK (min_percentage >= 0 AND min_percentage <= 100),
  max_percentage numeric(5,2) NOT NULL CHECK (max_percentage >= min_percentage AND max_percentage <= 100),
  grade_point numeric(4,2),
  remarks text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_grading_scale_grade UNIQUE (school_id, grade)
);

CREATE TABLE public.report_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  examination_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  total_max_marks numeric(8,2) NOT NULL DEFAULT 0,
  total_marks numeric(8,2) NOT NULL DEFAULT 0,
  percentage numeric(5,2) NOT NULL DEFAULT 0,
  grade text,
  result text CHECK (result IN ('pass', 'fail', 'pending')),
  status public.report_card_status NOT NULL DEFAULT 'draft',
  file_path text,
  published_at timestamptz,
  generated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_report_card_exam_student UNIQUE (examination_id, student_id)
);

-- -----------------------------------------------------------------------------
-- Homework & Learning Materials Tables (§6.10)
-- -----------------------------------------------------------------------------
CREATE TABLE public.homework (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  session_id uuid REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  section_id uuid NOT NULL REFERENCES public.sections(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  title text NOT NULL,
  description text NOT NULL,
  issue_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date NOT NULL,
  allow_submission boolean NOT NULL DEFAULT true,
  max_marks numeric(6,2),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_homework_dates CHECK (due_date >= issue_date)
);

CREATE TABLE public.homework_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  homework_id uuid NOT NULL REFERENCES public.homework(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.homework_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  homework_id uuid NOT NULL REFERENCES public.homework(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  content text,
  file_path text,
  submitted_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  status public.homework_submission_status NOT NULL DEFAULT 'submitted',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_homework_submission_student UNIQUE (homework_id, student_id)
);

CREATE TABLE public.homework_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL UNIQUE REFERENCES public.homework_submissions(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  comments text NOT NULL,
  marks numeric(6,2),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.learning_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  material_type text NOT NULL DEFAULT 'document' CHECK (material_type IN ('document', 'video_link', 'notes', 'worksheet')),
  file_path text,
  external_url text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX idx_examinations_session ON public.examinations(session_id);
CREATE INDEX idx_exam_subjects_exam ON public.exam_subjects(examination_id, class_id);
CREATE INDEX idx_marks_student ON public.marks(student_id);
CREATE INDEX idx_report_cards_student ON public.report_cards(student_id);
CREATE INDEX idx_homework_section_due ON public.homework(section_id, due_date DESC);
CREATE INDEX idx_homework_submissions_student ON public.homework_submissions(student_id);
CREATE INDEX idx_learning_materials_class_subject ON public.learning_materials(class_id, subject_id);

-- Triggers
CREATE TRIGGER trg_examinations_updated_at BEFORE UPDATE ON public.examinations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_marks_updated_at BEFORE UPDATE ON public.marks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_report_cards_updated_at BEFORE UPDATE ON public.report_cards FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_homework_updated_at BEFORE UPDATE ON public.homework FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_homework_submissions_updated_at BEFORE UPDATE ON public.homework_submissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_homework_feedback_updated_at BEFORE UPDATE ON public.homework_feedback FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_learning_materials_updated_at BEFORE UPDATE ON public.learning_materials FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent unauthorized modification of marks once exam is published
CREATE OR REPLACE FUNCTION public.guard_published_marks()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_status public.exam_status;
BEGIN
  SELECT e.status INTO v_status
  FROM public.exam_subjects es
  JOIN public.examinations e ON e.id = es.examination_id
  WHERE es.id = COALESCE(NEW.exam_subject_id, OLD.exam_subject_id);

  IF v_status = 'published' AND NOT public.has_permission('exams.publish_results') THEN
    RAISE EXCEPTION 'Cannot modify marks after examination results have been published.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_guard_published_marks
  BEFORE INSERT OR UPDATE OR DELETE ON public.marks
  FOR EACH ROW EXECUTE FUNCTION public.guard_published_marks();

-- -----------------------------------------------------------------------------
-- RPCs: save_marks, publish_results, generate_report_card
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_marks(
  p_exam_subject_id uuid,
  p_entries jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_es public.exam_subjects;
  v_exam public.examinations;
  v_entry jsonb;
  v_marks numeric(6,2);
  v_absent boolean;
  v_saved int := 0;
BEGIN
  IF NOT (public.has_permission('exams.enter_marks') OR public.has_permission('exams.edit_marks')) THEN
    RAISE EXCEPTION 'Forbidden: exams.enter_marks required.';
  END IF;

  SELECT * INTO v_es FROM public.exam_subjects WHERE id = p_exam_subject_id;
  IF v_es.id IS NULL THEN
    RAISE EXCEPTION 'Exam subject not found.';
  END IF;

  SELECT * INTO v_exam FROM public.examinations WHERE id = v_es.examination_id;
  IF v_exam.status = 'published' AND NOT public.has_permission('exams.publish_results') THEN
    RAISE EXCEPTION 'Results are already published and locked.';
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_entries) LOOP
    v_absent := COALESCE((v_entry ->> 'is_absent')::boolean, false);
    v_marks := CASE WHEN v_absent THEN NULL ELSE NULLIF(v_entry ->> 'obtained_marks', '')::numeric(6,2) END;

    IF v_marks IS NOT NULL AND (v_marks < 0 OR v_marks > v_es.max_marks) THEN
      RAISE EXCEPTION 'Marks (%) must be between 0 and %.', v_marks, v_es.max_marks;
    END IF;

    INSERT INTO public.marks (school_id, exam_subject_id, student_id, obtained_marks, is_absent, remarks, entered_by)
    VALUES (
      v_es.school_id, p_exam_subject_id, (v_entry ->> 'student_id')::uuid,
      v_marks, v_absent, v_entry ->> 'remarks', public.current_profile_id()
    )
    ON CONFLICT (exam_subject_id, student_id)
    DO UPDATE SET
      obtained_marks = EXCLUDED.obtained_marks,
      is_absent = EXCLUDED.is_absent,
      remarks = EXCLUDED.remarks,
      entered_by = public.current_profile_id(),
      updated_at = timezone('utc', now());

    v_saved := v_saved + 1;
  END LOOP;

  PERFORM public.write_audit_log('exams.marks_saved', 'exam_subjects', p_exam_subject_id,
    jsonb_build_object('saved_count', v_saved));

  RETURN jsonb_build_object('saved_count', v_saved);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_report_card(
  p_examination_id uuid,
  p_student_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_exam public.examinations;
  v_total_max numeric(8,2) := 0;
  v_total_got numeric(8,2) := 0;
  v_pct numeric(5,2) := 0;
  v_grade text;
  v_failed boolean := false;
  v_card public.report_cards;
BEGIN
  SELECT * INTO v_exam FROM public.examinations WHERE id = p_examination_id;
  IF v_exam.id IS NULL THEN
    RAISE EXCEPTION 'Examination not found.';
  END IF;

  IF NOT (public.has_permission('exams.view') OR public.is_parent_of(p_student_id) OR public.is_student_self(p_student_id)) THEN
    RAISE EXCEPTION 'Forbidden.';
  END IF;

  -- Parents/students can only view published report cards
  IF (public.is_parent_of(p_student_id) OR public.is_student_self(p_student_id))
     AND NOT public.has_permission('exams.publish_results')
     AND v_exam.status <> 'published' THEN
    RAISE EXCEPTION 'Results have not been published yet.';
  END IF;

  SELECT
    COALESCE(sum(es.max_marks), 0),
    COALESCE(sum(CASE WHEN m.is_absent THEN 0 ELSE COALESCE(m.obtained_marks, 0) END), 0),
    COALESCE(bool_or(m.is_absent OR COALESCE(m.obtained_marks, 0) < es.pass_marks), false)
  INTO v_total_max, v_total_got, v_failed
  FROM public.marks m
  JOIN public.exam_subjects es ON es.id = m.exam_subject_id
  WHERE es.examination_id = p_examination_id
    AND m.student_id = p_student_id;

  IF v_total_max > 0 THEN
    v_pct := round((v_total_got / v_total_max) * 100, 2);
  END IF;

  SELECT gs.grade INTO v_grade
  FROM public.grading_scales gs
  WHERE gs.school_id = v_exam.school_id
    AND v_pct BETWEEN gs.min_percentage AND gs.max_percentage
  ORDER BY gs.min_percentage DESC
  LIMIT 1;

  INSERT INTO public.report_cards (
    school_id, examination_id, student_id, total_max_marks, total_marks,
    percentage, grade, result, status, generated_by,
    published_at
  ) VALUES (
    v_exam.school_id, p_examination_id, p_student_id, v_total_max, v_total_got,
    v_pct, v_grade, CASE WHEN v_total_max = 0 THEN 'pending' WHEN v_failed THEN 'fail' ELSE 'pass' END,
    CASE WHEN v_exam.status = 'published' THEN 'published' ELSE 'draft' END,
    public.current_profile_id(),
    CASE WHEN v_exam.status = 'published' THEN timezone('utc', now()) ELSE NULL END
  )
  ON CONFLICT (examination_id, student_id)
  DO UPDATE SET
    total_max_marks = EXCLUDED.total_max_marks,
    total_marks = EXCLUDED.total_marks,
    percentage = EXCLUDED.percentage,
    grade = EXCLUDED.grade,
    result = EXCLUDED.result,
    status = EXCLUDED.status,
    published_at = COALESCE(EXCLUDED.published_at, public.report_cards.published_at),
    updated_at = timezone('utc', now())
  RETURNING * INTO v_card;

  RETURN to_jsonb(v_card);
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_results(p_examination_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_exam public.examinations;
  v_sid uuid;
  v_count int := 0;
BEGIN
  IF NOT public.has_permission('exams.publish_results') THEN
    RAISE EXCEPTION 'Forbidden: exams.publish_results required.';
  END IF;

  SELECT * INTO v_exam FROM public.examinations WHERE id = p_examination_id FOR UPDATE;
  IF v_exam.id IS NULL OR v_exam.school_id <> public.current_school_id() THEN
    RAISE EXCEPTION 'Examination not found.';
  END IF;

  UPDATE public.examinations
  SET status = 'published',
      published_at = timezone('utc', now()),
      published_by = public.current_profile_id()
  WHERE id = p_examination_id;

  FOR v_sid IN
    SELECT DISTINCT m.student_id
    FROM public.marks m
    JOIN public.exam_subjects es ON es.id = m.exam_subject_id
    WHERE es.examination_id = p_examination_id
  LOOP
    PERFORM public.generate_report_card(p_examination_id, v_sid);
    v_count := v_count + 1;
  END LOOP;

  PERFORM public.write_audit_log('exams.results_published', 'examinations', p_examination_id,
    jsonb_build_object('report_cards_generated', v_count));

  RETURN jsonb_build_object('examination_id', p_examination_id, 'status', 'published', 'report_cards_count', v_count);
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_marks(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_report_card(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_results(uuid) TO authenticated;
