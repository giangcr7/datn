import { Module } from '@nestjs/common';
import { DocumentStorageService } from '../storage/document-storage.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  controllers: [ReportsController],
  providers: [ReportsService, DocumentStorageService],
})
export class ReportsModule {}
