import { todayDateOnly } from '../../utils/date-only';

// Odpověď Fio API `transactions.json` → výpis (CR-0070). Čísla sloupců viz
// API Bankovnictví, kap. „Struktura TransactionList“.

export type FioTransaction = {
  id: string;
  /** Kalendářní den pohybu v ČR (YYYY-MM-DD). */
  date: string;
  amount: number;
  currency: string;
  counterAccount: string | null;
  counterBank: string | null;
  counterName: string | null;
  variableSymbol: string | null;
  message: string | null;
};

export type FioStatement = {
  accountNumber: string;
  bankCode: string;
  currency: string;
  transactions: FioTransaction[];
};

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toText(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return String(value).trim() || null;
}

function column(row: Json, id: number): unknown {
  const cell = row[`column${id}`];
  return isObject(cell) ? cell.value : null;
}

/** Text `2026-12-30+0100` i časová značka v ms → český kalendářní den. */
function toDay(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return todayDateOnly(new Date(value)).toISOString().slice(0, 10);
  }
  const match =
    typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(value) : null;
  return match ? match[0] : null;
}

/** Vrací null, když odpověď nemá očekávaný tvar. */
export function parseFioStatement(json: unknown): FioStatement | null {
  const statement = isObject(json) ? json.accountStatement : null;
  if (!isObject(statement) || !isObject(statement.info)) return null;
  const accountNumber = toText(statement.info.accountId);
  const bankCode = toText(statement.info.bankId);
  const currency = toText(statement.info.currency);
  if (!accountNumber || !bankCode || !currency) return null;

  const list = isObject(statement.transactionList)
    ? statement.transactionList.transaction
    : [];
  if (list !== undefined && list !== null && !Array.isArray(list)) return null;

  const transactions: FioTransaction[] = [];
  for (const row of (list ?? []) as unknown[]) {
    if (!isObject(row)) return null;
    const id = toText(column(row, 22));
    const date = toDay(column(row, 0));
    const amount = Number(column(row, 1) ?? Number.NaN);
    if (!id || !date || !Number.isFinite(amount)) return null;
    transactions.push({
      id,
      date,
      amount,
      currency: toText(column(row, 14)) ?? currency,
      counterAccount: toText(column(row, 2)),
      counterBank: toText(column(row, 3)),
      counterName: toText(column(row, 10)),
      variableSymbol: toText(column(row, 5)),
      message: toText(column(row, 16)),
    });
  }
  return { accountNumber, bankCode, currency, transactions };
}
