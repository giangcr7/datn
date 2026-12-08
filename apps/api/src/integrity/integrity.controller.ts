import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IntegrityService } from './integrity.service';
import { CertificateWatchdogService } from './certificate-watchdog.service';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('integrity')
@Controller('integrity')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'university')
@ApiBearerAuth()
@SkipThrottle()
export class IntegrityController {
  constructor(
    private readonly integrityService: IntegrityService,
    private readonly certificateWatchdog: CertificateWatchdogService,
  ) {}

  @Post('check')
  runCheck(
    @Query('days') days = '1',
    @Query('limit') limit = '50',
    @Req() req: any,
  ) {
    return this.integrityService.checkIncremental(+days, +limit, req.user);
  }

  @Get('debug')
  @Roles('admin')
  async debug() {
    return this.integrityService.debugCount();
  }

  @Get('alerts')
  getAlerts(
    @Query('resolved') resolved = 'false',
    @Query('severity') severity: string | undefined,
    @Query('limit') limit = '100',
    @Req() req: any,
  ) {
    return this.integrityService.getAlerts(resolved === 'true', req.user, {
      severity,
      limit: Number(limit),
    });
  }

  @Post('anomaly-scan')
  runAnomalyScan(
    @Query('days') days = '7',
    @Query('limit') limit = '500',
    @Req() req: any,
  ) {
    return this.integrityService.runAnomalyScan(
      Number(days),
      Number(limit),
      req.user,
    );
  }

  @Get('anomalies')
  getAnomalies(
    @Query('resolved') resolved = 'false',
    @Query('severity') severity: string | undefined,
    @Query('category') category: string | undefined,
    @Query('type') type: string | undefined,
    @Query('search') search: string | undefined,
    @Query('limit') limit = '200',
    @Req() req: any,
  ) {
    return this.integrityService.getAnomalies(resolved === 'true', req.user, {
      severity,
      category,
      type,
      search,
      limit: Number(limit),
    });
  }

  @Get('diplomas/:id/risk')
  assessDiplomaRisk(@Param('id') id: string, @Req() req: any) {
    return this.integrityService.assessDiplomaRisk(id, req.user);
  }

  @Get('diplomas/:id/evidence')
  getAuditEvidence(@Param('id') id: string, @Req() req: any) {
    return this.integrityService.getAuditEvidence(id, req.user);
  }

  @Get('diplomas/:id/diff')
  getDiplomaDiff(@Param('id') id: string, @Req() req: any) {
    return this.integrityService.getDiplomaDiff(id, req.user);
  }

  @Get('system-health')
  getSystemHealth(@Req() req: any) {
    return this.integrityService.getSystemHealth(req.user);
  }

  @Get('certificate-watchdog')
  getCertificateWatchdog() {
    return this.certificateWatchdog.inspectConfiguredCertificates();
  }

  @Post('certificate-watchdog/run')
  @Roles('admin')
  runCertificateWatchdog() {
    return this.certificateWatchdog.runDailyWatchdog();
  }

  @Post('telegram-test')
  @Roles('admin')
  testTelegram(@Req() req: any) {
    return this.integrityService.sendTestTelegramAlert(req.user);
  }

  @Post('alerts/:id/resolve')
  resolveAlert(
    @Param('id') id: string,
    @Body() body: { note: string },
    @Req() req: any,
  ) {
    return this.integrityService.resolveAlert(id, body.note, req.user);
  }

  @Post('anomalies/bulk-resolve')
  bulkResolveAnomalies(
    @Body() body: { ids: string[]; note: string },
    @Req() req: any,
  ) {
    return this.integrityService.bulkResolveAlerts(
      body.ids,
      body.note,
      req.user,
    );
  }

  @Post('anomalies/:id/resolve')
  resolveAnomaly(
    @Param('id') id: string,
    @Body() body: { note: string },
    @Req() req: any,
  ) {
    return this.integrityService.resolveAlert(id, body.note, req.user);
  }

  @Post('anomalies/:id/reopen')
  reopenAnomaly(
    @Param('id') id: string,
    @Body() body: { note: string },
    @Req() req: any,
  ) {
    return this.integrityService.reopenAlert(id, body.note, req.user);
  }
}
