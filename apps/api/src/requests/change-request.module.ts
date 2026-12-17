import { Module } from '@nestjs/common';
import { DocumentStorageService } from '../storage/document-storage.service';
import { ChangeRequestController } from './change-request.controller';
import { ChangeRequestService } from './change-request.service';

@Module({
  controllers: [ChangeRequestController],
  providers: [ChangeRequestService, DocumentStorageService],
})
export class ChangeRequestModule {}
