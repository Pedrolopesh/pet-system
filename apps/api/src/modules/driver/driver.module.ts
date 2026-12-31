import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { ENV, type Env } from '../../config/env.js';
import { TransportModule } from '../transport/transport.module.js';
import {
  DriverAccountController,
  DriverPublicController,
  DriverRouteController,
} from './driver.controller.js';
import { DriverGuard } from './driver.guard.js';
import { DriverAuthService } from './driver-auth.service.js';

@Module({
  imports: [
    TransportModule,
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_ACCESS_SECRET,
        signOptions: { algorithm: 'HS256' },
      }),
    }),
  ],
  controllers: [DriverAccountController, DriverPublicController, DriverRouteController],
  providers: [DriverAuthService, DriverGuard],
  // A rota do dia (PET-195) usa o guard e o serviço.
  exports: [DriverAuthService, DriverGuard],
})
export class DriverModule {}
