import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { defaultPeriod } from '../features/tax/tax-period';
import { ControlStatementPreview } from './TaxReportsPage';

const zero = { base12: '0.00', vat12: '0.00' };

describe('ControlStatementPreview', () => {
  it('shows received documents in sections A.2, B.2 and B.3', () => {
    const html = renderToStaticMarkup(
      <ControlStatementPreview
        summary={{
          a1: [],
          a4: [],
          a5: null,
          a2: [
            {
              documentId: 'r-1',
              documentNumber: '9BF0758D',
              supplierName: 'Anthropic Ireland',
              supplierVatId: 'IE4276970QH',
              base21: '4380.30',
              vat21: '919.86',
              ...zero,
            },
          ],
          b1: [],
          b2: [
            {
              documentId: 'r-2',
              documentNumber: '4038590023',
              supplierName: 'Alza.cz a.s.',
              supplierDic: '27082440',
              totalWithVat: '43990.00',
              base21: '36355.37',
              vat21: '7634.63',
              ...zero,
            },
          ],
          b3: { documentCount: 1, base21: '1042.83', vat21: '219.01', ...zero },
        }}
      />,
    );

    expect(html).toContain('A.2');
    expect(html).toContain('Anthropic Ireland');
    expect(html).toContain('IE4276970QH');
    expect(html).toContain('B.2');
    expect(html).toContain('4038590023');
    expect(html).toContain('B.3');
    expect(html).toContain('1 doklad');
    expect(html).not.toContain('A.4');
  });

  it('reports an empty period', () => {
    const html = renderToStaticMarkup(
      <ControlStatementPreview summary={{ a1: [], a2: [], a4: [], a5: null, b1: [], b2: [], b3: null }} />,
    );
    expect(html).toContain('V období nejsou žádné doklady.');
  });
});

describe('defaultPeriod', () => {
  it('picks the period with the nearest filing deadline that has not passed', () => {
    // 28. 12. 2026: lhůta za Q3 (25. 10.) prošla, Q4 se podává do 25. 1. 2027.
    expect(defaultPeriod('quarter', new Date(2026, 11, 28))).toEqual({ periodType: 'quarter', year: 2026, value: 4 });
    expect(defaultPeriod('month', new Date(2026, 11, 28))).toEqual({ periodType: 'month', year: 2026, value: 12 });
  });

  it('keeps the previous period until its deadline', () => {
    expect(defaultPeriod('quarter', new Date(2027, 0, 25))).toEqual({ periodType: 'quarter', year: 2026, value: 4 });
    expect(defaultPeriod('quarter', new Date(2027, 0, 26))).toEqual({ periodType: 'quarter', year: 2027, value: 1 });
    expect(defaultPeriod('month', new Date(2027, 0, 10))).toEqual({ periodType: 'month', year: 2026, value: 12 });
  });
});
