import type { AuthActor } from '../auth/auth-actor';
import { Prisma } from '../generated/prisma/client';
import { OUTBOX_MAX_ATTEMPTS } from '../outbox/outbox-policy';

export function inboxQuery(actor: AuthActor, now: Date) {
  const isAdmin = actor.role === 'admin';
  const officer = actor.role === 'university';
  const technical = actor.role !== 'student';
  const schoolScope = Prisma.sql`d.institution_id = ${actor.institutionId}::uuid AND (${isAdmin} OR d.campus_id = ${actor.campusId}::uuid)`;
  const studentScope = Prisma.sql`${actor.role === 'student'} AND d.institution_id = ${actor.institutionId}::uuid
    AND r.requester_id = ${actor.id}::uuid AND g.student_id = ${actor.studentId}::uuid`;
  const studentDiplomaScope = Prisma.sql`${actor.role === 'student'} AND d.institution_id = ${actor.institutionId}::uuid
    AND g.student_id = ${actor.studentId}::uuid`;
  const delayedBefore = new Date(now.getTime() - 15 * 60 * 1000);
  const resultsAfter = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  return Prisma.sql`
    WITH tasks AS (
      SELECT CASE WHEN d.supersedes_id IS NULL THEN 'approvals' ELSE 'replacement-approvals' END AS key, d.id::text AS id, d.updated_at::text AS token, d.updated_at AS occurred_at
      FROM diplomas d
      WHERE ${officer} AND ${schoolScope} AND d.workflow_status = 'REQUESTED'
      UNION ALL
      SELECT 'replacement-drafts', d.id::text, d.updated_at::text, d.updated_at
      FROM diplomas d
      WHERE ${officer} AND ${schoolScope} AND d.supersedes_id IS NOT NULL AND d.workflow_status = 'DRAFT' AND d.status = 'DRAFT'
      UNION ALL
      SELECT CASE WHEN d.supersedes_id IS NULL THEN 'rejected' ELSE 'replacement-rejected' END, d.id::text, d.updated_at::text, d.updated_at
      FROM diplomas d
      WHERE ${officer} AND ${schoolScope} AND d.workflow_status = 'REJECTED'
      UNION ALL
      SELECT 'requests', r.id::text, r.revision::text, r.updated_at
      FROM diploma_change_requests r JOIN diplomas d ON d.id = r.diploma_id
      WHERE ${officer} AND ${schoolScope} AND r.status IN ('PENDING','IN_REVIEW')
      UNION ALL
      SELECT 'import-review', ib.id::text, ib.status::text || ':' || ib.imported_rows::text, ib.created_at
      FROM import_batches ib
      WHERE ${officer} AND ib.institution_id = ${actor.institutionId}::uuid
        AND ib.campus_id = ${actor.campusId}::uuid
        AND ib.status = 'REVIEW_REQUIRED'
      UNION ALL
      SELECT 'blockchain-failed', a.id::text, a.status::text || ':' || COALESCE(e.status::text,'') || ':' || COALESCE(e.attempts::text,''), a.created_at
      FROM blockchain_anchors a JOIN diploma_versions v ON v.id = a.version_id JOIN diplomas d ON d.id = v.diploma_id
      LEFT JOIN outbox_events e ON e.version_id = a.version_id AND e.event_type = a.event_type
      WHERE ${technical} AND ${schoolScope} AND a.event_type IN ('ISSUE','REVOKE')
        AND (a.status = 'FAILED' OR e.status = 'FAILED' OR (e.attempts >= ${OUTBOX_MAX_ATTEMPTS} AND e.status <> 'COMPLETED' AND (e.status = 'PENDING' OR e.locked_until <= ${now})))
      UNION ALL
      SELECT 'blockchain-delayed', a.id::text, a.status::text, a.created_at
      FROM blockchain_anchors a
      JOIN diploma_versions v ON v.id = a.version_id JOIN diplomas d ON d.id = v.diploma_id
      LEFT JOIN outbox_events e ON e.version_id = a.version_id AND e.event_type = a.event_type
      WHERE ${technical} AND ${schoolScope} AND a.event_type IN ('ISSUE','REVOKE')
        AND a.status IN ('QUEUED','SUBMITTED') AND a.created_at <= ${delayedBefore}
        AND (e.id IS NULL OR (e.status <> 'FAILED' AND e.attempts < ${OUTBOX_MAX_ATTEMPTS}))
      UNION ALL
      SELECT 'security-login-failed', al.id::text, al.created_at::text, al.created_at
      FROM audit_logs al
      WHERE ${isAdmin}
        AND al.institution_id = ${actor.institutionId}::uuid
        AND al.result = 'FAILED'
        AND al.action IN ('LOGIN', 'RATE_LIMITED')
        AND al.created_at >= ${last24h}
        AND (
          SELECT count(*) FROM audit_logs al2
          WHERE al2.institution_id = ${actor.institutionId}::uuid
            AND al2.result = 'FAILED'
            AND al2.action IN ('LOGIN', 'RATE_LIMITED')
            AND al2.created_at >= ${last24h}
        ) >= 3
      UNION ALL
      SELECT CASE r.status WHEN 'NEEDS_INFORMATION' THEN 'student-supplement' WHEN 'IN_REVIEW' THEN 'student-review' ELSE 'student-results' END,
        r.id::text, r.revision::text, r.updated_at
      FROM diploma_change_requests r JOIN diplomas d ON d.id = r.diploma_id
      JOIN graduation_records g ON g.id = d.graduation_id
      WHERE ${studentScope} AND (r.status IN ('NEEDS_INFORMATION','IN_REVIEW') OR (r.status IN ('RESOLVED','REJECTED') AND r.updated_at >= ${resultsAfter}))
      UNION ALL
      SELECT CASE WHEN d.supersedes_id IS NULL THEN 'student-diploma-issued' ELSE 'student-replacement-issued' END, e.id::text, e.created_at::text, e.created_at
      FROM diploma_events e JOIN diplomas d ON d.id = e.diploma_id
      JOIN graduation_records g ON g.id = d.graduation_id
      WHERE ${studentDiplomaScope}
        AND d.status = 'ACTIVE'
        AND e.event_type = 'ANCHOR_COMMITTED'
        AND e.metadata->>'action' = 'ISSUE'
        AND e.created_at >= ${resultsAfter}
      UNION ALL
      SELECT 'student-share-viewed', s.id::text, s.last_accessed_at::text, s.last_accessed_at
      FROM diploma_shares s
      WHERE ${actor.role === 'student'} AND s.owner_id = ${actor.id}::uuid
        AND s.revoked_at IS NULL
        AND s.last_accessed_at IS NOT NULL
        AND s.last_accessed_at >= ${new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)}
      UNION ALL
      SELECT 'anomalies-high', ia.id::text, ia.severity || ':' || ia.risk_score::text, ia.last_seen_at
      FROM integrity_alerts ia JOIN diplomas d ON d.id = ia.diploma_id
      WHERE ${technical} AND ${schoolScope} AND ia.resolved_at IS NULL
        AND ia.type <> 'ANOMALY_RISK'
        AND ia.severity IN ('CRITICAL', 'HIGH')
    )
    SELECT key, count(*)::int AS count, md5(string_agg(id || ':' || token, ',' ORDER BY id)) AS version, MAX(occurred_at) AS "latestAt"
    FROM tasks GROUP BY key ORDER BY key
  `;
}
