import {
  CustomerData,
  findMatchingCustomer,
  syncCustomerFromInvoice,
} from './customer-sync';

describe('customer sync (CR-0066)', () => {
  const data: CustomerData = {
    name: 'Jana Nováková',
    ico: null,
    dic: null,
    street: 'Dlouhá 1',
    city: 'Hořice',
    postalCode: '50801',
    countryCode: 'CZ',
  };

  it('matches by IČO, or by name ignoring case and diacritics', () => {
    const customers = [
      { id: 'a', name: 'Acme s.r.o.', ico: '12345678' },
      { id: 'b', name: 'JANA NOVAKOVA', ico: null },
    ];
    expect(
      findMatchingCustomer(customers, { name: 'Jiný název', ico: '12345678' })
        ?.id,
    ).toBe('a');
    expect(findMatchingCustomer(customers, data)?.id).toBe('b');
    expect(
      findMatchingCustomer(customers, { name: 'Acme s.r.o.', ico: null }),
    ).toBeUndefined();
  });

  const db = () => ({
    customer: {
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  });

  it('creates a new customer', async () => {
    const tx = db();
    tx.customer.findMany.mockResolvedValue([]);
    const at = new Date('2026-12-01T00:00:00.000Z');
    await syncCustomerFromInvoice(tx as any, 's1', data, at);
    expect(tx.customer.create).toHaveBeenCalledWith({
      data: { ...data, subjectId: 's1', lastInvoicedAt: at },
    });
  });

  it('updates an existing customer from a newer invoice only', async () => {
    const tx = db();
    tx.customer.findMany.mockResolvedValue([
      {
        id: 'b',
        name: 'Jana Nováková',
        ico: null,
        lastInvoicedAt: new Date('2026-11-01T00:00:00.000Z'),
      },
    ]);
    await syncCustomerFromInvoice(
      tx as any,
      's1',
      data,
      new Date('2026-10-01T00:00:00.000Z'),
    );
    expect(tx.customer.update).not.toHaveBeenCalled();

    const newer = new Date('2026-12-01T00:00:00.000Z');
    await syncCustomerFromInvoice(tx as any, 's1', data, newer);
    expect(tx.customer.update).toHaveBeenCalledWith({
      where: { id: 'b' },
      data: { ...data, lastInvoicedAt: newer },
    });
    expect(tx.customer.create).not.toHaveBeenCalled();
  });
});
