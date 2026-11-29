BEGIN;

ALTER TABLE notification_deliveries
  ADD COLUMN push_device_id uuid,
  DROP CONSTRAINT notification_deliveries_channel_check,
  ADD CONSTRAINT notification_deliveries_channel_check
    CHECK (channel IN ('EMAIL', 'TELEGRAM', 'FCM'));

CREATE TABLE push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  token text NOT NULL,
  platform varchar(20) NOT NULL DEFAULT 'WEB',
  user_agent varchar(500),
  active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT push_devices_account_fkey
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
);

CREATE INDEX push_devices_account_active_idx ON push_devices(account_id, active);
CREATE INDEX notification_deliveries_push_device_created_idx
  ON notification_deliveries(push_device_id, created_at);
ALTER TABLE notification_deliveries
  ADD CONSTRAINT notification_deliveries_push_device_fkey
    FOREIGN KEY (push_device_id) REFERENCES push_devices(id) ON DELETE RESTRICT;
GRANT SELECT, INSERT, UPDATE ON push_devices TO diplomachain_app;
REVOKE DELETE ON push_devices FROM diplomachain_app;

COMMIT;
