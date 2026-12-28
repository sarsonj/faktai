import type { TaxPeriodType } from '../../types';

export const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];

export type Period = { periodType: TaxPeriodType; year: number; value: number };

function previousPeriod(periodType: TaxPeriodType, now: Date): Period {
  const year = now.getFullYear();
  if (periodType === 'month') {
    const month = now.getMonth() + 1;
    return month === 1 ? { periodType, year: year - 1, value: 12 } : { periodType, year, value: month - 1 };
  }
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  return quarter === 1 ? { periodType, year: year - 1, value: 4 } : { periodType, year, value: quarter - 1 };
}

function currentPeriod(periodType: TaxPeriodType, now: Date): Period {
  const value = periodType === 'month' ? now.getMonth() + 1 : Math.floor(now.getMonth() / 3) + 1;
  return { periodType, year: now.getFullYear(), value };
}

/** Lhůta pro podání: 25. den po skončení období. */
function filingDeadlineDate(period: Period): Date {
  const endMonth = period.periodType === 'month' ? period.value : period.value * 3;
  return new Date(period.year, endMonth, 25);
}

/**
 * Výchozí období (CR-0069): to s nejbližší ještě neprošlou lhůtou pro podání.
 * Do 25. dne po skončení období je to předchozí období, potom už běžící.
 */
export function defaultPeriod(periodType: TaxPeriodType, now: Date = new Date()): Period {
  const previous = previousPeriod(periodType, now);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return today <= filingDeadlineDate(previous) ? previous : currentPeriod(periodType, now);
}

export function periodLabel(period: Period): string {
  return period.periodType === 'month'
    ? `${MONTHS[period.value - 1]} ${period.year}`
    : `${period.value}. čtvrtletí ${period.year}`;
}

export function filingDeadline(period: Period): string {
  return filingDeadlineDate(period).toLocaleDateString('cs-CZ');
}
