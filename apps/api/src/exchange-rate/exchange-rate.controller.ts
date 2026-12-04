import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { ExchangeRateQueryDto } from './dto/exchange-rate.query.dto';
import { ExchangeRateService } from './exchange-rate.service';

/** Kurzy pro přepočet cizí měny (CR-0064). */
@UseGuards(SessionAuthGuard)
@Controller('exchange-rates')
export class ExchangeRateController {
  constructor(private readonly service: ExchangeRateService) {}

  /** Kurz devizového trhu ČNB platný k danému dni. */
  @Get('cnb')
  cnb(@Query() query: ExchangeRateQueryDto) {
    return this.service.getCnbRate(query.currency, query.date);
  }
}
