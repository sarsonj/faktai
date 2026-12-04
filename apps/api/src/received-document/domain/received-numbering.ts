import { Prisma } from '@prisma/client';

// Interní evidenční číslo přijatého dokladu (CR-0065): PD + rok + čtyřmístné pořadí.

export function formatReceivedInternalNumber(
  year: number,
  sequence: number,
): string {
  return `PD${year}${String(sequence).padStart(4, '0')}`;
}

/** Další pořadí v roce = nejvyšší existující pořadí + 1. */
export function nextReceivedSequence(existing: string[], year: number): number {
  const pattern = new RegExp(`^PD${year}(\\d{4,})$`);
  let max = 0;
  for (const number of existing) {
    const match = pattern.exec(number);
    if (match) {
      max = Math.max(max, Number.parseInt(match[1], 10));
    }
  }
  return max + 1;
}

export function isUniqueViolation(error: unknown, field: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta?.target ?? '').includes(field)
  );
}
