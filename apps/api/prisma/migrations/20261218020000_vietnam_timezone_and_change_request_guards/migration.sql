BEGIN;

ALTER TABLE diplomas DROP CONSTRAINT IF EXISTS diploma_issued_on_valid;
ALTER TABLE diplomas ADD CONSTRAINT diploma_issued_on_valid
  CHECK (
    issued_on IS NULL
    OR (
      issued_on >= DATE '1900-01-01'
      AND issued_on <= (timezone('Asia/Ho_Chi_Minh', now()))::date
    )
  );

ALTER TABLE students DROP CONSTRAINT IF EXISTS student_dob_valid;
ALTER TABLE students ADD CONSTRAINT student_dob_valid
  CHECK (
    date_of_birth IS NULL
    OR (
      date_of_birth >= DATE '1900-01-01'
      AND date_of_birth <= (timezone('Asia/Ho_Chi_Minh', now()))::date
    )
  );

ALTER TABLE diploma_change_requests DROP CONSTRAINT IF EXISTS diploma_change_requests_changes_check;
ALTER TABLE diploma_change_requests ADD CONSTRAINT diploma_change_requests_changes_check
  CHECK (
    jsonb_typeof(changes) = 'array'
    AND jsonb_array_length(changes) BETWEEN 1 AND 5
  );

CREATE OR REPLACE FUNCTION protect_diploma_change_request() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_core jsonb;
  new_core jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'PENDING' OR NEW.revision <> 1 OR NEW.resolved_diploma_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM diplomas d JOIN graduation_records g ON g.id = d.graduation_id
      JOIN accounts a ON a.student_id = g.student_id
      WHERE d.id = NEW.diploma_id AND a.id = NEW.requester_id AND a.active
    ) THEN
      RAISE EXCEPTION 'Correction request must belong to the student and start pending' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.diploma_id <> OLD.diploma_id
    OR NEW.requester_id <> OLD.requester_id
    OR NEW.reason <> OLD.reason
    OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Original correction request is immutable' USING ERRCODE = '23514';
  END IF;

  IF NEW.changes <> OLD.changes THEN
    SELECT COALESCE(jsonb_agg(elem - 'attachments'), '[]'::jsonb)
      INTO old_core
      FROM jsonb_array_elements(OLD.changes) elem;
    SELECT COALESCE(jsonb_agg(elem - 'attachments'), '[]'::jsonb)
      INTO new_core
      FROM jsonb_array_elements(NEW.changes) elem;
    IF old_core <> new_core OR NOT (OLD.status = 'NEEDS_INFORMATION' AND NEW.status = 'PENDING') THEN
      RAISE EXCEPTION 'Original correction request is immutable' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.revision <> OLD.revision + 1 OR NOT (
    (OLD.status = 'PENDING' AND NEW.status IN ('IN_REVIEW','NEEDS_INFORMATION','RESOLVED','REJECTED','CANCELLED')) OR
    (OLD.status = 'IN_REVIEW' AND NEW.status IN ('IN_REVIEW','NEEDS_INFORMATION','RESOLVED','REJECTED')) OR
    (OLD.status = 'NEEDS_INFORMATION' AND NEW.status IN ('PENDING','IN_REVIEW','REJECTED','CANCELLED'))
  ) THEN
    RAISE EXCEPTION 'Invalid correction request transition' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
