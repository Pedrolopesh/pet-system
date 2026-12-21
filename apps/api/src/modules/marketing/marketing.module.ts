import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { ENV, type Env } from '../../config/env.js';
import { AccountModule } from '../account/account.module.js';
import { BrandModule } from '../brand/brand.module.js';
import { NotificationsModule } from '../notifications/notifications.controller.js';
import { MarketingController } from './marketing.controller.js';
import { MarketingService } from './marketing.service.js';
import { MarketingArtService } from './marketing-art.service.js';
import { MarketingTipsController } from './marketing-tips.controller.js';
import { MarketingUploadInterceptor } from './marketing-upload.interceptor.js';

@Module({
  imports: [
    AccountModule,
    BrandModule,
    NotificationsModule,
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_ACCESS_SECRET,
        signOptions: { algorithm: 'HS256' },
      }),
    }),
  ],
  controllers: [MarketingController, MarketingTipsController],
  providers: [MarketingService, MarketingArtService, MarketingUploadInterceptor],
  exports: [MarketingService],
})
export class MarketingModule {}