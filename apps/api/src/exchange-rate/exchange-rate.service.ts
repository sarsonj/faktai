import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CnbRateTable, parseCnbRateTable, toCnbDateParam } from './cnb-rates';

const CNB_DAILY_URL =
  'https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt';

export type ExchangeRateResult = {
  currency: string;
  /** Den požadovaný klientem (YYYY-MM-DD). */
  requestedDate: string;
  /** Den lístku ČNB, ze kterého kurz je (u víkendu/svátku předchozí pracovní den). */
  rateDate: string;
  amount: number;
  rate: string;
  ratePerUnit: string;
  source: 'cnb';
};

/**
 * Kurzy ČNB pro přepočet cizí měny podle § 4 odst. 5 ZDPH: kurz devizového trhu
 * platný ke dni vzniku povinnosti přiznat daň (DUZP). Lístky se cachují v paměti.
 */
@Injectable()
export class ExchangeRateService {
  private readonly logger = new Logger(ExchangeRateService.name);
  private readonly cache = new Map<string, CnbRateTable>();

  constructor(private readonly config: ConfigService) {}

  async getCnbRate(
    currency: string,
    isoDate: string,
  ): Promise<ExchangeRateResult> {
    const code = currency.trim().toUpperCase();
    const day = isoDate.slice(0, 10);
    const table = await this.getTable(day);
    const rate = table.rates.get(code);
    if (!rate) {
      throw new BadRequestException(
        `ČNB pro měnu ${code} nevyhlašuje denní kurz. Zadejte kurz ručně.`,
      );
    }
    return {
      currency: code,
      requestedDate: day,
      rateDate: table.date,
      amount: rate.amount,
      rate: rate.rate,
      ratePerUnit: rate.ratePerUnit,
      source: 'cnb',
    };
  }

  private async getTable(day: string): Promise<CnbRateTable> {
    if (day > new Date().toISOString().slice(0, 10)) {
      throw new BadRequestException(
        'Kurz ČNB pro budoucí datum ještě není vyhlášen.',
      );
    }
    const cached = this.cache.get(day);
    if (cached) return cached;

    const baseUrl = this.config.get<string>('CNB_RATES_URL') ?? CNB_DAILY_URL;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(
        `${baseUrl}?date=${encodeURIComponent(toCnbDateParam(day))}`,
        { signal: controller.signal },
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const table = parseCnbRateTable(await response.text());
      // Lístek dnešního dne se může ještě změnit (vyhlašuje se ve 14:30) – necachovat.
      if (day < new Date().toISOString().slice(0, 10)) {
        this.cache.set(day, table);
      }
      return table;
    } catch (err) {
      this.logger.warn(
        `Načtení kurzů ČNB pro ${day} selhalo: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new ServiceUnavailableException(
        'Kurzy ČNB se nepodařilo načíst. Zkuste to znovu, nebo zadejte kurz ručně.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
