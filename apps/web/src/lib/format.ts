// Sdílené formátování pro UI (částky, stavy dokladů).

export function formatMoney(value: string | number): string {
  const number = typeof value === 'number' ? value : Number(value);
  return `${(Number.isFinite(number) ? number : 0).toLocaleString('cs-CZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Kč`;
}

/** Částka v libovolné měně (ISO 4217), např. „180,00 €“. */
export function formatCurrency(value: string | number, currency: string): string {
  if (currency === 'CZK') return formatMoney(value);
  const number = typeof value === 'number' ? value : Number(value);
  try {
    return (Number.isFinite(number) ? number : 0).toLocaleString('cs-CZ', { style: 'currency', currency });
  } catch {
    return `${(Number.isFinite(number) ? number : 0).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  }
}
