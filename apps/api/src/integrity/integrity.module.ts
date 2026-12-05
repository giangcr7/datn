import { Module } from '@nestjs/common';
import { IntegrityService } from './integrity.service';
import { IntegrityController } from './integrity.controller';
import { CertificateWatchdogService } from './certificate-watchdog.service';
import { FabricModule } from '../fabric/fabric.module';
import { NotifyModule } from '../notify/notify.module';

@Module({
  imports: [FabricModule, NotifyModule],
  controllers: [IntegrityController],
  providers: [IntegrityService, CertificateWatchdogService],
  exports: [CertificateWatchdogService],
})
export class IntegrityModule {}
