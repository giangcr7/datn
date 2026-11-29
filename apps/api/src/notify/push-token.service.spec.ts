import { createHash } from 'node:crypto';
import { PushTokenService } from './push-token.service';

describe('push token registration', () => {
  it('stores only the account-owned token record and a deterministic hash', async () => {
    const database = {
      pushDevice: { upsert: jest.fn().mockResolvedValue({ id: 'device-1' }) },
    };
    const service = new PushTokenService(database as any);
    const actor = { id: 'account-1' } as any;
    const token = 'fcm-registration-token-123456789';

    await expect(
      service.register(actor, {
        token: ` ${token} `,
        platform: 'WEB',
        userAgent: 'Chrome',
      }),
    ).resolves.toEqual({ registered: true });

    expect(database.pushDevice.upsert).toHaveBeenCalledWith({
      where: { tokenHash: createHash('sha256').update(token).digest('hex') },
      create: expect.objectContaining({
        accountId: 'account-1',
        token,
        platform: 'WEB',
        userAgent: 'Chrome',
        active: true,
      }),
      update: expect.objectContaining({
        accountId: 'account-1',
        token,
        active: true,
      }),
    });
  });
});
