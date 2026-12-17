import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IsString, Matches } from 'class-validator';
import type { Request, Response } from 'express';
import type { AuthActor } from '../auth/auth-actor';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { InboxService } from './inbox.service';

export class ReadInboxDto {
  @IsString() @Matches(/^[a-z-]{1,80}$/) key!: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
}
@ApiTags('inbox')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@SkipThrottle()
@Controller('inbox')
export class InboxController {
  constructor(private readonly service: InboxService) {}
  @Get() list(@Req() req: Request & { user: AuthActor }) {
    return this.service.list(req.user);
  }
  @Post('read') read(
    @Body() body: ReadInboxDto,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.service.read(body.key, body.fingerprint, req.user);
  }
  @Post('read-all') readAll(@Req() req: Request & { user: AuthActor }) {
    return this.service.readAll(req.user);
  }
  @Get('stream')
  async stream(
    @Req() req: Request & { user: AuthActor },
    @Res() res: Response,
  ) {
    // Validate actor before opening SSE headers
    const initial = await this.service.list(req.user);
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const signatureOf = (snapshot: typeof initial) =>
      snapshot.items
        .map((item) => `${item.key}:${item.fingerprint}:${item.read ? 1 : 0}`)
        .join('|');

    let closed = false;
    let lastSignature = signatureOf(initial);
    let inFlight = false;

    const sendSnapshot = (payload: typeof initial) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendSnapshot(initial);

    const pollTimer = setInterval(() => {
      if (closed || inFlight) return;
      inFlight = true;
      void this.service
        .list(req.user)
        .then((next) => {
          if (closed) return;
          const nextSig = signatureOf(next);
          if (nextSig !== lastSignature) {
            lastSignature = nextSig;
            sendSnapshot(next);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    }, 3000);

    const heartbeatTimer = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keep-alive\n\n');
      }
    }, 15000);

    req.on('close', () => {
      closed = true;
      clearInterval(pollTimer);
      clearInterval(heartbeatTimer);
    });
  }
}
