import { Body, Controller, Delete, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthActor } from '../auth/auth-actor';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RegisterPushTokenDto, RemovePushTokenDto } from './push-token.dto';
import { PushTokenService } from './push-token.service';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class NotifyController {
  constructor(private readonly pushTokens: PushTokenService) {}

  @Post('push-token')
  @Throttle({ medium: { ttl: 60000, limit: 10 } })
  register(
    @Body() body: RegisterPushTokenDto,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.pushTokens.register(req.user, body);
  }

  @Delete('push-token')
  @Throttle({ medium: { ttl: 60000, limit: 20 } })
  remove(
    @Body() body: RemovePushTokenDto,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.pushTokens.remove(req.user, body.token);
  }
}
