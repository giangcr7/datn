BEGIN;

DELETE FROM audit_logs
WHERE actor_id IN (
  SELECT id FROM accounts WHERE lower(email) = 'university.hanoi@example.com'
);

DELETE FROM refresh_sessions
WHERE account_id IN (
  SELECT id FROM accounts WHERE lower(email) = 'university.hanoi@example.com'
);

DELETE FROM account_memberships
WHERE account_id IN (
  SELECT id FROM accounts WHERE lower(email) = 'university.hanoi@example.com'
)
OR campus_id IN (
  SELECT id FROM campuses WHERE code = 'ORG1'
);

DELETE FROM accounts
WHERE lower(email) = 'university.hanoi@example.com';

DELETE FROM campuses
WHERE code = 'ORG1';

COMMIT;
