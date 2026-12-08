import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DocumentStorageService } from '../storage/document-storage.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [AuditModule],
  controllers: [ReportsController],
  providers: [ReportsService, DocumentStorageService],
})
export class ReportsModule {}
