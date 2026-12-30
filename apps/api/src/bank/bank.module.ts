import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BankConnectionService } from './bank-connection.service';
import { BankMatchingRepository } from './bank-matching.repository';
import { BankPaymentService } from './bank-payment.service';
import { BankSyncScheduler } from './bank-sync.scheduler';
import {
  BankConnectionController,
  BankPaymentController,
} from './bank.controller';
import { FioClient } from './fio/fio-client';

@Module({
  imports: [AuthModule],
  controllers: [BankConnectionController, BankPaymentController],
  providers: [
    FioClient,
    BankMatchingRepository,
    BankConnectionService,
    BankPaymentService,
    BankSyncScheduler,
  ],
})
export class BankModule {}
