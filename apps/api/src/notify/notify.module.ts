import { Module } from '@nestjs/common';
import { NotifyService } from './notify.service';
import { NotificationDeliveryService } from './notification-delivery.service';

@Module({
  providers: [NotifyService, NotificationDeliveryService],
  exports: [NotifyService, NotificationDeliveryService],
})
export class NotifyModule {}
