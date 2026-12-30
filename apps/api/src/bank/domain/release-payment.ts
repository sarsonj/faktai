import type { Prisma } from '@prisma/client';
import { customerKey, payerKey } from './match-payments';

type LinkedInvoice = {
  id: string;
  subjectId: string;
  bankPaymentId: string | null;
  customerIco: string | null;
  customerName: string;
};

/**
 * Uživatel vrátil fakturu na neuhrazenou (CR-0070, kap. 5.5): dvojice se
 * zapamatuje jako odmítnutá a účet plátce přestane být u odběratele známý.
 * Volá se před odpojením platby od faktury.
 */
export async function rejectLinkedPayment(
  tx: Prisma.TransactionClient,
  invoice: LinkedInvoice,
): Promise<void> {
  if (!invoice.bankPaymentId) return;
  const payment = await tx.bankPayment.findUnique({
    where: { id: invoice.bankPaymentId },
  });
  if (!payment) return;

  const pair = {
    subjectId: invoice.subjectId,
    transactionId: payment.transactionId,
    invoiceId: invoice.id,
  };
  await tx.bankPaymentRejection.upsert({
    where: { subjectId_transactionId_invoiceId: pair },
    create: pair,
    update: {},
  });

  const payer = payerKey(payment.counterAccount, payment.counterBank);
  if (payer) {
    await tx.knownPayer.deleteMany({
      where: {
        subjectId: invoice.subjectId,
        payerKey: payer,
        customerKey: customerKey(invoice.customerIco, invoice.customerName),
      },
    });
  }
}

/** Smaže spárovanou platbu, která už žádnou fakturu nehradí. */
export async function removeUnusedPayment(
  tx: Prisma.TransactionClient,
  bankPaymentId: string | null,
): Promise<void> {
  if (!bankPaymentId) return;
  await tx.bankPayment.deleteMany({
    where: { id: bankPaymentId, invoices: { none: {} } },
  });
}
