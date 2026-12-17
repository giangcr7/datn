import { Injectable, Logger, Optional } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import { OUTBOX_MAX_ATTEMPTS } from '../outbox/outbox-policy';
import { FcmService, type FcmPushPayload } from './fcm.service';
import { NotifyService } from './notify.service';
import { NOTIFICATION_MAX_ATTEMPTS } from './notification-delivery-policy';

type TransactionClient = Prisma.TransactionClient;

type DiplomaIssuedPayload = {
  studentName: string;
  mssv: string;
  certificateNo: string;
  issueDate: string | null;
  verifyUrl: string;
  isReplacement?: boolean;
  replacedCertificateNo?: string | null;
  replacementReason?: string | null;
};

type OperationalPayload = {
  title: string;
  lines: string[];
};

type DeliveryRecord = {
  id: string;
  channel: string;
  eventType: string;
  recipient: string | null;
  payload: unknown;
  attempts: number;
  lockToken: string | null;
  lastError: string | null;
  pushDeviceId: string | null;
  institutionId: string | null;
  diplomaId: string | null;
  dedupeKey: string;
};

@Injectable()
export class NotificationDeliveryService {
  private busy = false;
  private readonly logger = new Logger(NotificationDeliveryService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly notify: NotifyService,
    @Optional() private readonly fcm?: FcmService,
  ) {}

  async enqueueDiplomaIssued(
    transaction: TransactionClient,
    input: {
      institutionId: string;
      diplomaId: string;
      recipient: string | null | undefined;
      recipientAccountId?: string | null;
      payload: DiplomaIssuedPayload;
    },
  ) {
    const recipient = input.recipient?.trim().toLowerCase();
    let queued = false;
    if (recipient && this.notify.isEmailConfigured()) {
      await transaction.notificationDelivery.upsert({
        where: { dedupeKey: `DIPLOMA_ISSUED:${input.diplomaId}` },
        create: {
          institutionId: input.institutionId,
          diplomaId: input.diplomaId,
          channel: 'EMAIL',
          recipient,
          eventType: 'DIPLOMA_ISSUED',
          dedupeKey: `DIPLOMA_ISSUED:${input.diplomaId}`,
          payload: input.payload as Prisma.InputJsonValue,
        },
        update: {
          recipient,
          payload: input.payload as Prisma.InputJsonValue,
        },
      });
      queued = true;
    }
    if (this.fcm?.isConfigured() && input.recipientAccountId) {
      const devices = await transaction.pushDevice.findMany({
        where: { accountId: input.recipientAccountId, active: true },
        select: { id: true, tokenHash: true },
      });
      const isRepl = input.payload.isReplacement === true;
      const pushPayload: FcmPushPayload = {
        title: isRepl
          ? 'Đã đính chính và cấp lại văn bằng mới'
          : 'Văn bằng đã phát hành và có thể xác thực',
        body: isRepl
          ? `Văn bằng thay thế ${input.payload.certificateNo}${
              input.payload.replacedCertificateNo
                ? ` (thay cho ${input.payload.replacedCertificateNo})`
                : ''
            } đã có hiệu lực chính thức.`
          : `Văn bằng ${input.payload.certificateNo} đã được ghi nhận trên blockchain.`,
        href: '/student/dashboard',
        key: isRepl ? 'student-replacement-issued' : 'student-diploma-issued',
        severity: 'info',
        fingerprint: `DIPLOMA_ISSUED:${input.diplomaId}`,
      };
      for (const device of devices) {
        await transaction.notificationDelivery.upsert({
          where: {
            dedupeKey: `DIPLOMA_ISSUED:${input.diplomaId}:FCM:${device.tokenHash}`,
          },
          create: {
            institutionId: input.institutionId,
            diplomaId: input.diplomaId,
            pushDeviceId: device.id,
            channel: 'FCM',
            eventType: 'DIPLOMA_ISSUED',
            recipient: null,
            dedupeKey: `DIPLOMA_ISSUED:${input.diplomaId}:FCM:${device.tokenHash}`,
            payload: pushPayload as Prisma.InputJsonValue,
          },
          update: {
            recipient: null,
            payload: pushPayload as Prisma.InputJsonValue,
          },
        });
        queued = true;
      }
    }
    return queued;
  }

  async enqueueBlockchainFailure(
    transaction: TransactionClient,
    input: {
      institutionId: string;
      diplomaId: string;
      outboxId: string;
      attempts: number;
      error: string;
      exhausted?: boolean;
    },
  ) {
    const exhausted = input.exhausted === true;
    const payload: OperationalPayload = {
      title: exhausted
        ? 'Blockchain synchronization exhausted all retries'
        : 'Blockchain synchronization failed; retry queued',
      lines: [
        `Diploma: ${input.diplomaId}`,
        `Outbox: ${input.outboxId}`,
        `Attempts: ${input.attempts}/${OUTBOX_MAX_ATTEMPTS}`,
        `Error: ${input.error.slice(0, 500)}`,
      ],
    };
    const baseKey = `BLOCKCHAIN_${exhausted ? 'EXHAUSTED' : 'FAILED'}:${input.outboxId}`;
    const eventType = exhausted
      ? 'BLOCKCHAIN_RETRY_EXHAUSTED'
      : 'BLOCKCHAIN_FAILURE';
    let queued = 0;

    if (this.notify.isEmailConfigured()) {
      await transaction.notificationDelivery.upsert({
        where: { dedupeKey: `${baseKey}:EMAIL` },
        create: {
          institutionId: input.institutionId,
          diplomaId: input.diplomaId,
          channel: 'EMAIL',
          eventType,
          recipient: this.notify.operationalEmail(),
          dedupeKey: `${baseKey}:EMAIL`,
          payload,
        },
        update: { payload, recipient: this.notify.operationalEmail() },
      });
      queued++;
    }

    if (this.notify.isTelegramConfigured()) {
      await transaction.notificationDelivery.upsert({
        where: { dedupeKey: `${baseKey}:TELEGRAM` },
        create: {
          institutionId: input.institutionId,
          diplomaId: input.diplomaId,
          channel: 'TELEGRAM',
          eventType,
          dedupeKey: `${baseKey}:TELEGRAM`,
          payload,
        },
        update: { payload },
      });
      queued++;
    }

    if (this.fcm?.isConfigured()) {
      const devices = await transaction.pushDevice.findMany({
        where: {
          active: true,
          account: {
            memberships: {
              some: {
                active: true,
                role: { in: ['ADMIN', 'UNIVERSITY'] },
                campus: { institutionId: input.institutionId, active: true },
              },
            },
          },
        },
        select: { id: true, tokenHash: true },
      });
      const pushPayload: FcmPushPayload = {
        title: exhausted
          ? 'Blockchain hết lượt retry'
          : 'Blockchain gặp lỗi, đã xếp hàng retry',
        body: payload.lines.join(' · '),
        href: '/explorer',
        key: exhausted ? 'blockchain-failed' : 'blockchain-delayed',
        severity: exhausted ? 'error' : 'warning',
        fingerprint: `${baseKey}:FCM`,
      };
      for (const device of devices) {
        const dedupeKey = `${baseKey}:FCM:${device.tokenHash}`;
        await transaction.notificationDelivery.upsert({
          where: { dedupeKey },
          create: {
            institutionId: input.institutionId,
            diplomaId: input.diplomaId,
            pushDeviceId: device.id,
            channel: 'FCM',
            eventType,
            recipient: null,
            dedupeKey,
            payload: pushPayload as Prisma.InputJsonValue,
          },
          update: {
            recipient: null,
            payload: pushPayload as Prisma.InputJsonValue,
          },
        });
        queued++;
      }
    }

    return queued;
  }

  async enqueueAnchorDelayed(
    transaction: TransactionClient,
    input: {
      institutionId: string;
      diplomaId: string;
      anchorId: string;
      pendingMinutes: number;
      thresholdMinutes: number;
    },
  ) {
    if (!this.fcm?.isConfigured()) return 0;
    const devices = await transaction.pushDevice.findMany({
      where: {
        active: true,
        account: {
          memberships: {
            some: {
              active: true,
              role: { in: ['ADMIN', 'UNIVERSITY'] },
              campus: { institutionId: input.institutionId, active: true },
            },
          },
        },
      },
      select: { id: true, tokenHash: true },
    });
    const payload: FcmPushPayload = {
      title: 'Anchor blockchain chờ xử lý',
      body: `Anchor của văn bằng đang chờ ${input.pendingMinutes} phút (ngưỡng ${input.thresholdMinutes} phút).`,
      href: '/explorer',
      key: 'anchor-delayed',
      severity: input.thresholdMinutes >= 1440 ? 'error' : 'warning',
      fingerprint: `ANCHOR_DELAYED:${input.anchorId}:${input.thresholdMinutes}`,
    };
    let queued = 0;
    for (const device of devices) {
      const dedupeKey = `ANCHOR_DELAYED:${input.anchorId}:${input.thresholdMinutes}:FCM:${device.tokenHash}`;
      await transaction.notificationDelivery.upsert({
        where: { dedupeKey },
        create: {
          institutionId: input.institutionId,
          diplomaId: input.diplomaId,
          pushDeviceId: device.id,
          channel: 'FCM',
          eventType: 'ANCHOR_DELAYED',
          recipient: null,
          dedupeKey,
          payload: payload as Prisma.InputJsonValue,
        },
        update: { recipient: null, payload: payload as Prisma.InputJsonValue },
      });
      queued++;
    }
    return queued;
  }

  @Interval(5000)
  async tick() {
    if (this.busy || process.env.NOTIFICATIONS_ENABLED === 'false') return;
    this.busy = true;
    try {
      for (let count = 0; count < 20; count++) {
        if (!(await this.processOne())) break;
      }
    } catch (error) {
      this.logger.error(
        `Notification worker database error: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      this.busy = false;
    }
  }

  async processOne() {
    const lockToken = randomUUID();
    const claimed = await this.database.$queryRaw<
      { id: string; status: string }[]
    >`
      WITH candidate AS (
        SELECT id
        FROM notification_deliveries
        WHERE ((status = 'PENDING' AND available_at <= now())
          OR (status = 'PROCESSING' AND locked_until < now()))
        ORDER BY created_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      ), claimed AS (
        UPDATE notification_deliveries delivery
        SET status = CASE WHEN attempts >= ${NOTIFICATION_MAX_ATTEMPTS}
              THEN 'FAILED' ELSE 'PROCESSING' END,
            attempts = CASE WHEN attempts >= ${NOTIFICATION_MAX_ATTEMPTS}
              THEN attempts ELSE attempts + 1 END,
            locked_until = CASE WHEN attempts >= ${NOTIFICATION_MAX_ATTEMPTS}
              THEN NULL ELSE now() + interval '5 minutes' END,
            lock_token = CASE WHEN attempts >= ${NOTIFICATION_MAX_ATTEMPTS}
              THEN NULL ELSE ${lockToken}::uuid END,
            last_error = CASE WHEN attempts >= ${NOTIFICATION_MAX_ATTEMPTS}
              THEN 'Notification lease expired after the final allowed attempt; previous error: '
                || COALESCE(last_error, 'none') ELSE last_error END
        WHERE delivery.id IN (SELECT id FROM candidate)
        RETURNING id, status
      )
      SELECT id, status FROM claimed
    `;
    if (!claimed[0]) return false;
    if (claimed[0].status === 'FAILED') {
      const delivery =
        (await this.database.notificationDelivery.findUniqueOrThrow({
          where: { id: claimed[0].id },
        })) as DeliveryRecord;
      await this.database.$transaction(async (transaction) => {
        await transaction.auditLog.create({
          data: {
            actorEmail: 'system',
            institutionId: delivery.institutionId,
            action: 'SEND_NOTIFICATION',
            target: delivery.diplomaId || delivery.dedupeKey,
            result: 'FAILURE',
            errorMessage:
              delivery.lastError ||
              'Notification lease expired after the final allowed attempt',
            metadata: {
              deliveryId: delivery.id,
              channel: delivery.channel,
              eventType: delivery.eventType,
              attempts: delivery.attempts,
            },
          },
        });
      });
      return true;
    }

    const delivery =
      (await this.database.notificationDelivery.findUniqueOrThrow({
        where: { id: claimed[0].id },
      })) as DeliveryRecord;

    try {
      await this.dispatch(delivery);
      await this.database.$transaction(async (transaction) => {
        const changed = await transaction.notificationDelivery.updateMany({
          where: {
            id: delivery.id,
            lockToken,
            status: 'PROCESSING',
          },
          data: {
            status: 'SENT',
            sentAt: new Date(),
            lockedUntil: null,
            lockToken: null,
            lastError: null,
          },
        });
        if (!changed.count) return;
        await transaction.auditLog.create({
          data: {
            actorEmail: 'system',
            institutionId: delivery.institutionId,
            action: 'SEND_NOTIFICATION',
            target: delivery.diplomaId || delivery.dedupeKey,
            result: 'SUCCESS',
            metadata: {
              deliveryId: delivery.id,
              channel: delivery.channel,
              eventType: delivery.eventType,
              attempts: delivery.attempts,
            },
          },
        });
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message.slice(0, 1500)
          : 'Unknown notification error';
      await this.database.$transaction(async (transaction) => {
        const exhausted = delivery.attempts >= NOTIFICATION_MAX_ATTEMPTS;
        const changed = await transaction.notificationDelivery.updateMany({
          where: {
            id: delivery.id,
            lockToken,
            status: 'PROCESSING',
          },
          data: {
            status: exhausted ? 'FAILED' : 'PENDING',
            availableAt: new Date(
              Date.now() +
                Math.min(3600000, 10000 * 2 ** Math.min(delivery.attempts, 10)),
            ),
            lockedUntil: null,
            lockToken: null,
            lastError: message,
          },
        });
        if (
          delivery.channel === 'FCM' &&
          this.fcm?.isInvalidTokenError(error) &&
          delivery.pushDeviceId
        ) {
          await transaction.pushDevice.updateMany({
            where: { id: delivery.pushDeviceId },
            data: { active: false, lastSeenAt: new Date() },
          });
        }
        if (changed.count && exhausted)
          await transaction.auditLog.create({
            data: {
              actorEmail: 'system',
              institutionId: delivery.institutionId,
              action: 'SEND_NOTIFICATION',
              target: delivery.diplomaId || delivery.dedupeKey,
              result: 'FAILURE',
              errorMessage: message,
              metadata: {
                deliveryId: delivery.id,
                channel: delivery.channel,
                eventType: delivery.eventType,
                attempts: delivery.attempts,
              },
            },
          });
      });
      this.logger.warn(`Notification delivery failed: ${message}`);
    }
    return true;
  }

  private async dispatch(delivery: DeliveryRecord) {
    if (delivery.channel === 'EMAIL') {
      if (!delivery.recipient)
        throw new Error('Missing notification email recipient');
      if (delivery.eventType === 'DIPLOMA_ISSUED')
        return this.notify.sendDiplomaIssued(
          delivery.recipient,
          delivery.payload as DiplomaIssuedPayload,
        );
      const payload = delivery.payload as OperationalPayload;
      return this.notify.sendOperationalAlertEmail(
        delivery.recipient,
        payload.title,
        payload.lines,
      );
    }
    if (delivery.channel === 'TELEGRAM') {
      const payload = delivery.payload as OperationalPayload;
      const result = await this.notify.sendTelegramAlert(
        payload.title,
        payload.lines,
        { strict: true },
      );
      if (!result.sent) throw new Error(result.message);
      return result;
    }
    if (delivery.channel === 'FCM') {
      if (!delivery.pushDeviceId) throw new Error('Missing FCM push device');
      const device = await this.database.pushDevice.findUnique({
        where: { id: delivery.pushDeviceId },
        select: { token: true, active: true },
      });
      if (!device?.active) throw new Error('FCM push device is inactive');
      if (!this.fcm) throw new Error('FCM service is unavailable');
      return this.fcm.send(device.token, delivery.payload as FcmPushPayload);
    }
    throw new Error(`Unsupported notification channel: ${delivery.channel}`);
  }
}
