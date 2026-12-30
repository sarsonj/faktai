import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { BankPayment, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  BankMatchingRepository,
  toIncomingPayment,
  type MatchingInvoiceRow,
} from './bank-matching.repository';
import {
  customerKey,
  matchPayments,
  payerKey,
  toHalere,
  type Suggestion,
} from './domain/match-payments';

export type BankPaymentSuggestion = {
  id: string;
  date: string;
  amount: string;
  counterAccount: string | null;
  counterName: string | null;
  variableSymbol: string | null;
  message: string | null;
  mode: Suggestion['mode'];
  invoices: Array<{
    id: string;
    invoiceNumber: string | null;
    customerName: string;
    description: string;
    totalWithVat: string;
    variableSymbolMatches: boolean;
    /** Už je uhrazená ručně – potvrzení jen doplní vazbu na platbu. */
    alreadyPaid: boolean;
    /** Platba minus částka faktury (u součtu vždy 0). */
    difference: string;
  }>;
};

type LoadedSuggestion = {
  payment: BankPayment;
  mode: Suggestion['mode'];
  invoices: MatchingInvoiceRow[];
};

const STALE_MESSAGE =
  'Návrh už neplatí, faktura se mezitím změnila. Obnovte prosím stránku.';

@Injectable()
export class BankPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: BankMatchingRepository,
  ) {}

  private async getSubjectId(userId: string): Promise<string> {
    const subject = await this.prisma.subject.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!subject) throw new NotFoundException('Subjekt nenalezen.');
    return subject.id;
  }

  /** Návrhy se počítají z aktuálního stavu faktur, ne z poslední kontroly. */
  private async loadSuggestions(
    db: Prisma.TransactionClient,
    subjectId: string,
  ): Promise<LoadedSuggestion[]> {
    const payments = await db.bankPayment.findMany({
      where: { subjectId, status: 'suggested' },
      orderBy: [{ date: 'desc' }, { transactionId: 'desc' }],
    });
    if (payments.length === 0) return [];
    const { invoices, context } = await this.repository.load(db, subjectId);
    const result = matchPayments({
      ...context,
      payments: payments.map(toIncomingPayment),
    });
    const byTransaction = new Map<string, Suggestion>(
      result.suggestions.map((item) => [item.transactionId, item]),
    );
    // Mezitím jednoznačná platba: označí ji příští kontrola, nebo hned uživatel.
    for (const { transactionId, invoiceId } of result.auto) {
      byTransaction.set(transactionId, {
        transactionId,
        mode: 'choose',
        invoiceIds: [invoiceId],
      });
    }
    return payments.flatMap((payment) => {
      const suggestion = byTransaction.get(payment.transactionId);
      if (!suggestion) return [];
      return [
        {
          payment,
          mode: suggestion.mode,
          invoices: suggestion.invoiceIds.map((id) => invoices.get(id)!),
        },
      ];
    });
  }

  async listSuggestions(userId: string): Promise<BankPaymentSuggestion[]> {
    const subjectId = await this.getSubjectId(userId);
    const suggestions = await this.loadSuggestions(this.prisma, subjectId);
    return suggestions.map(({ payment, mode, invoices }) => {
      const paidVs = payment.variableSymbol?.replace(/^0+/, '');
      return {
        id: payment.id,
        date: payment.date.toISOString(),
        amount: payment.amount.toString(),
        counterAccount: payerKey(payment.counterAccount, payment.counterBank),
        counterName: payment.counterName,
        variableSymbol: payment.variableSymbol,
        message: payment.message,
        mode,
        invoices: invoices.map((invoice) => ({
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          customerName: invoice.customerName,
          description: invoice.items[0]?.description ?? '',
          totalWithVat: invoice.totalWithVat.toString(),
          variableSymbolMatches:
            !!paidVs && invoice.variableSymbol.replace(/^0+/, '') === paidVs,
          alreadyPaid: invoice.status === 'paid',
          difference:
            mode === 'all'
              ? '0'
              : payment.amount.minus(invoice.totalWithVat).toString(),
        })),
      };
    });
  }

  async confirm(
    userId: string,
    paymentId: string,
    invoiceIds: string[],
  ): Promise<void> {
    const subjectId = await this.getSubjectId(userId);
    await this.prisma.$transaction(async (tx) => {
      const suggestion = await this.getSuggestion(tx, subjectId, paymentId);
      const { payment, mode, invoices } = suggestion;
      const chosen = invoices.filter((item) => invoiceIds.includes(item.id));
      const expected = mode === 'all' ? invoices.length : 1;
      if (
        chosen.length !== invoiceIds.length ||
        chosen.length !== expected ||
        new Set(invoiceIds).size !== invoiceIds.length
      ) {
        throw new BadRequestException(
          mode === 'all'
            ? 'Platba hradí všechny navržené faktury najednou.'
            : 'Vyberte jednu z navržených faktur.',
        );
      }

      for (const invoice of chosen) {
        // Podmínka na stav hlídá souběh s ruční úhradou nebo jinou kontrolou.
        const { count } = await tx.invoice.updateMany({
          where: {
            id: invoice.id,
            subjectId,
            status: invoice.status,
            bankPaymentId: null,
          },
          data:
            invoice.status === 'paid'
              ? { bankPaymentId: payment.id }
              : {
                  bankPaymentId: payment.id,
                  status: 'paid',
                  paidAt: payment.date,
                },
        });
        if (count !== 1) throw new ConflictException(STALE_MESSAGE);
      }
      await tx.bankPayment.update({
        where: { id: payment.id },
        data: { status: 'matched', matchedBy: 'confirmed' },
      });

      // Účet plátce se zapamatuje jen u potvrzení, kde částka přesně sedí.
      const total = chosen.reduce(
        (sum, item) => sum + toHalere(item.totalWithVat.toString()),
        0,
      );
      const payer = payerKey(payment.counterAccount, payment.counterBank);
      if (payer && total === toHalere(payment.amount.toString())) {
        const known = {
          subjectId,
          payerKey: payer,
          customerKey: customerKey(
            chosen[0].customerIco,
            chosen[0].customerName,
          ),
        };
        await tx.knownPayer.upsert({
          where: { subjectId_payerKey_customerKey: known },
          create: known,
          update: {},
        });
      }
    });
  }

  /** Platba k nabízeným fakturám nepatří; k jiným se spárovat může. */
  async reject(
    userId: string,
    paymentId: string,
    invoiceIds: string[],
  ): Promise<void> {
    const subjectId = await this.getSubjectId(userId);
    await this.prisma.$transaction(async (tx) => {
      const { payment, invoices } = await this.getSuggestion(
        tx,
        subjectId,
        paymentId,
      );
      // Uživatel odmítá jen to, co viděl; návrh se mezitím mohl přepočítat.
      const shown = new Set(invoiceIds);
      if (
        shown.size !== invoices.length ||
        invoices.some((invoice) => !shown.has(invoice.id))
      ) {
        throw new ConflictException(STALE_MESSAGE);
      }
      for (const invoice of invoices) {
        const pair = {
          subjectId,
          transactionId: payment.transactionId,
          invoiceId: invoice.id,
        };
        await tx.bankPaymentRejection.upsert({
          where: { subjectId_transactionId_invoiceId: pair },
          create: pair,
          update: {},
        });
      }
      // Pokud platba odpovídá i jiné faktuře, zůstane dál k potvrzení.
      const rest = await this.loadSuggestions(tx, subjectId);
      if (!rest.some((item) => item.payment.id === payment.id)) {
        await tx.bankPayment.delete({ where: { id: payment.id } });
      }
    });
  }

  private async getSuggestion(
    tx: Prisma.TransactionClient,
    subjectId: string,
    paymentId: string,
  ): Promise<LoadedSuggestion> {
    const payment = await tx.bankPayment.findFirst({
      where: { id: paymentId, subjectId },
      select: { id: true },
    });
    if (!payment) throw new NotFoundException('Platba nenalezena.');
    const suggestions = await this.loadSuggestions(tx, subjectId);
    const suggestion = suggestions.find(
      (item) => item.payment.id === paymentId,
    );
    if (!suggestion) throw new ConflictException(STALE_MESSAGE);
    return suggestion;
  }
}
