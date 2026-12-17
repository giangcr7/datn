import { Injectable, Logger, Optional } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { replacementData } from '../database/replacement-data';
import { FabricService } from '../fabric/fabric.service';
import { NotificationDeliveryService } from '../notify/notification-delivery.service';
import { OUTBOX_MAX_ATTEMPTS } from './outbox-policy';

@Injectable()
export class OutboxService {
  private busy = false;
  private wakeRequested = false;
  private readonly logger = new Logger(OutboxService.name);
  constructor(
    private readonly database: DatabaseService,
    private readonly fabric: FabricService,
    @Optional() private readonly notifications?: NotificationDeliveryService,
  ) {}
  private batchSize() {
    const raw = Number(process.env.OUTBOX_BATCH_SIZE || 50);
    if (!Number.isFinite(raw) || raw < 1) return 50;
    return Math.min(Math.floor(raw), 200);
  }

  private concurrency() {
    const raw = Number(process.env.OUTBOX_CONCURRENCY || 10);
    if (!Number.isFinite(raw) || raw < 1) return 10;
    return Math.min(Math.floor(raw), 20);
  }

  trigger() {
    if (!this.fabric.enabled || process.env.OUTBOX_ENABLED === 'false') return;
    setImmediate(() => {
      void this.tick();
    });
  }

  @Interval(3000)
  async tick() {
    if (!this.fabric.enabled || process.env.OUTBOX_ENABLED === 'false') return;
    if (this.busy) {
      this.wakeRequested = true;
      return;
    }
    this.busy = true;
    try {
      const limit = this.batchSize();
      const workers = this.concurrency();
      let passes = 0;
      do {
        this.wakeRequested = false;
        let claimedInPass = 0;
        let attemptsInPass = 0;
        if (workers <= 1) {
          for (let count = 0; count < limit; count++) {
            if (!(await this.processOne())) break;
            claimedInPass++;
          }
        } else {
          const runWorker = async () => {
            while (attemptsInPass < limit) {
              attemptsInPass++;
              const claimed = await this.processOne();
              if (!claimed) break;
              claimedInPass++;
            }
          };
          await Promise.all(Array.from({ length: workers }, () => runWorker()));
        }
        passes++;
        if (claimedInPass === 0 && !this.wakeRequested) break;
      } while (passes < 50);
    } catch {
      this.logger.error('Outbox worker không truy cập được database');
    } finally {
      this.busy = false;
      if (this.wakeRequested) {
        this.wakeRequested = false;
        this.trigger();
      }
    }
  }
  async processOne() {
    const lockToken = randomUUID();
    const claimed = await this.database.$queryRaw<
      {
        id: string;
        status: string;
        versionId: string;
        eventType: string;
        lastError: string | null;
      }[]
    >`
      WITH candidate AS (
        SELECT candidate_event.id FROM outbox_events candidate_event
        WHERE ((candidate_event.status = 'PENDING' AND candidate_event.available_at <= now()) OR (candidate_event.status = 'PROCESSING' AND candidate_event.locked_until < now()))
          AND (candidate_event.event_type <> 'REVOKE' OR EXISTS (SELECT 1 FROM blockchain_anchors issue_anchor
            WHERE issue_anchor.version_id = candidate_event.version_id AND issue_anchor.event_type = 'ISSUE' AND issue_anchor.status = 'COMMITTED'))
          AND (candidate_event.event_type <> 'ISSUE' OR NOT EXISTS (
            SELECT 1 FROM diploma_versions candidate_version JOIN diplomas replacement ON replacement.id = candidate_version.diploma_id
            WHERE candidate_version.id = candidate_event.version_id AND replacement.supersedes_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM diploma_versions previous_version
                JOIN outbox_events revoke_event ON revoke_event.version_id = previous_version.id
                JOIN blockchain_anchors revoke_anchor ON revoke_anchor.version_id = previous_version.id AND revoke_anchor.event_type = 'REVOKE'
                WHERE previous_version.diploma_id = replacement.supersedes_id
                  AND previous_version.version = (replacement.replacement_data->>'previousVersion')::integer
                  AND revoke_event.event_type = 'REVOKE' AND revoke_event.status = 'COMPLETED' AND revoke_anchor.status = 'COMMITTED')
          ))
        ORDER BY candidate_event.created_at FOR UPDATE OF candidate_event SKIP LOCKED LIMIT 1
      ), claimed AS (
        UPDATE outbox_events SET
          status = (CASE WHEN attempts >= ${OUTBOX_MAX_ATTEMPTS} THEN 'FAILED' ELSE 'PROCESSING' END)::"OutboxStatus",
          attempts = CASE WHEN attempts >= ${OUTBOX_MAX_ATTEMPTS} THEN attempts ELSE attempts + 1 END,
          locked_until = CASE WHEN attempts >= ${OUTBOX_MAX_ATTEMPTS} THEN NULL ELSE now() + interval '5 minutes' END,
          lock_token = CASE WHEN attempts >= ${OUTBOX_MAX_ATTEMPTS} THEN NULL ELSE ${lockToken}::uuid END,
          last_error = CASE WHEN attempts >= ${OUTBOX_MAX_ATTEMPTS}
            THEN 'Worker lease expired after the final allowed attempt; commit status unknown. Previous error: ' || COALESCE(last_error, 'none') ELSE last_error END
        WHERE id IN (SELECT id FROM candidate) RETURNING id, version_id, event_type, status, last_error
      ), exhausted_anchors AS (
        UPDATE blockchain_anchors anchor SET status = 'FAILED', last_error = claimed.last_error
        FROM claimed WHERE claimed.status = 'FAILED' AND anchor.version_id = claimed.version_id
          AND anchor.event_type = claimed.event_type AND anchor.status <> 'COMMITTED'
        RETURNING anchor.id
      ) SELECT id, status, version_id AS "versionId", event_type AS "eventType", last_error AS "lastError" FROM claimed
    `;
    if (!claimed[0]) return false;
    if (claimed[0].status === 'FAILED') {
      await this.enqueueFailureAlert(
        claimed[0].id,
        claimed[0].lastError || 'Retry exhausted',
        true,
      );
      return true;
    }
    const event = await this.database.outboxEvent.findUniqueOrThrow({
      where: { id: claimed[0].id },
      include: {
        version: {
          include: {
            diploma: {
              select: {
                id: true,
                supersedesId: true,
                replacementData: true,
                supersedes: { select: { certificateNo: true } },
                institutionId: true,
                certificateNo: true,
                issuedOn: true,
                graduation: {
                  select: {
                    student: {
                      select: {
                        fullName: true,
                        studentCode: true,
                        contactEmail: true,
                        account: { select: { id: true, email: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    const payload = event.payload as {
      uuid: string;
      version: number;
      payloadHash: string;
      schemaVersion?: string;
      issuerMspId: string;
      reasonHash?: string;
    };
    try {
      const response = await this.fabric.executeForMsp(
        payload.issuerMspId,
        'submit',
        event.eventType === 'ISSUE' ? 'AnchorDiploma' : 'RevokeDiplomaAnchor',
        payload.uuid,
        String(payload.version),
        ...(event.eventType === 'ISSUE'
          ? [payload.schemaVersion!, payload.payloadHash, payload.issuerMspId]
          : [payload.reasonHash!]),
      );
      if (!response.payload) throw new Error('Fabric không trả payload');
      const result = JSON.parse(response.payload) as {
        success?: boolean;
        txId?: string;
        hash?: string;
        idempotent?: boolean;
      };
      if (
        result?.success !== true ||
        typeof result.txId !== 'string' ||
        !result.txId ||
        (event.eventType === 'ISSUE' &&
          result.hash !== event.version.payloadHash)
      )
        throw new Error('Fabric response does not match outbox');
      await this.database.$transaction(async (transaction) => {
        const locked = await transaction.outboxEvent.updateMany({
          where: { id: event.id, lockToken, status: 'PROCESSING' },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
            lockedUntil: null,
            lockToken: null,
            lastError: null,
          },
        });
        if (!locked.count) return;
        const anchor = await transaction.blockchainAnchor.update({
          where: {
            versionId_eventType: {
              versionId: event.versionId,
              eventType: event.eventType,
            },
          },
          data: {
            status: 'COMMITTED',
            transactionId: result.txId,
            blockNumber:
              result.idempotent === true || !response.blockNumber
                ? null
                : BigInt(response.blockNumber),
            committedAt: new Date(),
            lastError: null,
          },
        });
        await transaction.diplomaEvent.create({
          data: {
            diplomaId: event.version.diplomaId,
            eventType: 'ANCHOR_COMMITTED',
            metadata: {
              anchorId: anchor.id,
              transactionId: result.txId,
              action: event.eventType,
            },
          },
        });
        if (event.eventType === 'REVOKE') {
          this.wakeRequested = true;
        }
        if (
          event.eventType === 'ISSUE' &&
          event.version.diploma.supersedesId &&
          transaction.diplomaChangeRequest
        ) {
          const openRequest = await transaction.diplomaChangeRequest.findFirst({
            where: {
              diplomaId: event.version.diploma.supersedesId,
              status: { in: ['PENDING', 'IN_REVIEW'] },
            },
            orderBy: { updatedAt: 'desc' },
          });
          if (openRequest) {
            const resolvedReq = await transaction.diplomaChangeRequest.update({
              where: { id: openRequest.id },
              data: {
                status: 'RESOLVED',
                resolvedDiplomaId: event.version.diploma.id,
                revision: { increment: 1 },
              },
            });
            await transaction.diplomaChangeRequestEvent.create({
              data: {
                requestId: resolvedReq.id,
                actorId: event.version.createdById || openRequest.requesterId,
                revision: resolvedReq.revision,
                status: 'RESOLVED',
                note: `Đã ký số và phát hành chính thức văn bằng thay thế số hiệu ${event.version.diploma.certificateNo} trên sổ cái.`,
              },
            });
          }
        }
        if (event.eventType === 'ISSUE' && this.notifications) {
          const student = event.version.diploma.graduation.student;
          const repl = replacementData(event.version.diploma.replacementData);
          const effectiveStudentName =
            repl?.fullName?.trim() || student.fullName;
          const isReplacement = Boolean(event.version.diploma.supersedesId);
          const replacedCertificateNo =
            event.version.diploma.supersedes?.certificateNo || null;
          const recipient = student.account?.email || student.contactEmail;
          const portalUrl = new URL(
            '/login/student',
            (process.env.WEB_URL || 'http://localhost:3000').replace(/\/$/, ''),
          );
          if (recipient?.trim()) {
            portalUrl.searchParams.set('email', recipient.trim().toLowerCase());
          }
          const queued = this.notifications
            ? await this.notifications.enqueueDiplomaIssued(transaction, {
                institutionId: event.version.diploma.institutionId,
                diplomaId: event.version.diploma.id,
                recipient,
                recipientAccountId: student.account?.id,
                payload: {
                  studentName: effectiveStudentName,
                  mssv: student.studentCode,
                  certificateNo: event.version.diploma.certificateNo,
                  issueDate:
                    event.version.diploma.issuedOn
                      ?.toISOString()
                      .slice(0, 10) || null,
                  verifyUrl: portalUrl.toString(),
                  ...(isReplacement
                    ? {
                        isReplacement: true,
                        replacedCertificateNo,
                        replacementReason: repl?.reason?.trim() || null,
                      }
                    : {}),
                },
              })
            : false;
          if (queued)
            await transaction.auditLog.create({
              data: {
                actorEmail: 'system',
                institutionId: event.version.diploma.institutionId,
                action: 'QUEUE_NOTIFICATION',
                target: event.version.diploma.id,
                result: 'SUCCESS',
                metadata: {
                  eventType: 'DIPLOMA_ISSUED',
                  channel: 'EMAIL',
                  outboxId: event.id,
                },
              },
            });
        }
        await transaction.auditLog.create({
          data: {
            actorEmail: 'system',
            institutionId: event.version.diploma.institutionId,
            action: 'COMMIT_BLOCKCHAIN',
            target: event.version.diplomaId,
            result: 'SUCCESS',
            metadata: {
              anchorId: anchor.id,
              outboxId: event.id,
              eventType: event.eventType,
              version: event.version.version,
              transactionId: result.txId,
              blockNumber:
                result.idempotent === true || !response.blockNumber
                  ? null
                  : Number(response.blockNumber),
            },
          },
        });
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message.slice(0, 1500)
          : 'Unknown blockchain error';
      const notifications = this.notifications;
      await this.database.$transaction(async (transaction) => {
        const changed = await transaction.outboxEvent.updateMany({
          where: { id: event.id, lockToken, status: 'PROCESSING' },
          data: {
            status:
              event.attempts >= OUTBOX_MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
            availableAt: new Date(
              Date.now() +
                Math.min(3600000, 10000 * 2 ** Math.min(event.attempts, 10)),
            ),
            lockedUntil: null,
            lockToken: null,
            lastError: message,
          },
        });
        if (changed.count) {
          await transaction.blockchainAnchor.update({
            where: {
              versionId_eventType: {
                versionId: event.versionId,
                eventType: event.eventType,
              },
            },
            data: { status: 'FAILED', lastError: message },
          });
          if (event.attempts === 1 || event.attempts >= OUTBOX_MAX_ATTEMPTS) {
            const queued = notifications
              ? await notifications.enqueueBlockchainFailure(transaction, {
                  institutionId: event.version.diploma.institutionId,
                  diplomaId: event.version.diploma.id,
                  outboxId: event.id,
                  attempts: event.attempts,
                  error: message,
                  exhausted: event.attempts >= OUTBOX_MAX_ATTEMPTS,
                })
              : 0;
            if (queued)
              await transaction.auditLog.create({
                data: {
                  actorEmail: 'system',
                  institutionId: event.version.diploma.institutionId,
                  action: 'QUEUE_NOTIFICATION',
                  target: event.version.diploma.id,
                  result: 'SUCCESS',
                  metadata: {
                    eventType:
                      event.attempts >= OUTBOX_MAX_ATTEMPTS
                        ? 'BLOCKCHAIN_RETRY_EXHAUSTED'
                        : 'BLOCKCHAIN_FAILURE',
                    channels: queued,
                    outboxId: event.id,
                  },
                },
              });
          }
        }
      });
      this.logger.warn(
        'Anchor chưa đồng bộ; đã lưu retry/dead-letter vào outbox',
      );
    }
    return true;
  }

  private async enqueueFailureAlert(
    outboxId: string,
    error: string,
    exhausted = false,
  ) {
    const notifications = this.notifications;
    if (!notifications) return;
    const event = await this.database.outboxEvent.findUnique({
      where: { id: outboxId },
      include: {
        version: {
          include: {
            diploma: { select: { id: true, institutionId: true } },
          },
        },
      },
    });
    if (!event) return;
    await this.database.$transaction(async (transaction) => {
      const queued = await notifications.enqueueBlockchainFailure(transaction, {
        institutionId: event.version.diploma.institutionId,
        diplomaId: event.version.diploma.id,
        outboxId: event.id,
        attempts: event.attempts,
        error,
        exhausted,
      });
      if (queued)
        await transaction.auditLog.create({
          data: {
            actorEmail: 'system',
            institutionId: event.version.diploma.institutionId,
            action: 'QUEUE_NOTIFICATION',
            target: event.version.diploma.id,
            result: 'SUCCESS',
            metadata: {
              eventType: exhausted
                ? 'BLOCKCHAIN_RETRY_EXHAUSTED'
                : 'BLOCKCHAIN_FAILURE',
              channels: queued,
              outboxId: event.id,
            },
          },
        });
    });
  }
}
