import { parseCnbRateTable, toCnbDateParam } from './cnb-rates';

const SAMPLE = `02.12.2026 #231
země|měna|množství|kód|kurz
EMU|euro|1|EUR|24,335
Japonsko|jen|100|JPY|15,812
USA|dolar|1|USD|21,047
`;

describe('parseCnbRateTable', () => {
  it('parses the list date and per-unit rates', () => {
    const table = parseCnbRateTable(SAMPLE);
    expect(table.date).toBe('2026-12-02');
    expect(table.rates.get('EUR')).toEqual({
      currency: 'EUR',
      amount: 1,
      rate: '24.335',
      ratePerUnit: '24.335',
    });
    expect(table.rates.get('JPY')?.ratePerUnit).toBe('0.15812');
    expect(table.rates.get('USD')?.rate).toBe('21.047');
  });

  it('rejects an unexpected format', () => {
    expect(() => parseCnbRateTable('<html>error</html>')).toThrow();
  });
});

describe('toCnbDateParam', () => {
  it('formats ISO date for the ČNB query', () => {
    expect(toCnbDateParam('2026-12-02')).toBe('02.12.2026');
  });
});
