import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  type BankConnection,
  type BankPayment,
  type Subject,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { addDaysDateOnly, todayDateOnly } from '../utils/date-only';
import {
  BankMatchingRepository,
  toIncomingPayment,
} from './bank-matching.repository';
import { matchPayments } from './domain/match-payments';
import { FioClient, FioError } from './fio/fio-client';
import type { FioStatement } from './fio/parse-statement';
import { decryptToken, encryptToken, parseTokenKey } from './token-cipher';

/** Fio vydá bez další autorizace pohyby mladší 90 dní. */
const WINDOW_DAYS = 89;
const TOKEN_FAILURES_LIMIT = 3;
const REENTER_TOKEN = 'Uložený token nejde přečíst. Vložte ho prosím znovu.';

export type BankConnectionInfo = {
  /** Server má nastavený BANK_TOKEN_KEY. */
  available: boolean;
  connection: {
    accountNumber: string;
    bankCode: string;
    tokenHint: string;
    status: BankConnection['status'];
    lastCheckedAt: string | null;
    lastSuccessAt: string | null;
    lastError: string | null;
    /** Účet tokenu je stejný jako účet na fakturách. */
    matchesInvoiceAccount: boolean;
  } | null;
};

type BankTransaction = Pick<
  BankPayment,
  | 'transactionId'
  | 'date'
  | 'amount'
  | 'counterAccount'
  | 'counterBank'
  | 'counterName'
  | 'variableSymbol'
  | 'message'
>;

export type BankSyncResult = { paid: number; suggested: number };

@Injectable()
export class BankConnectionService {
  private readonly logger = new Logger(BankConnectionService.name);
  private readonly key: Buffer | null;
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly fio: FioClient,
    private readonly repository: BankMatchingRepository,
    config: ConfigService,
  ) {
    const raw = config.get<string>('BANK_TOKEN_KEY');
    this.key = parseTokenKey(raw);
    if (!this.key) {
      this.logger.warn(
        raw
          ? 'Napojení banky je vypnuté: BANK_TOKEN_KEY není 32 bajtů v base64.'
          : 'Napojení banky je vypnuté (BANK_TOKEN_KEY není nastaven).',
      );
    }
  }

  get available(): boolean {
    return this.key !== null;
  }

  private requireKey(): Buffer {
    if (!this.key) {
      throw new ServiceUnavailableException(
        'Napojení banky není na serveru zapnuté.',
      );
    }
    return this.key;
  }

  private async getSubject(userId: string): Promise<Subject> {
    const subject = await this.prisma.subject.findUnique({ where: { userId } });
    if (!subject) throw new NotFoundException('Subjekt nenalezen.');
    return subject;
  }

  async getInfo(userId: string): Promise<BankConnectionInfo> {
    const subject = await this.getSubject(userId);
    const row = await this.prisma.bankConnection.findUnique({
      where: { subjectId: subject.id },
    });
    return {
      available: this.available,
      connection: row && {
        accountNumber: row.accountNumber,
        bankCode: row.bankCode,
        tokenHint: row.tokenHint,
        status: row.status,
        lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
        lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
        lastError: row.lastError,
        matchesInvoiceAccount: isInvoiceAccount(subject, row),
      },
    };
  }

  /**
   * Token se vyzkouší rovnou stažením celého okna a výpis se hned zpracuje –
   * druhý dotaz by narazil na limit Fia 30 sekund.
   */
  async connect(userId: string, token: string): Promise<BankConnectionInfo> {
    const key = this.requireKey();
    const subject = await this.getSubject(userId);
    await this.exclusively(subject.id, async () => {
      const statement = await this.download(token).catch((error: unknown) => {
        throw toHttpError(error, true);
      });
      if (statement.currency !== 'CZK') {
        throw new BadRequestException(
          `Účet je vedený v ${statement.currency}. Zatím umíme jen korunové účty.`,
        );
      }
      const now = new Date();
      const data = {
        tokenEncrypted: encryptToken(token, key, subject.id),
        tokenHint: token.slice(-4),
        accountNumber: statement.accountNumber,
        bankCode: statement.bankCode,
        status: 'active' as const,
        tokenFailures: 0,
        lastCheckedAt: now,
        lastSuccessAt: now,
        lastError: null,
      };
      await this.prisma.bankConnection.upsert({
        where: { subjectId: subject.id },
        create: { subjectId: subject.id, ...data },
        update: data,
      });
      await this.process(subject.id, statement);
    });
    return this.getInfo(userId);
  }

  async disconnect(userId: string): Promise<void> {
    const subject = await this.getSubject(userId);
    await this.exclusively(subject.id, () =>
      this.prisma.$transaction([
        this.prisma.bankConnection.deleteMany({
          where: { subjectId: subject.id },
        }),
        this.prisma.bankPayment.deleteMany({
          where: { subjectId: subject.id, status: 'suggested' },
        }),
      ]),
    );
  }

  /** „Zkontrolovat teď“ z webu. */
  async syncNow(userId: string): Promise<BankSyncResult> {
    this.requireKey();
    const subject = await this.getSubject(userId);
    try {
      return await this.sync(subject.id);
    } catch (error) {
      throw toHttpError(error, false);
    }
  }

  /** Pravidelná kontrola všech připojení, jedno po druhém. */
  async syncAll(): Promise<void> {
    if (!this.available) return;
    const connections = await this.prisma.bankConnection.findMany({
      select: { subjectId: true },
      orderBy: { createdAt: 'asc' },
    });
    for (const { subjectId } of connections) {
      try {
        const { paid, suggested } = await this.sync(subjectId);
        if (paid > 0) {
          this.logger.log(
            `Fio: uhrazeno ${paid}, k potvrzení ${suggested} (${subjectId})`,
          );
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'chyba';
        this.logger.warn(`Fio: kontrola selhala (${subjectId}): ${reason}`);
      }
    }
  }

  private async sync(subjectId: string): Promise<BankSyncResult> {
    const key = this.requireKey();
    return this.exclusively(subjectId, async () => {
      const connection = await this.prisma.bankConnection.findUnique({
        where: { subjectId },
      });
      if (!connection) throw new NotFoundException('Banka není připojená.');

      let token: string;
      try {
        token = decryptToken(connection.tokenEncrypted, key, subjectId);
      } catch {
        await this.prisma.bankConnection.update({
          where: { subjectId },
          data: {
            status: 'token_invalid',
            lastCheckedAt: new Date(),
            lastError: REENTER_TOKEN,
          },
        });
        throw new ConflictException(REENTER_TOKEN);
      }

      try {
        const statement = await this.download(token);
        if (statement.accountNumber !== connection.accountNumber) {
          throw new FioError('format');
        }
        const result = await this.process(subjectId, statement);
        const now = new Date();
        await this.prisma.bankConnection.update({
          where: { subjectId },
          data: {
            status: 'active',
            tokenFailures: 0,
            lastCheckedAt: now,
            lastSuccessAt: now,
            lastError: null,
          },
        });
        return result;
      } catch (error) {
        await this.recordFailure(connection, error);
        throw error;
      }
    });
  }

  private async recordFailure(
    connection: BankConnection,
    error: unknown,
  ): Promise<void> {
    // Limit 30 sekund není chyba napojení.
    if (error instanceof FioError && error.kind === 'rate_limit') return;
    const isToken = error instanceof FioError && error.kind === 'token';
    const tokenFailures = isToken ? connection.tokenFailures + 1 : 0;
    await this.prisma.bankConnection.update({
      where: { id: connection.id },
      data: {
        lastCheckedAt: new Date(),
        lastError:
          error instanceof FioError
            ? error.message
            : 'Zpracování plateb selhalo.',
        // Výpadek banky o platnosti tokenu nic neříká, stav se nemění.
        ...(isToken && {
          tokenFailures,
          ...(tokenFailures >= TOKEN_FAILURES_LIMIT && {
            status: 'token_invalid' as const,
          }),
        }),
      },
    });
  }

  private download(token: string): Promise<FioStatement> {
    const day = (date: Date) => date.toISOString().slice(0, 10);
    return this.fio.fetchStatement(
      token,
      day(windowStart()),
      day(todayDateOnly()),
    );
  }

  /** Spáruje výpis s fakturami. Celé v jedné transakci, opakování nic nezmění. */
  private async process(
    subjectId: string,
    statement: FioStatement,
  ): Promise<BankSyncResult> {
    const { accountNumber } = statement;
    const incoming = new Map<string, BankTransaction>(
      statement.transactions
        .filter((item) => item.currency === 'CZK' && item.amount > 0)
        .map((item) => [
          item.id,
          {
            transactionId: item.id,
            date: new Date(`${item.date}T00:00:00.000Z`),
            amount: new Prisma.Decimal(item.amount).toDecimalPlaces(2),
            counterAccount: item.counterAccount,
            counterBank: item.counterBank,
            counterName: item.counterName,
            variableSymbol: item.variableSymbol,
            message: item.message,
          },
        ]),
    );

    return this.prisma.$transaction(
      async (tx) => {
        // Pojistka: platba bez faktury by se už nikdy nepárovala.
        await tx.bankPayment.deleteMany({
          where: { subjectId, status: 'matched', invoices: { none: {} } },
        });
        const stored = await tx.bankPayment.findMany({
          where: { subjectId, accountNumber },
        });
        for (const row of stored) {
          if (row.status === 'matched') {
            incoming.delete(row.transactionId);
          } else if (row.date < windowStart()) {
            // Nepotvrzená platba starší než okno Fia se nesmí ztratit.
            incoming.set(row.transactionId, pickTransaction(row));
          }
        }

        const save = (
          item: BankTransaction,
          state:
            | { status: 'matched'; matchedBy: 'auto' }
            | { status: 'suggested'; matchedBy: null },
        ) =>
          tx.bankPayment.upsert({
            where: {
              subjectId_accountNumber_transactionId: {
                subjectId,
                accountNumber,
                transactionId: item.transactionId,
              },
            },
            create: { subjectId, accountNumber, ...item, ...state },
            update: state,
          });

        // Opakuje se, dokud je co uhradit: úhrada jedné faktury může
        // rozhodnout o další platbě a nemá se čekat na příští kontrolu.
        let paid = 0;
        for (;;) {
          const { context } = await this.repository.load(tx, subjectId);
          const result = matchPayments({
            ...context,
            payments: [...incoming.values()].map(toIncomingPayment),
          });
          if (result.auto.length === 0) {
            const suggested = result.suggestions.map((s) => s.transactionId);
            for (const id of suggested) {
              await save(incoming.get(id)!, {
                status: 'suggested',
                matchedBy: null,
              });
            }
            await tx.bankPayment.deleteMany({
              where: {
                subjectId,
                status: 'suggested',
                NOT: { accountNumber, transactionId: { in: suggested } },
              },
            });
            return { paid, suggested: suggested.length };
          }

          for (const { transactionId, invoiceId } of result.auto) {
            const payment = await save(incoming.get(transactionId)!, {
              status: 'matched',
              matchedBy: 'auto',
            });
            const { count } = await tx.invoice.updateMany({
              where: {
                id: invoiceId,
                subjectId,
                status: 'issued',
                bankPaymentId: null,
              },
              data: {
                status: 'paid',
                paidAt: payment.date,
                bankPaymentId: payment.id,
              },
            });
            if (count !== 1) {
              throw new Error('Faktura se během párování změnila.');
            }
            incoming.delete(transactionId);
            paid += 1;
          }
        }
      },
      { timeout: 30_000 },
    );
  }

  /** V jednu chvíli běží pro subjekt jen jedna kontrola nebo změna připojení. */
  private async exclusively<T>(
    subjectId: string,
    action: () => Promise<T>,
  ): Promise<T> {
    if (this.running.has(subjectId)) {
      throw new ConflictException('Kontrola plateb právě probíhá.');
    }
    this.running.add(subjectId);
    try {
      return await action();
    } finally {
      this.running.delete(subjectId);
    }
  }
}

function windowStart(): Date {
  return addDaysDateOnly(todayDateOnly(), -WINDOW_DAYS);
}

function pickTransaction(row: BankPayment): BankTransaction {
  return {
    transactionId: row.transactionId,
    date: row.date,
    amount: row.amount,
    counterAccount: row.counterAccount,
    counterBank: row.counterBank,
    counterName: row.counterName,
    variableSymbol: row.variableSymbol,
    message: row.message,
  };
}

function isInvoiceAccount(
  subject: Subject,
  connection: { accountNumber: string; bankCode: string },
): boolean {
  const strip = (value: string) => value.replace(/^0+/, '');
  return (
    !strip(subject.bankAccountPrefix ?? '') &&
    strip(subject.bankAccountNumber) === strip(connection.accountNumber) &&
    subject.bankCode === connection.bankCode
  );
}

function toHttpError(error: unknown, isNewToken: boolean): unknown {
  if (!(error instanceof FioError)) return error;
  switch (error.kind) {
    case 'token':
      return new BadRequestException(
        isNewToken
          ? 'Token neplatí. Nový token začne fungovat až 5 minut po založení.'
          : 'Fio token odmítlo. Zkontrolujte jeho platnost v internetbankingu.',
      );
    case 'rate_limit':
      return new ConflictException(error.message);
    default:
      return new ServiceUnavailableException(error.message);
  }
}
