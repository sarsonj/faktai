import type { Customer } from '@prisma/client';

export type CustomerView = {
  id: string;
  name: string;
  ico: string | null;
  dic: string | null;
  street: string;
  city: string;
  postalCode: string;
  countryCode: string;
  lastInvoicedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function mapCustomer(row: Customer): CustomerView {
  return {
    id: row.id,
    name: row.name,
    ico: row.ico,
    dic: row.dic,
    street: row.street,
    city: row.city,
    postalCode: row.postalCode,
    countryCode: row.countryCode,
    lastInvoicedAt: row.lastInvoicedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
