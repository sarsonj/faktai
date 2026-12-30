import { Injectable } from '@nestjs/common';
import type { BankPayment, Prisma } from '@prisma/client';
import {
  customerKey,
  knownPayerKey,
  normalizeVs,
  rejectionKey,
  toHalere,
  type IncomingPayment,
  type MatchInput,
  type MatchInvoice,
} from './domain/match-payments';

export type MatchingInvoiceRow = Prisma.InvoiceGetPayload<{
  select: typeof INVOICE_SELECT;
}>;

const INVOICE_SELECT = {
  id: true,
  status: true,
  invoiceNumber: true,
  variableSymbol: true,
  issueDate: true,
  paidAt: true,
  totalWithVat: true,
  customerName: true,
  customerIco: true,
  autoMatchDisabled: true,
  items: {
    select: { description: true },
    orderBy: { position: 'asc' as const },
    take: 1,
  },
} satisfies Prisma.InvoiceSelect;

const toDay = (date: Date) => date.toISOString().slice(0, 10);

function toMatchInvoice(row: MatchingInvoiceRow): MatchInvoice {
  return {
    id: row.id,
    amount: toHalere(row.totalWithVat.toString()),
    variableSymbol: row.variableSymbol,
    issueDate: toDay(row.issueDate),
    customerKey: customerKey(row.customerIco, row.customerName),
    autoMatchDisabled: row.autoMatchDisabled,
  };
}

export function toIncomingPayment(
  row: Pick<
    BankPayment,
    | 'transactionId'
    | 'date'
    | 'amount'
    | 'variableSymbol'
    | 'counterAccount'
    | 'counterBank'
  >,
): IncomingPayment {
  return {
    transactionId: row.transactionId,
    date: toDay(row.date),
    amount: toHalere(row.amount.toString()),
    variableSymbol: row.variableSymbol,
    counterAccount: row.counterAccount,
    counterBank: row.counterBank,
  };
}

/** Načte z databáze vše, co párovací pravidla o subjektu potřebují. */
@Injectable()
export class BankMatchingRepository {
  async load(
    db: Prisma.TransactionClient,
    subjectId: string,
  ): Promise<{
    invoices: Map<string, MatchingInvoiceRow>;
    context: Omit<MatchInput, 'payments'>;
  }> {
    const rows = await db.invoice.findMany({
      where: {
        subjectId,
        OR: [
          { status: 'issued' },
          { status: 'paid', bankPaymentId: null, paidAt: { not: null } },
        ],
      },
      select: INVOICE_SELECT,
      orderBy: [{ issueDate: 'asc' }, { id: 'asc' }],
    });
    const [paid, payers, rejections] = await Promise.all([
      db.invoice.findMany({
        where: { subjectId, status: 'paid' },
        select: { variableSymbol: true },
      }),
      db.knownPayer.findMany({ where: { subjectId } }),
      db.bankPaymentRejection.findMany({ where: { subjectId } }),
    ]);

    const payable = rows.filter((row) => row.totalWithVat.greaterThan(0));
    return {
      invoices: new Map(payable.map((row) => [row.id, row])),
      context: {
        openInvoices: payable
          .filter((row) => row.status === 'issued')
          .map(toMatchInvoice),
        manuallyPaid: payable.flatMap((row) =>
          row.status === 'paid' && row.paidAt
            ? [{ ...toMatchInvoice(row), paidAt: toDay(row.paidAt) }]
            : [],
        ),
        paidSymbols: new Set(
          paid.flatMap((row) => normalizeVs(row.variableSymbol) ?? []),
        ),
        knownPayers: new Set(
          payers.map((payer) =>
            knownPayerKey(payer.payerKey, payer.customerKey),
          ),
        ),
        rejections: new Set(
          rejections.map((item) =>
            rejectionKey(item.transactionId, item.invoiceId),
          ),
        ),
      },
    };
  }
}
