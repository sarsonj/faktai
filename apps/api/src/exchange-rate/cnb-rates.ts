import Decimal from 'decimal.js';

// Kurzovní lístek ČNB – kurzy devizového trhu (CR-0064). Čisté funkce.

export type CnbRate = {
  currency: string;
  /** Počet jednotek měny, ke kterým se kurz vztahuje (např. 100 JPY). */
  amount: number;
  /** Kurz v CZK za `amount` jednotek, jak ho vyhlásila ČNB. */
  rate: string;
  /** Kurz v CZK za 1 jednotku. */
  ratePerUnit: string;
};

export type CnbRateTable = {
  /** Den, ke kterému ČNB lístek vyhlásila (YYYY-MM-DD). */
  date: string;
  rates: Map<string, CnbRate>;
};

/**
 * Rozparsuje textový lístek ČNB (`denni_kurz.txt`):
 * ```
 * 02.12.2026 #231
 * země|měna|množství|kód|kurz
 * EMU|euro|1|EUR|24,335
 * ```
 * Pro víkend a svátek vrací ČNB lístek posledního pracovního dne – ten platí i pro tyto dny.
 */
export function parseCnbRateTable(text: string): CnbRateTable {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const header = /^(\d{2})\.(\d{2})\.(\d{4})\b/.exec(lines[0] ?? '');
  if (!header) {
    throw new Error('Neplatný formát kurzovního lístku ČNB.');
  }
  const date = `${header[3]}-${header[2]}-${header[1]}`;
  const rates = new Map<string, CnbRate>();
  for (const line of lines.slice(2)) {
    const parts = line.split('|');
    if (parts.length !== 5) continue;
    const amount = Number(parts[2]);
    const code = parts[3].trim().toUpperCase();
    const rate = new Decimal(parts[4].replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(code)) {
      continue;
    }
    rates.set(code, {
      currency: code,
      amount,
      rate: rate.toString(),
      ratePerUnit: rate.div(amount).toDecimalPlaces(6).toString(),
    });
  }
  return { date, rates };
}

/** YYYY-MM-DD → DD.MM.YYYY (parametr `date` lístku ČNB). */
export function toCnbDateParam(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return `${day}.${month}.${year}`;
}
