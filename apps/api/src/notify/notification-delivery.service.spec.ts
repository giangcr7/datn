import { NotificationDeliveryService } from './notification-delivery.service';

describe('notification delivery worker', () => {
  function fixture(overrides: Record<string, unknown> = {}) {
    const transaction = {
      notificationDelivery: {
        upsert: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      pushDevice: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const database = {
      $queryRaw: jest
        .fn()
        .mockResolvedValue([{ id: 'delivery-1', status: 'PROCESSING' }]),
      notificationDelivery: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'delivery-1',
          channel: 'EMAIL',
          eventType: 'DIPLOMA_ISSUED',
          recipient: 'student@example.test',
          payload: {
            studentName: 'Student',
            mssv: '123',
            certificateNo: 'CERT-1',
            issueDate: '2026-11-29',
            verifyUrl: 'http://localhost:3000/login/student?email=student%40example.test',
          },
          attempts: 1,
          lockToken: 'lock-1',
          lastError: null,
          institutionId: 'institution-1',
          diplomaId: 'diploma-1',
          dedupeKey: 'DIPLOMA_ISSUED:diploma-1',
          ...overrides,
        }),
      },
      pushDevice: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
      ),
    };
    const notify = {
      sendDiplomaIssued: jest.fn().mockResolvedValue(undefined),
      sendOperationalAlertEmail: jest.fn().mockResolvedValue(undefined),
      sendTelegramAlert: jest
        .fn()
        .mockResolvedValue({ sent: true, message: 'ok' }),
      isEmailConfigured: jest.fn().mockReturnValue(true),
      operationalEmail: jest.fn().mockReturnValue('ops@example.test'),
      isTelegramConfigured: jest.fn().mockReturnValue(true),
    };
    const fcm = {
      isConfigured: jest.fn().mockReturnValue(false),
      isInvalidTokenError: jest.fn().mockReturnValue(false),
      send: jest.fn().mockResolvedValue('message-id'),
    };
    return {
      service: new NotificationDeliveryService(
        database as any,
        notify as any,
        fcm as any,
      ),
      database,
      transaction,
      notify,
      fcm,
    };
  }

  it('upserts one student email per committed diploma and skips missing email', async () => {
    const test = fixture();
    await expect(
      test.service.enqueueDiplomaIssued(test.transaction as any, {
        institutionId: 'institution-1',
        diplomaId: 'diploma-1',
        recipient: ' Student@Example.Test ',
        payload: {
          studentName: 'Student',
          mssv: '123',
          certificateNo: 'CERT-1',
          issueDate: null,
          verifyUrl: 'http://localhost/verify',
        },
      }),
    ).resolves.toBe(true);
    expect(test.transaction.notificationDelivery.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dedupeKey: 'DIPLOMA_ISSUED:diploma-1' },
        create: expect.objectContaining({
          channel: 'EMAIL',
          recipient: 'student@example.test',
        }),
      }),
    );

    test.notify.isEmailConfigured.mockReturnValue(false);
    await expect(
      test.service.enqueueDiplomaIssued(test.transaction as any, {
        institutionId: 'institution-1',
        diplomaId: 'diploma-2',
        recipient: null,
        payload: {
          studentName: 'Student',
          mssv: '123',
          certificateNo: 'CERT-2',
          issueDate: null,
          verifyUrl: 'http://localhost/verify',
        },
      }),
    ).resolves.toBe(false);
  });

  it('marks a sent delivery and records an audit entry', async () => {
    const test = fixture();
    await expect(test.service.processOne()).resolves.toBe(true);
    expect(test.notify.sendDiplomaIssued).toHaveBeenCalledWith(
      'student@example.test',
      expect.objectContaining({ certificateNo: 'CERT-1' }),
    );
    expect(
      test.transaction.notificationDelivery.updateMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'SENT' }),
      }),
    );
    expect(test.transaction.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'SEND_NOTIFICATION',
        result: 'SUCCESS',
      }),
    });
  });

  it('queues one FCM delivery for each active student device', async () => {
    const test = fixture();
    test.fcm.isConfigured.mockReturnValue(true);
    test.transaction.pushDevice.findMany.mockResolvedValue([
      { id: 'device-1', tokenHash: 'a'.repeat(64) },
    ]);
    await expect(
      test.service.enqueueDiplomaIssued(test.transaction as any, {
        institutionId: 'institution-1',
        diplomaId: 'diploma-1',
        recipient: null,
        recipientAccountId: 'account-1',
        payload: {
          studentName: 'Student',
          mssv: '123',
          certificateNo: 'CERT-1',
          issueDate: null,
          verifyUrl: 'http://localhost/verify',
        },
      }),
    ).resolves.toBe(true);
    expect(test.transaction.notificationDelivery.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          channel: 'FCM',
          pushDeviceId: 'device-1',
          recipient: null,
        }),
      }),
    );
  });

  it('queues an anchor delay push for active operational devices', async () => {
    const test = fixture();
    test.fcm.isConfigured.mockReturnValue(true);
    test.transaction.pushDevice.findMany.mockResolvedValue([
      { id: 'device-ops', tokenHash: 'b'.repeat(64) },
    ]);
    await expect(
      test.service.enqueueAnchorDelayed(test.transaction as any, {
        institutionId: 'institution-1',
        diplomaId: 'diploma-1',
        anchorId: 'anchor-1',
        pendingMinutes: 20,
        thresholdMinutes: 15,
      }),
    ).resolves.toBe(1);
    expect(test.transaction.notificationDelivery.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          channel: 'FCM',
          eventType: 'ANCHOR_DELAYED',
          pushDeviceId: 'device-ops',
        }),
      }),
    );
  });

  it('dispatches an FCM delivery through the registered device token', async () => {
    const test = fixture({
      channel: 'FCM',
      pushDeviceId: 'device-1',
      payload: {
        title: 'Anchor delay',
        body: 'Pending',
        href: '/explorer',
        key: 'anchor-delayed',
        severity: 'warning',
        fingerprint: 'ANCHOR_DELAYED:anchor-1',
      },
    });
    test.database.pushDevice.findUnique.mockResolvedValue({
      token: 'fcm-token',
      active: true,
    });
    test.fcm.isConfigured.mockReturnValue(true);
    await expect(test.service.processOne()).resolves.toBe(true);
    expect(test.fcm.send).toHaveBeenCalledWith(
      'fcm-token',
      expect.objectContaining({ key: 'anchor-delayed' }),
    );
  });

  it('returns a failed delivery to the queue with a backoff after a send error', async () => {
    const test = fixture();
    test.notify.sendDiplomaIssued.mockRejectedValue(
      new Error('SMTP unavailable'),
    );
    await expect(test.service.processOne()).resolves.toBe(true);
    expect(
      test.transaction.notificationDelivery.updateMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'PENDING',
          lastError: 'SMTP unavailable',
        }),
      }),
    );
    expect(test.transaction.auditLog.create).not.toHaveBeenCalled();
  });

  it('audits a delivery that is marked failed after its final lease expires', async () => {
    const test = fixture();
    test.database.$queryRaw.mockResolvedValue([
      { id: 'delivery-1', status: 'FAILED' },
    ]);
    test.database.notificationDelivery.findUniqueOrThrow.mockResolvedValue({
      id: 'delivery-1',
      channel: 'EMAIL',
      eventType: 'BLOCKCHAIN_RETRY_EXHAUSTED',
      recipient: 'ops@example.test',
      payload: { title: 'Retry exhausted', lines: [] },
      attempts: 8,
      lockToken: null,
      lastError: 'lease expired',
      institutionId: 'institution-1',
      diplomaId: 'diploma-1',
      dedupeKey: 'BLOCKCHAIN_EXHAUSTED:event-1:EMAIL',
    });

    await expect(test.service.processOne()).resolves.toBe(true);
    expect(test.transaction.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'SEND_NOTIFICATION',
        result: 'FAILURE',
        errorMessage: 'lease expired',
      }),
    });
  });
});
