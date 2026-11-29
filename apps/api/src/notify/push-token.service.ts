import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import type { AuthActor } from '../auth/auth-actor';

@Injectable()
export class PushTokenService {
  constructor(private readonly database: DatabaseService) {}

  async register(
    actor: AuthActor,
    input: { token: string; platform?: string; userAgent?: string },
  ) {
    const token = input.token.trim();
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.database.pushDevice.upsert({
      where: { tokenHash },
      create: {
        accountId: actor.id,
        tokenHash,
        token,
        platform: input.platform || 'WEB',
        userAgent: input.userAgent?.slice(0, 500),
        active: true,
        lastSeenAt: new Date(),
      },
      update: {
        accountId: actor.id,
        token,
        platform: input.platform || 'WEB',
        userAgent: input.userAgent?.slice(0, 500),
        active: true,
        lastSeenAt: new Date(),
      },
    });
    return { registered: true };
  }

  async remove(actor: AuthActor, token: string) {
    const tokenHash = createHash('sha256').update(token.trim()).digest('hex');
    await this.database.pushDevice.updateMany({
      where: { accountId: actor.id, tokenHash },
      data: { active: false, lastSeenAt: new Date() },
    });
    return { removed: true };
  }
}
