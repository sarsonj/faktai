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

/** Text pro hledání: malá písmena, bez diakritiky („Český“ ~ „cesky“). */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('cs')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Obsahuje některé z polí hledaný výraz? Prázdný výraz odpovídá všemu. */
export function matchesSearch(fields: Array<string | null | undefined>, query: string): boolean {
  const needle = normalizeSearchText(query);
  if (!needle) return true;
  return fields.some((field) => !!field && normalizeSearchText(field).includes(needle));
}
