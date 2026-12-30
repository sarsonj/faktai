import { addDaysDateOnly } from '../../utils/date-only';

// Párování příchozích plateb s fakturami (CR-0070, kap. 5.3). Čistá funkce:
// při jakékoli pochybnosti platbu jen navrhne, nikdy neoznačí automaticky.

export type IncomingPayment = {
  transactionId: string;
  /** Kalendářní den pohybu (YYYY-MM-DD). */
  date: string;
  /** Částka v haléřích. */
  amount: number;
  variableSymbol: string | null;
  counterAccount: string | null;
  counterBank: string | null;
};

export type MatchInvoice = {
  id: string;
  /** Částka k úhradě v haléřích. */
  amount: number;
  variableSymbol: string;
  issueDate: string;
  customerKey: string;
  /** Uživatel fakturu vrátil na neuhrazenou – smí se jen navrhovat. */
  autoMatchDisabled: boolean;
};

/** Ručně uhrazená faktura bez vazby na platbu. */
export type PaidInvoice = MatchInvoice & { paidAt: string };

export type Suggestion = {
  transactionId: string;
  /** `choose` = patří k jedné z faktur, `all` = platba je součet všech. */
  mode: 'choose' | 'all';
  invoiceIds: string[];
};

export type MatchInput = {
  payments: IncomingPayment[];
  openInvoices: MatchInvoice[];
  manuallyPaid: PaidInvoice[];
  /** VS všech uhrazených faktur (`normalizeVs`). */
  paidSymbols: Set<string>;
  knownPayers: Set<string>;
  rejections: Set<string>;
};

export type MatchResult = {
  auto: Array<{ transactionId: string; invoiceId: string }>;
  suggestions: Suggestion[];
};

const MANUAL_PAID_TOLERANCE_DAYS = 7;
const MAX_SUM_SIZE = 6;
/** Víc otevřených faktur jednoho odběratele už se na součty nezkouší (počet kombinací). */
const MAX_SUM_INVOICES = 20;

export function toHalere(value: number | string): number {
  return Math.round(Number(value) * 100);
}

export function customerKey(ico: string | null, name: string): string {
  const normalizedIco = ico?.replace(/\s+/g, '');
  return normalizedIco
    ? `ico:${normalizedIco}`
    : `name:${name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('cs')}`;
}

export function payerKey(
  account: string | null,
  bank: string | null,
): string | null {
  return account ? `${account}/${bank ?? ''}` : null;
}

export function knownPayerKey(payer: string, customer: string): string {
  return `${payer}|${customer}`;
}

export function rejectionKey(transactionId: string, invoiceId: string): string {
  return `${transactionId}|${invoiceId}`;
}

export function normalizeVs(value: string | null): string | null {
  return value?.trim().replace(/^0+/, '') || null;
}

function plusDays(isoDate: string, days: number): string {
  return addDaysDateOnly(new Date(`${isoDate}T00:00:00.000Z`), days)
    .toISOString()
    .slice(0, 10);
}

type Decision =
  | { kind: 'auto'; invoiceId: string }
  | { kind: 'suggest'; mode: Suggestion['mode']; invoiceIds: string[] }
  | null;

export function matchPayments(input: MatchInput): MatchResult {
  const decisions = input.payments.map((payment) => ({
    payment,
    decision: decide(payment, input),
  }));

  // Jedna faktura a víc plateb, které by ji uhradily → rozhodne uživatel.
  const autoCounts = new Map<string, number>();
  for (const { decision } of decisions) {
    if (decision?.kind === 'auto') {
      autoCounts.set(
        decision.invoiceId,
        (autoCounts.get(decision.invoiceId) ?? 0) + 1,
      );
    }
  }

  const result: MatchResult = { auto: [], suggestions: [] };
  for (const { payment, decision } of decisions) {
    if (!decision) continue;
    const { transactionId } = payment;
    if (decision.kind === 'suggest') {
      result.suggestions.push({
        transactionId,
        mode: decision.mode,
        invoiceIds: decision.invoiceIds,
      });
    } else if (autoCounts.get(decision.invoiceId) === 1) {
      result.auto.push({ transactionId, invoiceId: decision.invoiceId });
    } else {
      result.suggestions.push({
        transactionId,
        mode: 'choose',
        invoiceIds: [decision.invoiceId],
      });
    }
  }
  return result;
}

function decide(payment: IncomingPayment, input: MatchInput): Decision {
  const allowed = (invoice: MatchInvoice) =>
    !input.rejections.has(rejectionKey(payment.transactionId, invoice.id));
  const open = input.openInvoices.filter(allowed);
  const paymentVs = normalizeVs(payment.variableSymbol);
  const vsMatches = open.filter(
    (invoice) =>
      paymentVs !== null && normalizeVs(invoice.variableSymbol) === paymentVs,
  );

  // Ručně uhrazené faktury, ke kterým platba také může patřit.
  const explainedBy = input.manuallyPaid.filter(
    (invoice) =>
      allowed(invoice) &&
      invoice.amount === payment.amount &&
      invoice.issueDate <= payment.date &&
      payment.date <= plusDays(invoice.paidAt, MANUAL_PAID_TOLERANCE_DAYS),
  );

  // 1) VS i částka
  const exact = vsMatches.filter(
    (invoice) => invoice.amount === payment.amount,
  );
  // Opakovaný VS: stejně dobře může jít o úhradu té ručně uhrazené.
  const sameVsPaid = explainedBy.some(
    (invoice) => normalizeVs(invoice.variableSymbol) === paymentVs,
  );
  if (exact.length === 1 && !exact[0].autoMatchDisabled && !sameVsPaid) {
    return { kind: 'auto', invoiceId: exact[0].id };
  }

  // Ostatní pravidla neberou platby starší než vystavení faktury.
  const eligible = open.filter((invoice) => invoice.issueDate <= payment.date);
  const vsEligible = vsMatches.filter((invoice) => eligible.includes(invoice));
  const sameAmount = [
    ...new Set([
      ...exact,
      ...eligible.filter((invoice) => invoice.amount === payment.amount),
    ]),
  ];
  const payer = payerKey(payment.counterAccount, payment.counterBank);
  const isKnownFor = (invoice: MatchInvoice) =>
    payer !== null &&
    input.knownPayers.has(knownPayerKey(payer, invoice.customerKey));

  if (sameAmount.length > 0) {
    const [only] = sameAmount;
    // VS jiné faktury, i uhrazené: může jít o její dvojí zaplacení.
    const vsPointsElsewhere =
      vsMatches.some((invoice) => !sameAmount.includes(invoice)) ||
      (paymentVs !== null && input.paidSymbols.has(paymentVs));
    // 2) částka a známý plátce
    if (
      sameAmount.length === 1 &&
      !only.autoMatchDisabled &&
      isKnownFor(only) &&
      !vsPointsElsewhere &&
      explainedBy.length === 0
    ) {
      return { kind: 'auto', invoiceId: only.id };
    }
    // 3) jen částka
    return {
      kind: 'suggest',
      mode: 'choose',
      invoiceIds: [
        ...new Set(
          [...sameAmount, ...vsEligible, ...explainedBy].map((i) => i.id),
        ),
      ],
    };
  }

  // 4) součet více faktur jednoho odběratele
  const sum = findUniqueSum(eligible, payment.amount);
  if (sum) {
    return { kind: 'suggest', mode: 'all', invoiceIds: sum };
  }

  // 5) jiná částka, ale víme, čeho se platba týká
  if (explainedBy.length > 0) return null;
  if (vsEligible.length > 0) {
    return {
      kind: 'suggest',
      mode: 'choose',
      invoiceIds: vsEligible.map((invoice) => invoice.id),
    };
  }
  const fromPayer = eligible.filter(isKnownFor);
  if (fromPayer.length === 1) {
    return { kind: 'suggest', mode: 'choose', invoiceIds: [fromPayer[0].id] };
  }
  return null;
}

/** Jediná kombinace 2–6 faktur jednoho odběratele s daným součtem, jinak null. */
function findUniqueSum(
  invoices: MatchInvoice[],
  target: number,
): string[] | null {
  const byCustomer = new Map<string, MatchInvoice[]>();
  for (const invoice of invoices) {
    if (invoice.amount >= target) continue;
    const group = byCustomer.get(invoice.customerKey) ?? [];
    group.push(invoice);
    byCustomer.set(invoice.customerKey, group);
  }

  const found: string[][] = [];
  for (const group of byCustomer.values()) {
    if (group.length < 2 || group.length > MAX_SUM_INVOICES) continue;
    const walk = (start: number, rest: number, picked: string[]): void => {
      if (found.length > 1) return;
      if (rest === 0 && picked.length >= 2) {
        found.push(picked);
        return;
      }
      if (picked.length === MAX_SUM_SIZE) return;
      for (let index = start; index < group.length; index += 1) {
        const { amount, id } = group[index];
        if (amount <= rest) walk(index + 1, rest - amount, [...picked, id]);
      }
    };
    walk(0, target, []);
  }
  return found.length === 1 ? found[0] : null;
}
