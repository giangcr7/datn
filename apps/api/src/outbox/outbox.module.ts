import { Module } from '@nestjs/common';
import { OutboxService } from './outbox.service';
import { FabricModule } from '../fabric/fabric.module';
import { NotifyModule } from '../notify/notify.module';

@Module({
  imports: [FabricModule, NotifyModule],
  providers: [OutboxService],
  exports: [OutboxService],
})
export class OutboxModule {}
