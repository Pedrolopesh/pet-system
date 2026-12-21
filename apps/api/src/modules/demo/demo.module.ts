import { Module } from '@nestjs/common';

import { PetPhotoModule } from '../pet-photo/pet-photo.module.js';
import { DemoService } from './demo.service.js';
import { SampleDataService } from './sample-data.service.js';

@Module({
  imports: [PetPhotoModule],
  providers: [DemoService, SampleDataService],
  exports: [DemoService, SampleDataService],
})
export class DemoModule {}
