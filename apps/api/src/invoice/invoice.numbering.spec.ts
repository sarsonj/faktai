import { ConflictException } from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { InvoicePdfRenderer } from './pdf/invoice-pdf.renderer';

/** CR-0065: číslo faktury se přiděluje až při vystavení, řada nemá díry. */
describe('InvoiceService numbering', () => {
  const subject = {
    id: 'subject-1',
    isVatPayer: false,
    firstName: 'Jan',
    lastName: 'Novák',
    defaultDueDays: 14,
  };
  const tx = {
    invoice: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
    invoiceNumberSequence: { upsert: jest.fn() },
    customer: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const prisma = {
    subject: { findUnique: jest.fn() },
    invoice: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  } as any;
  const service = new InvoiceService(prisma, new InvoicePdfRenderer());
  let detailSpy: jest.SpyInstance;

  const draftDto = {
    issueDate: '2026-12-05',
    taxableSupplyDate: '2026-12-05',
    dueDate: '2026-12-19',
    customerName: 'Acme',
    customerStreet: 'Ulice 1',
    customerCity: 'Praha',
    customerPostalCode: '11000',
    customerCountryCode: 'CZ',
    items: [
      {
        description: 'Práce',
        quantity: '1',
        unit: 'ks',
        unitPrice: '100',
        vatRate: 0,
      },
    ],
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.subject.findUnique.mockResolvedValue(subject);
    prisma.invoice.create.mockResolvedValue({ id: 'inv-new' });
    detailSpy = jest
      .spyOn(service, 'getInvoiceDetail')
      .mockResolvedValue({ id: 'inv-new' } as any);
  });

  afterEach(() => detailSpy.mockRestore());

  it('creates a draft without a number and without reserving one', async () => {
    await service.createDraft('user-1', draftDto);

    const data = prisma.invoice.create.mock.calls[0][0].data;
    expect(data.invoiceNumber).toBeNull();
    expect(data.variableSymbol).toBe('');
    expect(tx.invoiceNumberSequence.upsert).not.toHaveBeenCalled();
  });

  it('keeps an explicit number and variable symbol of a draft', async () => {
    await service.createDraft('user-1', {
      ...draftDto,
      invoiceNumber: 'FV-1',
      variableSymbol: '777',
    });

    const data = prisma.invoice.create.mock.calls[0][0].data;
    expect(data.invoiceNumber).toBe('FV-1');
    expect(data.variableSymbol).toBe('777');
  });

  it('assigns the next number after the highest existing one on issue', async () => {
    prisma.invoice.findFirst.mockResolvedValue({
      id: 'inv-draft',
      status: 'draft',
      invoiceNumber: null,
      variableSymbol: '',
      issueDate: new Date('2026-12-05T00:00:00.000Z'),
      taxClassification: null,
      customerName: 'Acme',
      customerIco: null,
      customerDic: null,
      customerStreet: 'Ulice 1',
      customerCity: 'Praha',
      customerPostalCode: '11000',
      customerCountryCode: 'CZ',
      reverseChargeCode: null,
      items: [{ vatRate: 0 }],
    });
    tx.invoice.findMany.mockResolvedValue([
      { invoiceNumber: '2026000001' },
      { invoiceNumber: '2026000003' },
      { invoiceNumber: 'FV-1' },
    ]);

    await service.issueInvoice('user-1', 'inv-draft');

    const data = tx.invoice.update.mock.calls[0][0].data;
    expect(data.invoiceNumber).toBe('2026000004');
    expect(data.variableSymbol).toBe('2026000004');
    expect(tx.invoiceNumberSequence.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { currentValue: 4 } }),
    );
    // Odběratel se při vystavení uloží do adresáře (CR-0066).
    expect(tx.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'Acme', subjectId: 'subject-1' }),
      }),
    );
  });

  it('refuses to delete an issued invoice from the middle of the sequence', async () => {
    prisma.invoice.findFirst.mockResolvedValue({
      id: 'inv-2',
      status: 'issued',
      invoiceNumber: '2026000002',
      issueDate: new Date('2026-03-01T00:00:00.000Z'),
    });
    prisma.invoice.findMany.mockResolvedValue([
      { invoiceNumber: '2026000002' },
      { invoiceNumber: '2026000003' },
    ]);

    await expect(service.deleteInvoice('user-1', 'inv-2')).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.invoice.delete).not.toHaveBeenCalled();
  });

  it('deletes the last issued invoice and any draft', async () => {
    prisma.invoice.findFirst.mockResolvedValueOnce({
      id: 'inv-3',
      status: 'issued',
      invoiceNumber: '2026000003',
      issueDate: new Date('2026-03-01T00:00:00.000Z'),
    });
    prisma.invoice.findMany.mockResolvedValue([
      { invoiceNumber: '2026000002' },
      { invoiceNumber: '2026000003' },
    ]);
    await service.deleteInvoice('user-1', 'inv-3');

    prisma.invoice.findFirst.mockResolvedValueOnce({
      id: 'inv-draft',
      status: 'draft',
      invoiceNumber: null,
      issueDate: new Date('2026-03-01T00:00:00.000Z'),
    });
    await service.deleteInvoice('user-1', 'inv-draft');

    expect(prisma.invoice.delete).toHaveBeenCalledTimes(2);
  });
});
