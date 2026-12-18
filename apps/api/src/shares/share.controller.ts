import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreateDiplomaShareDto } from '../common/dto/create-diploma-share.dto';
import { VerifyDiplomaShareDto } from '../common/dto/verify-diploma-share.dto';
import { ShareService } from './share.service';

@ApiTags('shares')
@Controller('shares')
export class ShareController {
  constructor(private readonly shareService: ShareService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  @ApiBearerAuth()
  listMine(@Req() req: Request) {
    return this.shareService.listMine((req as any).user);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  @ApiBearerAuth()
  @Throttle({ medium: { ttl: 60000, limit: 10 } })
  create(@Body() body: CreateDiplomaShareDto, @Req() req: Request) {
    const recipients = body.recipientEmails?.length
      ? body.recipientEmails
      : body.recipientEmail
        ? [body.recipientEmail]
        : [];
    return this.shareService.create(
      body.diplomaId,
      recipients,
      body.expiresInHours,
      (req as any).user,
      req.ip,
    );
  }

  @Post('verify')
  @Throttle({ medium: { ttl: 60000, limit: 30 } })
  verify(@Body() body: VerifyDiplomaShareDto) {
    return this.shareService.verify(body.token);
  }

  @Get('pdf')
  @Throttle({ medium: { ttl: 60000, limit: 30 } })
  async downloadPdf(
    @Query('token') token: string | undefined,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer, certificateNo } = await this.shareService.downloadSharedPdf(
      token || '',
    );
    const safeCode = certificateNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    const disposition =
      inline === '1' || inline === 'true' ? 'inline' : 'attachment';
    res.set({
      'Content-Type': 'application/pdf',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${disposition}; filename="VanBang_${safeCode}_signed.pdf"`,
    });
    res.send(buffer);
  }

  @Post('verify-bulk')
  @Throttle({ medium: { ttl: 60000, limit: 10 } })
  verifyBulk(@Body() body: { tokens?: string[] }) {
    if (!Array.isArray(body?.tokens) || body.tokens.length === 0) {
      throw new BadRequestException(
        'Vui lòng cung cấp danh sách liên kết hoặc mã chia sẻ (1–50 mục)',
      );
    }
    return this.shareService.verifyBulk(body.tokens);
  }

  @Post(':id/revoke')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('student')
  @ApiBearerAuth()
  @Throttle({ short: { ttl: 60000, limit: 20 } })
  revoke(@Param('id') id: string, @Req() req: Request) {
    return this.shareService.revoke(id, (req as any).user);
  }
}
