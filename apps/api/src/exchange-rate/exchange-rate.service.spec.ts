import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExchangeRateService } from './exchange-rate.service';

const LIST = `05.12.2026 #233
země|měna|množství|kód|kurz
EMU|euro|1|EUR|24,300
USA|dolar|1|USD|20,950
`;

describe('ExchangeRateService', () => {
  const fetchMock = jest.fn();
  let service: ExchangeRateService;

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-10T12:00:00Z') });
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    service = new ExchangeRateService({
      get: () => undefined,
    } as unknown as ConfigService);
  });

  afterEach(() => jest.useRealTimers());

  it('returns the rate valid for a weekend day from the last business day list', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(LIST),
    });

    const result = await service.getCnbRate('eur', '2026-12-06');

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('denni_kurz.txt?date=06.12.2026'),
      expect.anything(),
    );
    expect(result).toEqual({
      currency: 'EUR',
      requestedDate: '2026-12-06',
      rateDate: '2026-12-05',
      amount: 1,
      rate: '24.3',
      ratePerUnit: '24.3',
      source: 'cnb',
    });
  });

  it('caches past lists', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(LIST),
    });
    await service.getCnbRate('EUR', '2026-12-06');
    await service.getCnbRate('USD', '2026-12-06');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects currencies without a daily ČNB rate', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(LIST),
    });
    await expect(service.getCnbRate('AED', '2026-12-06')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects future dates without calling ČNB', async () => {
    await expect(service.getCnbRate('EUR', '2026-12-11')).rejects.toThrow(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports ČNB outage as service unavailable', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });
    await expect(service.getCnbRate('EUR', '2026-12-06')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
