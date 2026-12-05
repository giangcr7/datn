import { Injectable, Optional } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { NotifyService } from '../notify/notify.service';
import { RateLimitBurstMonitor } from './rate-limit-burst.monitor';

@Injectable()
export class AuditThrottlerGuard extends ThrottlerGuard {
  private readonly burstMonitor = new RateLimitBurstMonitor();

  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly audit: AuditService,
    @Optional() private readonly notify?: NotifyService,
  ) {
    super(options, storage, reflector);
  }

  protected async throwThrottlingException(
    context: import('@nestjs/common').ExecutionContext,
    detail: ThrottlerLimitDetail,
  ) {
    const request = context.switchToHttp().getRequest<
      Request & {
        body?: Record<string, unknown>;
      }
    >();
    const email = request.body?.email;
    const normalizedEmail =
      typeof email === 'string' && email.trim() ? email.trim() : 'unknown';
    const institutionId =
      typeof email === 'string'
        ? await this.audit.institutionIdForEmail(email)
        : undefined;
    const route = request.originalUrl || request.url;
    await this.audit.log({
      institutionId,
      userEmail: normalizedEmail,
      action: 'RATE_LIMITED',
      result: 'FAILED',
      target: route,
      ip: request.ip,
      userAgent: request.get('user-agent'),
      errorMessage: 'Request bị chặn do vượt giới hạn tần suất',
      metadata: {
        method: request.method,
        route,
        throttler: 'request',
        limit: detail.limit,
        ttlSeconds: Math.ceil(detail.ttl / 1000),
        retryAfterSeconds: detail.timeToBlockExpire
          ? Math.ceil(detail.timeToBlockExpire / 1000)
          : null,
      },
    });

    const burstKey = `${request.ip || 'unknown-ip'}::${normalizedEmail}`;
    const burst = this.burstMonitor.record(burstKey);
    if (burst.escalated) {
      await this.audit.log({
        institutionId,
        userEmail: normalizedEmail,
        action: 'SECURITY_RATE_LIMIT_BURST',
        result: 'FAILED',
        target: route,
        ip: request.ip,
        userAgent: request.get('user-agent'),
        errorMessage: `Phát hiện đột biến lưu lượng bị chặn 429 (${burst.count} lần trong ${Math.ceil(burst.windowSeconds / 60)} phút)`,
        metadata: {
          severity: 'HIGH',
          burstCount: burst.count,
          threshold: burst.threshold,
          windowSeconds: burst.windowSeconds,
          method: request.method,
          route,
        },
      });
      if (this.notify?.isTelegramConfigured()) {
        void this.notify.sendTelegramAlert(
          'Cảnh báo bảo mật: Đột biến lưu lượng (Rate Limit Burst)',
          [
            `IP nguồn: ${request.ip || 'không xác định'}`,
            `Tài khoản/Email: ${normalizedEmail}`,
            `Đường dẫn: ${request.method} ${route}`,
            `Số lần bị chặn HTTP 429: ${burst.count} lần (ngưỡng ${burst.threshold} trong ${Math.ceil(burst.windowSeconds / 60)} phút)`,
            'Hệ thống đã tự động chặn bằng HTTP 429 và ghi nhận vào AuditLog.',
          ],
        );
      }
    }

    return super.throwThrottlingException(context, detail);
  }
}
