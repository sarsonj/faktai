import { InvoiceService } from './invoice.service';
import { InvoicePdfRenderer } from './pdf/invoice-pdf.renderer';

describe('InvoiceService', () => {
  const prisma = {
    subject: {
      findUnique: jest.fn(),
    },
    invoice: {
      count: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  } as any;

  const service = new InvoiceService(prisma, new InvoicePdfRenderer());

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns empty list when user has no subject', async () => {
    prisma.subject.findUnique.mockResolvedValue(null);
    prisma.$queryRaw.mockResolvedValue([]);

    const result = await service.listInvoices('user-1', {
      status: 'all',
      page: 1,
      pageSize: 10,
    });

    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
    expect(result.availableYears).toEqual([]);
  });

  it('maps issued invoice older than today as overdue', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.$queryRaw.mockResolvedValue([{ year: 2026 }, { year: 2025 }]);
    prisma.invoice.count.mockResolvedValue(1);
    prisma.invoice.findMany.mockResolvedValue([
      {
        id: 'inv-1',
        invoiceNumber: '20260001',
        status: 'issued',
        customerName: 'Acme',
        issueDate: new Date('2026-01-01T00:00:00.000Z'),
        dueDate: new Date('2026-01-10T00:00:00.000Z'),
        totalWithoutVat: 100,
        totalWithVat: 121,
        paidAt: null,
        note: 'Test',
        items: [{ description: 'Servisní balíček' }],
      },
    ]);

    const result = await service.listInvoices('user-1', {
      status: 'all',
      page: 1,
      pageSize: 10,
    });

    expect(result.items[0].status).toBe('overdue');
    expect(result.items[0].description).toBe('Servisní balíček');
    expect(result.availableYears).toEqual([2026, 2025]);
  });

  it('returns status counts for the whole year independent of the status filter', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.$queryRaw.mockResolvedValue([{ year: 2026 }]);
    prisma.invoice.groupBy.mockResolvedValue([
      { status: 'draft', _count: { _all: 1 } },
      { status: 'issued', _count: { _all: 5 } },
      { status: 'paid', _count: { _all: 2 } },
    ]);
    // první count = po splatnosti, druhý = total v transakci
    prisma.invoice.count.mockResolvedValueOnce(4).mockResolvedValueOnce(2);
    prisma.invoice.findMany.mockResolvedValue([]);

    const result = await service.listInvoices('user-1', {
      status: 'paid',
      page: 1,
      pageSize: 10,
      year: 2026,
    });

    expect(result.statusCounts).toEqual({
      all: 8,
      draft: 1,
      unpaid: 5,
      overdue: 4,
      paid: 2,
    });
    expect(
      prisma.invoice.groupBy.mock.calls[0][0].where.status,
    ).toBeUndefined();
  });

  it('filters list by selected year', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.$queryRaw.mockResolvedValue([{ year: 2026 }, { year: 2025 }]);
    prisma.invoice.count.mockResolvedValue(0);
    prisma.invoice.findMany.mockResolvedValue([]);

    await service.listInvoices('user-1', {
      status: 'all',
      page: 1,
      pageSize: 10,
      year: 2025,
    });

    expect(prisma.invoice.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          issueDate: expect.objectContaining({
            gte: new Date(Date.UTC(2025, 0, 1)),
            lt: new Date(Date.UTC(2026, 0, 1)),
          }),
        }),
      }),
    );
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          items: expect.objectContaining({
            select: { description: true },
            orderBy: { position: 'asc' },
            take: 1,
          }),
        }),
      }),
    );
  });

  it('marks issued invoice as paid with explicit date', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.invoice.findFirst.mockResolvedValue({
      id: 'inv-1',
      subjectId: 'subject-1',
      status: 'issued',
      paidAt: null,
      items: [],
    });
    const detailSpy = jest
      .spyOn(service, 'getInvoiceDetail')
      .mockResolvedValue({ id: 'inv-1' } as any);

    await service.markInvoicePaid('user-1', 'inv-1', '2026-02-10');

    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv-1', status: 'issued' },
        data: expect.objectContaining({
          status: 'paid',
          paidAt: expect.any(Date),
        }),
      }),
    );
    const paidAtDate = prisma.invoice.update.mock.calls[0][0].data
      .paidAt as Date;
    expect(paidAtDate.toISOString().startsWith('2026-02-10')).toBe(true);
    detailSpy.mockRestore();
  });

  it('does not overwrite paid date when already paid and no date provided', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.invoice.findFirst.mockResolvedValue({
      id: 'inv-1',
      subjectId: 'subject-1',
      status: 'paid',
      paidAt: new Date('2026-02-11T00:00:00.000Z'),
      items: [],
    });
    const detailSpy = jest
      .spyOn(service, 'getInvoiceDetail')
      .mockResolvedValue({ id: 'inv-1' } as any);

    await service.markInvoicePaid('user-1', 'inv-1');

    expect(prisma.invoice.update).not.toHaveBeenCalled();
    detailSpy.mockRestore();
  });

  it('updates paid date when already paid and explicit date is provided', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.invoice.findFirst.mockResolvedValue({
      id: 'inv-1',
      subjectId: 'subject-1',
      status: 'paid',
      paidAt: new Date('2026-02-11T00:00:00.000Z'),
      items: [],
    });
    const detailSpy = jest
      .spyOn(service, 'getInvoiceDetail')
      .mockResolvedValue({ id: 'inv-1' } as any);

    await service.markInvoicePaid('user-1', 'inv-1', '2026-02-12');

    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'inv-1', status: 'paid' },
        data: expect.objectContaining({
          status: 'paid',
          paidAt: expect.any(Date),
        }),
      }),
    );
    const paidAtDate = prisma.invoice.update.mock.calls[0][0].data
      .paidAt as Date;
    expect(paidAtDate.toISOString().startsWith('2026-02-12')).toBe(true);
    detailSpy.mockRestore();
  });

  it('returns next automatic number as preview without reservation side effects', async () => {
    prisma.subject.findUnique.mockResolvedValue({ id: 'subject-1' });
    prisma.invoice.findMany.mockResolvedValue([
      { invoiceNumber: '2026000001' },
      { invoiceNumber: '2026000015' },
      { invoiceNumber: 'FV-2026-1' },
      { invoiceNumber: '20261234567' },
    ]);

    const result = await service.reserveInvoiceNumber('user-1', '2026-02-14');

    expect(result.invoiceNumber).toBe('2026000016');
  });

  it('refreshes supplier snapshot from current subject settings', async () => {
    prisma.subject.findUnique.mockResolvedValue({
      id: 'subject-1',
      firstName: 'Jan',
      lastName: 'Novak',
      businessName: 'Jan Novak IT',
      ico: '60142294',
      dic: 'CZ60142294',
      street: 'Nova 1',
      city: 'Praha',
      postalCode: '11000',
      countryCode: 'CZ',
      bankAccountPrefix: '19',
      bankAccountNumber: '1234567890',
      bankCode: '2010',
      isVatPayer: true,
    });
    prisma.invoice.findFirst.mockResolvedValue({
      id: 'inv-1',
      subjectId: 'subject-1',
      status: 'issued',
      items: [],
      subject: {
        firstName: 'Jan',
        lastName: 'Novak',
        businessName: 'Jan Novak IT',
        ico: '60142294',
        dic: 'CZ60142294',
        street: 'Nova 1',
        city: 'Praha',
        postalCode: '11000',
        countryCode: 'CZ',
        bankAccountPrefix: '19',
        bankAccountNumber: '1234567890',
        bankCode: '2010',
        isVatPayer: true,
      },
    });
    const detailSpy = jest
      .spyOn(service, 'getInvoiceDetail')
      .mockResolvedValue({ id: 'inv-1' } as any);

    await service.refreshSupplierSnapshot('user-1', 'inv-1');

    expect(prisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: {
        supplierSnapshot: expect.objectContaining({
          bankAccountPrefix: '19',
          bankAccountNumber: '1234567890',
          bankCode: '2010',
        }),
      },
    });
    detailSpy.mockRestore();
  });
});
