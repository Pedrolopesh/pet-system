import { Module } from '@nestjs/common';

import { PetPhotoModule } from '../pet-photo/pet-photo.module.js';
import { ClientsService } from './clients.service.js';
import { EmployeesService } from './employees.service.js';
import { ClientsController, EmployeesController } from './people.controller.js';

@Module({
  imports: [PetPhotoModule],
  controllers: [ClientsController, EmployeesController],
  providers: [ClientsService, EmployeesService],
})
export class PeopleModule {}
