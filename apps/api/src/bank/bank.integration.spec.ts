import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { InvoiceService } from '../invoice/invoice.service';
import { InvoicePdfRenderer } from '../invoice/pdf/invoice-pdf.renderer';
import { PrismaService } from '../prisma/prisma.service';
import { addDaysDateOnly, todayDateOnly } from '../utils/date-only';
import { BankConnectionService } from './bank-connection.service';
import { BankMatchingRepository } from './bank-matching.repository';
import { BankPaymentService } from './bank-payment.service';
import { FioError } from './fio/fio-client';
import type { FioStatement, FioTransaction } from './fio/parse-statement';

/** CR-0070 nad skutečnou SQLite se všemi migracemi a falešným Fio klientem. */
describe('bank payments (integration)', () => {
  const TOKEN = 'TajnyToken'.repeat(6) + 'abcd';
  const KEY = randomBytes(32).toString('base64');
  const dir = mkdtempSync(join(tmpdir(), 'faktai-bank-'));
  const previousUrl = process.env.DATABASE_URL;
  const fio = { fetchStatement: jest.fn() };
  const repository = new BankMatchingRepository();
  let prisma: PrismaService;
  let connections: BankConnectionService;
  let payments: BankPaymentService;
  let invoices: InvoiceService;
  let sequence = 0;

  const createConnections = (key: string | undefined) =>
    new BankConnectionService(prisma, fio as any, repository, {
      get: () => key,
    } as any);
  const day = (offset: number) => addDaysDateOnly(todayDateOnly(), offset);
  const iso = (offset: number) => day(offset).toISOString().slice(0, 10);

  const tx = (patch: Partial<FioTransaction> = {}): FioTransaction => ({
    id: 't1',
    date: iso(-2),
    amount: 12100,
    currency: 'CZK',
    counterAccount: '111',
    counterBank: '0100',
    counterName: 'Acme',
    variableSymbol: null,
    message: null,
    ...patch,
  });
  const fioReturns = (...transactions: FioTransaction[]) =>
    fio.fetchStatement.mockResolvedValue({
      accountNumber: '2200000001',
      bankCode: '2010',
      currency: 'CZK',
      transactions,
    } satisfies FioStatement);

  const createUser = async () => {
    sequence += 1;
    const user = await prisma.user.create({
      data: {
        email: `user${sequence}@example.test`,
        passwordHash: 'x',
        subject: {
          create: {
            firstName: 'Jan',
            lastName: 'Novák',
            ico: '12345678',
            isVatPayer: true,
            street: 'Ulice 1',
            city: 'Praha',
            postalCode: '11000',
            bankAccountNumber: '2200000001',
            bankCode: '2010',
            defaultVariableSymbolType: 'ico',
          },
        },
      },
      include: { subject: true },
    });
    return { userId: user.id, subjectId: user.subject!.id };
  };

  const createInvoice = async (
    subjectId: string,
    number: string,
    patch: Record<string, unknown> = {},
  ) =>
    prisma.invoice.create({
      data: {
        subjectId,
        status: 'issued',
        invoiceNumber: number,
        variableSymbol: number,
        issueDate: day(-10),
        taxableSupplyDate: day(-10),
        dueDate: day(4),
        customerName: 'Acme s.r.o.',
        customerIco: '87654321',
        customerStreet: 'Ulice 2',
        customerCity: 'Brno',
        customerPostalCode: '60200',
        totalWithoutVat: '10000',
        totalVat: '2100',
        totalWithVat: '12100',
        ...patch,
      },
    });
  const read = (id: string) =>
    prisma.invoice.findUniqueOrThrow({ where: { id } });

  let userId: string;
  let subjectId: string;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
    execFileSync(
      resolve(__dirname, '../../node_modules/.bin/prisma'),
      ['migrate', 'deploy'],
      {
        cwd: resolve(__dirname, '../..'),
        stdio: 'ignore',
        // Jest má vlastní kopii process.env, potomek by ji nezdědil.
        env: { ...process.env },
      },
    );
    prisma = new PrismaService();
    await prisma.$connect();
    connections = createConnections(KEY);
    payments = new BankPaymentService(prisma, repository);
    invoices = new InvoiceService(prisma, new InvoicePdfRenderer());
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    process.env.DATABASE_URL = previousUrl;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    fio.fetchStatement.mockReset();
    fioReturns();
    ({ userId, subjectId } = await createUser());
  });

  it('pays an invoice by VS and amount with the bank date and stays idempotent', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(
      tx({ variableSymbol: '2026000001' }),
      tx({ id: 'x', amount: 5 }),
    );

    await connections.connect(userId, TOKEN);
    const after = await read(invoice.id);
    expect(after.status).toBe('paid');
    expect(after.paidAt).toEqual(day(-2));

    expect(await connections.syncNow(userId)).toEqual({
      paid: 0,
      suggested: 0,
    });
    expect(await read(invoice.id)).toEqual(after);
    // Nesouvisející pohyb se neukládá.
    expect(await prisma.bankPayment.count({ where: { subjectId } })).toBe(1);

    const detail = await invoices.getInvoiceDetail(userId, invoice.id);
    expect(detail.bankPayment).toMatchObject({
      counterAccount: '111/0100',
      matchedBy: 'auto',
    });
  });

  it('asks for the last 89 days and ignores outgoing and foreign payments', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    const variableSymbol = '2026000001';
    fioReturns(
      tx({ variableSymbol, amount: -12100 }),
      tx({ id: 't2', variableSymbol, currency: 'EUR' }),
    );
    await connections.connect(userId, TOKEN);
    expect(fio.fetchStatement).toHaveBeenCalledWith(TOKEN, iso(-89), iso(0));
    expect((await read(invoice.id)).status).toBe('issued');
  });

  it('never exposes or stores the token in readable form', async () => {
    const info = await connections.connect(userId, TOKEN);
    expect(JSON.stringify(info)).not.toContain(TOKEN);
    expect(info.connection).toMatchObject({
      tokenHint: 'abcd',
      status: 'active',
      matchesInvoiceAccount: true,
    });
    const row = await prisma.bankConnection.findUniqueOrThrow({
      where: { subjectId },
    });
    expect(JSON.stringify(row)).not.toContain(TOKEN);
  });

  it('learns the payer from a confirmation and matches the next payment itself', async () => {
    const first = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ variableSymbol: '555' }));
    await connections.connect(userId, TOKEN);

    const [suggestion] = await payments.listSuggestions(userId);
    expect(suggestion).toMatchObject({
      mode: 'choose',
      invoices: [{ id: first.id, difference: '0', alreadyPaid: false }],
    });
    await payments.confirm(userId, suggestion.id, [first.id]);
    expect((await read(first.id)).status).toBe('paid');
    expect(await payments.listSuggestions(userId)).toEqual([]);

    const second = await createInvoice(subjectId, '2026000002');
    fioReturns(tx({ variableSymbol: '555' }), tx({ id: 't2', date: iso(-1) }));
    expect(await connections.syncNow(userId)).toEqual({
      paid: 1,
      suggested: 0,
    });
    expect((await read(second.id)).paidAt).toEqual(day(-1));
  });

  it('pays all invoices of a combined payment at once', async () => {
    const a = await createInvoice(subjectId, '2026000001');
    const b = await createInvoice(subjectId, '2026000002', {
      totalWithVat: '500.50',
    });
    fioReturns(tx({ amount: 12600.5 }));
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    expect(suggestion.mode).toBe('all');
    await expect(
      payments.confirm(userId, suggestion.id, [a.id]),
    ).rejects.toThrow('všechny navržené');
    await payments.confirm(userId, suggestion.id, [a.id, b.id]);
    expect((await read(a.id)).bankPaymentId).toBe(suggestion.id);
    expect((await read(b.id)).bankPaymentId).toBe(suggestion.id);

    // Vrácení jedné faktury druhou nechá uhrazenou.
    await invoices.markInvoiceUnpaid(userId, a.id);
    expect((await read(a.id)).status).toBe('issued');
    expect((await read(b.id)).status).toBe('paid');
    await connections.syncNow(userId);
    expect((await read(a.id)).status).toBe('issued');
  });

  it('confirms a different amount without trusting the payer', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ amount: 12900, variableSymbol: '2026000001' }));
    await connections.connect(userId, TOKEN);
    expect((await read(invoice.id)).status).toBe('issued');
    const [suggestion] = await payments.listSuggestions(userId);
    expect(suggestion.invoices[0].difference).toBe('800');
    await payments.confirm(userId, suggestion.id, [invoice.id]);
    expect((await read(invoice.id)).status).toBe('paid');
    expect(await prisma.knownPayer.count({ where: { subjectId } })).toBe(0);
  });

  it('does not pay an invoice again after it was returned to unpaid', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ variableSymbol: '2026000001' }));
    await connections.connect(userId, TOKEN);
    await invoices.markInvoiceUnpaid(userId, invoice.id);
    expect(await prisma.bankPayment.count({ where: { subjectId } })).toBe(0);

    expect(await connections.syncNow(userId)).toEqual({
      paid: 0,
      suggested: 0,
    });
    expect(await read(invoice.id)).toMatchObject({
      status: 'issued',
      paidAt: null,
      bankPaymentId: null,
    });
  });

  it('does not pay a manually paid invoice again after it was returned to unpaid', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    await invoices.markInvoicePaid(userId, invoice.id, iso(-2));
    await invoices.markInvoiceUnpaid(userId, invoice.id);
    fioReturns(tx({ variableSymbol: '2026000001' }));
    await connections.connect(userId, TOKEN);
    expect((await read(invoice.id)).status).toBe('issued');
    expect(await payments.listSuggestions(userId)).toHaveLength(1);
  });

  it('forgets the payer when the confirmed invoice is returned to unpaid', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx());
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    await payments.confirm(userId, suggestion.id, [invoice.id]);
    expect(await prisma.knownPayer.count({ where: { subjectId } })).toBe(1);
    await invoices.markInvoiceUnpaid(userId, invoice.id);
    expect(await prisma.knownPayer.count({ where: { subjectId } })).toBe(0);
  });

  it('links a payment to an invoice already paid by hand and keeps its date', async () => {
    const byHand = await createInvoice(subjectId, '2026000001');
    await invoices.markInvoicePaid(userId, byHand.id, iso(0));
    const open = await createInvoice(subjectId, '2026000002');
    fioReturns(tx());
    await connections.connect(userId, TOKEN);
    expect((await read(open.id)).status).toBe('issued');
    const [suggestion] = await payments.listSuggestions(userId);
    expect(suggestion.invoices.map((item) => item.alreadyPaid)).toEqual([
      false,
      true,
    ]);
    await payments.confirm(userId, suggestion.id, [byHand.id]);
    expect((await read(byHand.id)).paidAt).toEqual(day(0));
    expect((await read(open.id)).status).toBe('issued');
  });

  it('lets a rejected payment match an invoice issued later', async () => {
    const wrong = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ variableSymbol: '2026000002' }));
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    await payments.reject(userId, suggestion.id, [wrong.id]);
    expect(await payments.listSuggestions(userId)).toEqual([]);
    expect(await connections.syncNow(userId)).toEqual({
      paid: 0,
      suggested: 0,
    });

    const right = await createInvoice(subjectId, '2026000002', {
      issueDate: day(0),
    });
    expect(await connections.syncNow(userId)).toEqual({
      paid: 1,
      suggested: 0,
    });
    expect((await read(right.id)).status).toBe('paid');
    expect((await read(wrong.id)).status).toBe('issued');
  });

  it('refuses to reject invoices other than the ones shown', async () => {
    const shown = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ variableSymbol: '2026000002' }));
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    await createInvoice(subjectId, '2026000002');
    await expect(
      payments.reject(userId, suggestion.id, [shown.id]),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      await prisma.bankPaymentRejection.count({ where: { subjectId } }),
    ).toBe(0);
  });

  it('does not pay a new invoice by an old payment with a reused VS', async () => {
    const november = await createInvoice(subjectId, '2026000001', {
      variableSymbol: '777',
      issueDate: day(-40),
    });
    await invoices.markInvoicePaid(userId, november.id, iso(-30));
    const december = await createInvoice(subjectId, '2026000002', {
      variableSymbol: '777',
    });
    fioReturns(tx({ variableSymbol: '777', date: iso(-31) }));
    await connections.connect(userId, TOKEN);
    expect((await read(december.id)).status).toBe('issued');
  });

  it('does not pay B with a duplicate payment of A', async () => {
    const a = await createInvoice(subjectId, '2026000001');
    const b = await createInvoice(subjectId, '2026000002');
    const variableSymbol = '2026000001';
    fioReturns(tx({ variableSymbol }), tx({ id: 't2', variableSymbol }));
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    await payments.confirm(userId, suggestion.id, [a.id]);
    expect(await connections.syncNow(userId)).toMatchObject({ paid: 0 });
    expect((await read(b.id)).status).toBe('issued');
  });

  it('settles everything in one check so a repeated one changes nothing', async () => {
    const seed = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ id: 't0' }));
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    await payments.confirm(userId, suggestion.id, [seed.id]);

    await createInvoice(subjectId, '2026000002');
    await createInvoice(subjectId, '2026000003');
    fioReturns(
      tx({ id: 't0' }),
      tx({ id: 't1', variableSymbol: '2026000002' }),
      tx({ id: 't2' }),
    );
    expect(await connections.syncNow(userId)).toEqual({
      paid: 2,
      suggested: 0,
    });
    expect(await connections.syncNow(userId)).toEqual({
      paid: 0,
      suggested: 0,
    });
  });

  it('keeps an unconfirmed payment after it leaves the Fio window', async () => {
    const invoice = await createInvoice(subjectId, '2026000001', {
      issueDate: day(-120),
    });
    fioReturns(tx({ date: iso(-89) }));
    await connections.connect(userId, TOKEN);
    await prisma.bankPayment.updateMany({
      where: { subjectId },
      data: { date: day(-95) },
    });
    fioReturns();
    expect(await connections.syncNow(userId)).toEqual({
      paid: 0,
      suggested: 1,
    });
    await invoices.markInvoicePaid(userId, invoice.id, iso(-60));
    expect(await connections.syncNow(userId)).toEqual({
      paid: 0,
      suggested: 0,
    });
    expect(await prisma.bankPayment.count({ where: { subjectId } })).toBe(0);
  });

  it('does not overwrite a bank payment from a page opened before it came', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ variableSymbol: '2026000001' }));
    await connections.connect(userId, TOKEN);
    await expect(
      invoices.markInvoicePaid(userId, invoice.id, iso(0), false),
    ).rejects.toMatchObject({ status: 409 });
    expect((await read(invoice.id)).paidAt).toEqual(day(-2));
    await expect(
      invoices.updateInvoice(userId, invoice.id, {
        expectedPaid: false,
        items: [],
      } as any),
    ).rejects.toMatchObject({ status: 409 });
  });

  it.each(['markInvoiceUnpaid', 'deleteInvoice'] as const)(
    '%s refuses when a payment was linked meanwhile',
    async (method) => {
      const invoice = await createInvoice(subjectId, '2026000001');
      await invoices.markInvoicePaid(userId, invoice.id, iso(-2));
      const stale = await prisma.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
        include: { items: true, subject: true },
      });
      await createInvoice(subjectId, '2026000002');
      fioReturns(tx());
      await connections.connect(userId, TOKEN);
      const [suggestion] = await payments.listSuggestions(userId);
      await payments.confirm(userId, suggestion.id, [invoice.id]);

      jest
        .spyOn(invoices as any, 'getInvoiceBySubjectOrThrow')
        .mockResolvedValueOnce({ ...stale, invoiceNumber: null });
      await expect(invoices[method](userId, invoice.id)).rejects.toMatchObject({
        status: 409,
      });
      expect((await read(invoice.id)).bankPaymentId).toBe(suggestion.id);
    },
  );

  it('refuses a suggestion whose invoice was paid meanwhile', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx());
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);
    await invoices.markInvoicePaid(userId, invoice.id, iso(0));
    await expect(
      payments.confirm(userId, suggestion.id, [invoice.id]),
    ).rejects.toMatchObject({ status: 409 });
    expect(await read(invoice.id)).toMatchObject({
      paidAt: day(0),
      bankPaymentId: null,
    });
  });

  it('confirms only once when two confirmations run together', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx());
    await connections.connect(userId, TOKEN);
    const [{ id }] = await payments.listSuggestions(userId);
    const results = await Promise.allSettled([
      payments.confirm(userId, id, [invoice.id]),
      payments.confirm(userId, id, [invoice.id]),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await read(invoice.id)).bankPaymentId).toBe(id);
  });

  it('runs one check at a time', async () => {
    await connections.connect(userId, TOKEN);
    const results = await Promise.allSettled([
      connections.syncNow(userId),
      connections.syncNow(userId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  it("hides another subject's payments and invoices", async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx());
    await connections.connect(userId, TOKEN);
    const [suggestion] = await payments.listSuggestions(userId);

    const other = await createUser();
    expect(await payments.listSuggestions(other.userId)).toEqual([]);
    expect((await connections.getInfo(other.userId)).connection).toBeNull();
    await expect(
      payments.confirm(other.userId, suggestion.id, [invoice.id]),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      payments.reject(other.userId, suggestion.id, [invoice.id]),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('removes the payment together with its invoice', async () => {
    const invoice = await createInvoice(subjectId, '2026000001');
    fioReturns(tx({ variableSymbol: '2026000001' }));
    await connections.connect(userId, TOKEN);
    await invoices.deleteInvoice(userId, invoice.id);
    expect(await prisma.bankPayment.count({ where: { subjectId } })).toBe(0);
  });

  it('keeps suggestions and status during an outage, flags a dead token after 3 failures', async () => {
    await createInvoice(subjectId, '2026000001');
    fioReturns(tx());
    await connections.connect(userId, TOKEN);

    fio.fetchStatement.mockRejectedValue(new FioError('format'));
    await expect(connections.syncNow(userId)).rejects.toMatchObject({
      status: 503,
    });
    expect(await payments.listSuggestions(userId)).toHaveLength(1);

    fio.fetchStatement.mockRejectedValue(new FioError('token'));
    const status = async () =>
      (await connections.getInfo(userId)).connection?.status;
    await connections.syncAll();
    await connections.syncAll();
    expect(await status()).toBe('active');
    await connections.syncAll();
    expect(await status()).toBe('token_invalid');

    fioReturns(tx());
    await connections.syncNow(userId);
    expect(await status()).toBe('active');
  });

  it('does not save a refused token or a foreign currency account', async () => {
    fio.fetchStatement.mockRejectedValue(new FioError('token'));
    await expect(connections.connect(userId, TOKEN)).rejects.toThrow(
      '5 minut po založení',
    );
    fio.fetchStatement.mockResolvedValue({
      accountNumber: '1',
      bankCode: '2010',
      currency: 'EUR',
      transactions: [],
    });
    await expect(connections.connect(userId, TOKEN)).rejects.toThrow('EUR');
    expect((await connections.getInfo(userId)).connection).toBeNull();
  });

  it('asks for the token again after the server key changed', async () => {
    await connections.connect(userId, TOKEN);
    const rekeyed = createConnections(randomBytes(32).toString('base64'));
    await expect(rekeyed.syncNow(userId)).rejects.toThrow('Vložte ho');
    expect((await rekeyed.getInfo(userId)).connection?.status).toBe(
      'token_invalid',
    );
  });

  it('is switched off without a server key', async () => {
    const off = createConnections(undefined);
    expect(await off.getInfo(userId)).toEqual({
      available: false,
      connection: null,
    });
    await expect(off.connect(userId, TOKEN)).rejects.toMatchObject({
      status: 503,
    });
    await off.syncAll();
    expect(fio.fetchStatement).not.toHaveBeenCalled();
  });

  it('disconnects without touching paid invoices', async () => {
    const paidInvoice = await createInvoice(subjectId, '2026000001');
    await createInvoice(subjectId, '2026000002', { totalWithVat: '700' });
    fioReturns(
      tx({ variableSymbol: '2026000001' }),
      tx({ id: 't2', amount: 700 }),
    );
    await connections.connect(userId, TOKEN);
    await connections.disconnect(userId);
    expect((await connections.getInfo(userId)).connection).toBeNull();
    expect(await payments.listSuggestions(userId)).toEqual([]);
    expect((await read(paidInvoice.id)).status).toBe('paid');
  });
});
