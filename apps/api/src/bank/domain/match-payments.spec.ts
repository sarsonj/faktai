import {
  customerKey,
  knownPayerKey,
  matchPayments,
  rejectionKey,
  toHalere,
  type IncomingPayment,
  type MatchInput,
  type MatchInvoice,
  type PaidInvoice,
} from './match-payments';

const CUSTOMER = customerKey('12345678', 'Acme');
const KNOWN = new Set([knownPayerKey('111/2010', CUSTOMER)]);

const invoice = (patch: Partial<MatchInvoice> = {}): MatchInvoice => ({
  id: 'A',
  amount: 1_000_000,
  variableSymbol: '2026000001',
  issueDate: '2026-12-01',
  customerKey: CUSTOMER,
  autoMatchDisabled: false,
  ...patch,
});
const paid = (patch: Partial<PaidInvoice> = {}): PaidInvoice => ({
  ...invoice(),
  id: 'P',
  variableSymbol: '99',
  paidAt: '2026-12-20',
  ...patch,
});
const payment = (patch: Partial<IncomingPayment> = {}): IncomingPayment => ({
  transactionId: 't1',
  date: '2026-12-10',
  amount: 1_000_000,
  variableSymbol: null,
  counterAccount: '111',
  counterBank: '2010',
  ...patch,
});
const run = (patch: Partial<MatchInput>) =>
  matchPayments({
    payments: [payment()],
    openInvoices: [invoice()],
    manuallyPaid: [],
    paidSymbols: new Set(),
    knownPayers: new Set(),
    rejections: new Set(),
    ...patch,
  });
const auto = (invoiceId: string, transactionId = 't1') => ({
  auto: [{ transactionId, invoiceId }],
  suggestions: [],
});
const suggest = (invoiceIds: string[], mode: 'choose' | 'all' = 'choose') => ({
  auto: [],
  suggestions: [{ transactionId: 't1', mode, invoiceIds }],
});
const NOTHING = { auto: [], suggestions: [] };

describe('matchPayments', () => {
  describe('1: VS and amount', () => {
    it('pays automatically and ignores leading zeros', () => {
      const payments = [payment({ variableSymbol: '002026000001' })];
      expect(run({ payments })).toEqual(auto('A'));
    });
    it('accepts a payment made before the invoice was issued', () => {
      const payments = [
        payment({ variableSymbol: '2026000001', date: '2026-11-20' }),
      ];
      expect(run({ payments })).toEqual(auto('A'));
    });
    it('only suggests when a manually paid invoice has the same VS and amount', () => {
      const payments = [payment({ variableSymbol: '2026000001' })];
      const manuallyPaid = [paid({ variableSymbol: '2026000001' })];
      expect(run({ payments, manuallyPaid })).toEqual(suggest(['A', 'P']));
    });
    it('does not trust a known payer when the VS belongs to a paid invoice', () => {
      expect(
        run({
          payments: [payment({ variableSymbol: '0099' })],
          knownPayers: KNOWN,
          paidSymbols: new Set(['99']),
        }),
      ).toEqual(suggest(['A']));
    });
    it('is not blocked by a manually paid invoice of the same amount', () => {
      const payments = [payment({ variableSymbol: '2026000001' })];
      expect(run({ payments, manuallyPaid: [paid()] })).toEqual(auto('A'));
    });
    it('only suggests when two invoices share the VS and amount', () => {
      const payments = [payment({ variableSymbol: '2026000001' })];
      const openInvoices = [invoice(), invoice({ id: 'B' })];
      expect(run({ payments, openInvoices })).toEqual(suggest(['A', 'B']));
    });
    it('does not treat an empty or zero VS as a match', () => {
      const payments = [payment({ variableSymbol: '000', amount: 5 })];
      const openInvoices = [invoice({ variableSymbol: '0' })];
      expect(run({ payments, openInvoices })).toEqual(NOTHING);
    });
  });

  describe('2: amount and known payer', () => {
    it('pays automatically even with a foreign VS', () => {
      const payments = [payment({ variableSymbol: '555' })];
      expect(run({ payments, knownPayers: KNOWN })).toEqual(auto('A'));
    });
    it('only suggests when the VS points to another open invoice', () => {
      const payments = [payment({ variableSymbol: '7' })];
      const openInvoices = [
        invoice(),
        invoice({ id: 'B', amount: 5, variableSymbol: '7' }),
      ];
      expect(run({ payments, openInvoices, knownPayers: KNOWN })).toEqual(
        suggest(['A', 'B']),
      );
    });
    it('only suggests when a manually paid invoice may explain the payment', () => {
      expect(run({ manuallyPaid: [paid()], knownPayers: KNOWN })).toEqual(
        suggest(['A', 'P']),
      );
    });
    it('ignores a manually paid invoice paid long before the payment', () => {
      const manuallyPaid = [paid({ paidAt: '2026-12-02' })];
      expect(run({ manuallyPaid, knownPayers: KNOWN })).toEqual(auto('A'));
    });
    it('does not take a payment older than the invoice', () => {
      const payments = [payment({ date: '2026-11-30' })];
      expect(run({ payments, knownPayers: KNOWN })).toEqual(NOTHING);
    });
    it('does not extend trust to another customer', () => {
      const openInvoices = [invoice({ customerKey: 'ico:999' })];
      expect(run({ openInvoices, knownPayers: KNOWN })).toEqual(suggest(['A']));
    });
  });

  it('3: suggests on amount alone from an unknown payer', () => {
    expect(run({})).toEqual(suggest(['A']));
  });
  it('3: offers every invoice with the same amount', () => {
    const openInvoices = [invoice(), invoice({ id: 'B', variableSymbol: '2' })];
    expect(run({ openInvoices, knownPayers: KNOWN })).toEqual(
      suggest(['A', 'B']),
    );
  });

  describe('4: sum of invoices', () => {
    const parts = [
      invoice({ amount: 300 }),
      invoice({ id: 'B', amount: 500 }),
      invoice({ id: 'C', amount: 900 }),
    ];
    it('suggests all invoices of the only matching combination', () => {
      expect(
        run({ payments: [payment({ amount: 800 })], openInvoices: parts }),
      ).toEqual(suggest(['A', 'B'], 'all'));
    });
    it('stays silent when more combinations match', () => {
      const openInvoices = [...parts, invoice({ id: 'D', amount: 500 })];
      expect(
        run({ payments: [payment({ amount: 800 })], openInvoices }),
      ).toEqual(NOTHING);
    });
    it('never mixes customers', () => {
      const openInvoices = [
        parts[0],
        invoice({ id: 'B', amount: 500, customerKey: 'ico:999' }),
      ];
      expect(
        run({ payments: [payment({ amount: 800 })], openInvoices }),
      ).toEqual(NOTHING);
    });
  });

  describe('5: different amount', () => {
    const payments = [payment({ amount: 1_080_000 })];
    it('suggests by VS', () => {
      expect(
        run({ payments: [{ ...payments[0], variableSymbol: '2026000001' }] }),
      ).toEqual(suggest(['A']));
    });
    it('suggests the only open invoice of a known payer', () => {
      expect(run({ payments, knownPayers: KNOWN })).toEqual(suggest(['A']));
    });
    it('stays silent for more open invoices or an unknown payer', () => {
      const openInvoices = [invoice(), invoice({ id: 'B', amount: 5 })];
      expect(run({ payments, openInvoices, knownPayers: KNOWN })).toEqual(
        NOTHING,
      );
      expect(run({ payments })).toEqual(NOTHING);
    });
    it('stays silent when a manually paid invoice explains the payment', () => {
      const manuallyPaid = [paid({ amount: 1_080_000 })];
      expect(run({ payments, manuallyPaid, knownPayers: KNOWN })).toEqual(
        NOTHING,
      );
    });
  });

  it('only suggests an invoice the user returned to unpaid', () => {
    const openInvoices = [invoice({ autoMatchDisabled: true })];
    const payments = [payment({ variableSymbol: '2026000001' })];
    expect(run({ openInvoices, payments, knownPayers: KNOWN })).toEqual(
      suggest(['A']),
    );
  });
  it('only suggests when more payments would pay the same invoice', () => {
    const payments = [
      payment({ variableSymbol: '2026000001' }),
      payment({ transactionId: 't2' }),
    ];
    const result = run({ payments, knownPayers: KNOWN });
    expect(result.auto).toEqual([]);
    expect(result.suggestions.map((s) => s.transactionId)).toEqual([
      't1',
      't2',
    ]);
  });
  it('skips a rejected pair but still matches another invoice', () => {
    const rejections = new Set([rejectionKey('t1', 'A')]);
    expect(run({ rejections })).toEqual(NOTHING);
    const openInvoices = [invoice(), invoice({ id: 'B', variableSymbol: '2' })];
    const payments = [payment({ variableSymbol: '2' })];
    expect(run({ rejections, openInvoices, payments })).toEqual(auto('B'));
  });
});

it('builds stable keys and amounts', () => {
  expect(customerKey(null, '  Acme  s.r.o. ')).toBe('name:acme s.r.o.');
  expect(toHalere('54675.43')).toBe(5467543);
  expect(toHalere(1.1 + 2.2)).toBe(330);
});
