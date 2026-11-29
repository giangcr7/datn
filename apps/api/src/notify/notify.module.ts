import { Module } from '@nestjs/common';
import { NotifyService } from './notify.service';
import { NotificationDeliveryService } from './notification-delivery.service';
import { FcmService } from './fcm.service';
import { NotifyController } from './notify.controller';
import { PushTokenService } from './push-token.service';

@Module({
  controllers: [NotifyController],
  providers: [
    NotifyService,
    NotificationDeliveryService,
    FcmService,
    PushTokenService,
  ],
  exports: [NotifyService, NotificationDeliveryService, FcmService],
})
export class NotifyModule {}
