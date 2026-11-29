BEGIN;

CREATE TABLE notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid,
  diploma_id uuid,
  channel varchar(20) NOT NULL CHECK (channel IN ('EMAIL', 'TELEGRAM')),
  event_type varchar(80) NOT NULL,
  recipient varchar(320),
  dedupe_key varchar(180) NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_until timestamptz(3),
  lock_token uuid,
  last_error text,
  sent_at timestamptz(3),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT notification_deliveries_institution_fkey
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT,
  CONSTRAINT notification_deliveries_diploma_fkey
    FOREIGN KEY (diploma_id) REFERENCES diplomas(id) ON DELETE RESTRICT
);

CREATE INDEX notification_deliveries_claim_idx
  ON notification_deliveries(status, available_at, locked_until);
CREATE INDEX notification_deliveries_institution_created_idx
  ON notification_deliveries(institution_id, created_at);
CREATE INDEX notification_deliveries_diploma_created_idx
  ON notification_deliveries(diploma_id, created_at);

GRANT SELECT, INSERT, UPDATE ON notification_deliveries TO diplomachain_app;
REVOKE DELETE ON notification_deliveries FROM diplomachain_app;

COMMIT;
