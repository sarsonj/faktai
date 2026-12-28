import type { Prisma } from '@prisma/client';
import { normalizeSearchText } from '../../utils/search';

export type CustomerData = {
  name: string;
  ico: string | null;
  dic: string | null;
  street: string;
  city: string;
  postalCode: string;
  countryCode: string;
};

type CustomerRef = { id: string; name: string; ico: string | null };

/**
 * Najde odběratele v adresáři: podle IČO, a když IČO chybí, podle názvu
 * bez ohledu na velikost písmen a diakritiku (CR-0066).
 */
export function findMatchingCustomer<T extends CustomerRef>(
  customers: T[],
  data: Pick<CustomerData, 'name' | 'ico'>,
): T | undefined {
  if (data.ico) {
    return customers.find((customer) => customer.ico === data.ico);
  }
  const name = normalizeSearchText(data.name);
  return customers.find(
    (customer) => !customer.ico && normalizeSearchText(customer.name) === name,
  );
}

/**
 * Uloží odběratele vystavené faktury do adresáře: existujícího aktualizuje
 * podle poslední faktury, nového založí (CR-0066).
 */
export async function syncCustomerFromInvoice(
  db: Prisma.TransactionClient,
  subjectId: string,
  data: CustomerData,
  invoicedAt: Date,
): Promise<void> {
  if (!data.name.trim()) {
    return;
  }
  const candidates = await db.customer.findMany({
    where: data.ico ? { subjectId, ico: data.ico } : { subjectId, ico: null },
    select: { id: true, name: true, ico: true, lastInvoicedAt: true },
  });
  const existing = findMatchingCustomer(candidates, data);
  if (!existing) {
    await db.customer.create({
      data: { ...data, subjectId, lastInvoicedAt: invoicedAt },
    });
    return;
  }
  // Starší faktura (např. vystavená zpětně) údaje z novější nepřepisuje.
  if (existing.lastInvoicedAt && existing.lastInvoicedAt > invoicedAt) {
    return;
  }
  await db.customer.update({
    where: { id: existing.id },
    data: { ...data, lastInvoicedAt: invoicedAt },
  });
}
