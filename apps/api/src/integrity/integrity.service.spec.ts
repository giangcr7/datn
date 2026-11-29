import { IntegrityService } from './integrity.service';

describe('integrity anchor SLA scan', () => {
  it('creates a warning for anchors pending over 15 minutes', async () => {
    const now = Date.now();
    const database = {
      blockchainAnchor: {
        findMany: jest.fn().mockResolvedValue([
          {
            createdAt: new Date(now - 20 * 60 * 1000),
            version: {
              diploma: {
                id: 'diploma-1',
                status: 'APPROVED',
                workflowStatus: 'APPROVED',
                approvedAt: new Date(now - 20 * 60 * 1000),
              },
            },
          },
        ]),
      },
      integrityAlert: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'alert-1' }),
        update: jest.fn(),
      },
    };
    const service = new IntegrityService(
      database as any,
      { enabled: true } as any,
    );

    await service.runAnchorSlaCheck();

    expect(database.integrityAlert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        diplomaId: 'diploma-1',
        type: 'ANCHOR_NOT_COMMITTED',
      }),
    });
  });

  it('keeps the existing 24-hour escalation for very old pending anchors', async () => {
    const now = Date.now();
    const database = {
      blockchainAnchor: {
        findMany: jest.fn().mockResolvedValue([
          {
            createdAt: new Date(now - 25 * 60 * 60 * 1000),
            version: {
              diploma: {
                id: 'diploma-2',
                status: 'APPROVED',
                workflowStatus: 'APPROVED',
                approvedAt: new Date(now - 25 * 60 * 60 * 1000),
              },
            },
          },
        ]),
      },
      integrityAlert: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'alert-2' }),
        update: jest.fn(),
      },
    };
    const service = new IntegrityService(
      database as any,
      { enabled: true } as any,
    );

    await service.runAnchorSlaCheck();

    expect(database.integrityAlert.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        diplomaId: 'diploma-2',
        type: 'ANCHOR_PENDING_TOO_LONG',
      }),
    });
  });

  it('does not query anchors while Fabric is disabled', async () => {
    const database = {
      blockchainAnchor: { findMany: jest.fn() },
      integrityAlert: { findFirst: jest.fn(), create: jest.fn() },
    };
    const service = new IntegrityService(
      database as any,
      { enabled: false } as any,
    );

    await service.runAnchorSlaCheck();

    expect(database.blockchainAnchor.findMany).not.toHaveBeenCalled();
  });
});
