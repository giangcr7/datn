import { Module } from '@nestjs/common';
import { CertService } from './cert.service';
import { CertController } from './cert.controller';
import { CorrectionController } from './correction.controller';
import { CorrectionService } from './correction.service';
import { ReplacementController } from './replacement.controller';
import { ReplacementService } from './replacement.service';
import { IssuanceBatchController } from './issuance-batch.controller';
import { IssuanceBatchService } from './issuance-batch.service';
import { OutboxModule } from '../outbox/outbox.module';

@Module({
  imports: [OutboxModule],
  controllers: [
    IssuanceBatchController,
    CorrectionController,
    ReplacementController,
    CertController,
  ],
  providers: [
    CertService,
    CorrectionService,
    ReplacementService,
    IssuanceBatchService,
  ],
  exports: [CertService],
})
export class CertModule {}
