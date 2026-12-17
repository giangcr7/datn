import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { AuthActor } from '../auth/auth-actor';
import { JwtAuthGuard } from '../auth/jwt.guard';
import {
  ChangeRequestActionDto,
  ChangeRequestQueryDto,
  CreateChangeRequestDto,
} from './change-request.dto';
import { ChangeRequestService } from './change-request.service';

@ApiTags('change-requests')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('change-requests')
export class ChangeRequestController {
  constructor(private readonly service: ChangeRequestService) {}
  @Get() list(
    @Query() query: ChangeRequestQueryDto,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.service.list(query, req.user);
  }
  @Get('eligible') eligible(@Req() req: Request & { user: AuthActor }) {
    return this.service.eligible(req.user);
  }
  @Get(':id') getOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.service.getOne(id, req.user);
  }
  @Get(':id/attachments/:attachmentId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header(
    'Content-Security-Policy',
    "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
  )
  async attachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Query('download') download: string | undefined,
    @Req() req: Request & { user: AuthActor },
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.service.getAttachment(id, attachmentId, req.user);
    const disposition =
      download === '1' || download === 'true' ? 'attachment' : 'inline';
    const safeAscii = file.fileName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    );
    return new StreamableFile(file.data, {
      type: file.mimeType,
      length: file.data.length,
    });
  }
  @Post() create(
    @Body() body: CreateChangeRequestDto,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.service.create(body, req.user, req.ip);
  }
  @Post(':id/action') act(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ChangeRequestActionDto,
    @Req() req: Request & { user: AuthActor },
  ) {
    return this.service.act(id, body, req.user, req.ip);
  }
}
