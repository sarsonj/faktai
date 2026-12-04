import { BadRequestException } from '@nestjs/common';
import { ReceivedVatRegime } from '@prisma/client';
import Decimal from 'decimal.js';
import { parseForeignEuVatId } from '../../tax/vat-id';
import { isCzVatId } from '../../tax/vat-regime';

// Výpočty a validace přijatých dokladů (CR-0060). Čisté funkce.

export type ReceivedLineInput = { vatRate: number; base: string; vat?: string };

export type ComputedReceivedDocument = {
  lines: Array<{
    position: number;
    vatRate: number;
    /** Částky v CZK (vstup pro DPH a KH). */
    base: string;
    vat: string;
    /** Částky v měně dokladu; jen u cizí měny. */
    baseForeign: string | null;
    vatForeign: string | null;
  }>;
  totalWithoutVat: string;
  totalVat: string;
  totalPayable: string;
  /** K úhradě v měně dokladu; jen u cizí měny. */
  totalPayableForeign: string | null;
};

/** Režimy, kde daň vyměřuje příjemce (přenesení, EU) – daň se dopočítá, dodavatel ji neúčtuje. */
export function isSelfAssessed(regime: ReceivedVatRegime): boolean {
  return (
    regime === 'domestic_reverse_charge' ||
    regime === 'eu_goods' ||
    regime === 'eu_service'
  );
}

function money(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
}

/**
 * Výpočet přijatého dokladu. Bez `exchangeRate` jsou částky řádků v CZK.
 * S `exchangeRate` (CZK za 1 jednotku cizí měny, § 4 odst. 5 ZDPH) jsou částky řádků
 * v měně dokladu a přepočtou se na CZK; daň se u samovyměření počítá z CZK základu.
 */
export function computeReceivedDocument(
  lines: ReceivedLineInput[],
  regime: ReceivedVatRegime,
  exchangeRate?: Decimal | null,
): ComputedReceivedDocument {
  if (lines.length === 0) {
    throw new BadRequestException(
      'Doklad musí obsahovat alespoň jeden řádek rozpisu DPH.',
    );
  }
  if (exchangeRate && !exchangeRate.gt(0)) {
    throw new BadRequestException('Kurz musí být kladné číslo.');
  }
  const selfAssessed = isSelfAssessed(regime);
  const hasVat = (line: ReceivedLineInput) =>
    !selfAssessed && line.vat !== undefined && line.vat !== '';
  const computed = lines.map((line, index) => {
    const enteredBase = money(new Decimal(line.base));
    const enteredVat = hasVat(line) ? money(new Decimal(line.vat!)) : null;
    if (!exchangeRate) {
      // U tuzemských dokladů platí DPH uvedená dodavatelem (může se lišit zaokrouhlením);
      // u přenesení a EU si daň vyměřuje příjemce sám.
      const vat = enteredVat ?? money(enteredBase.mul(line.vatRate).div(100));
      return {
        position: index + 1,
        vatRate: line.vatRate,
        base: enteredBase.toFixed(2),
        vat: vat.toFixed(2),
        baseForeign: null,
        vatForeign: null,
      };
    }
    const base = money(enteredBase.mul(exchangeRate));
    const vatForeign =
      enteredVat ?? money(enteredBase.mul(line.vatRate).div(100));
    const vat = enteredVat
      ? money(enteredVat.mul(exchangeRate))
      : money(base.mul(line.vatRate).div(100));
    return {
      position: index + 1,
      vatRate: line.vatRate,
      base: base.toFixed(2),
      vat: vat.toFixed(2),
      baseForeign: enteredBase.toFixed(2),
      vatForeign: vatForeign.toFixed(2),
    };
  });
  const sum = (pick: (line: (typeof computed)[number]) => string | null) =>
    computed.reduce(
      (total, line) => total.add(pick(line) ?? 0),
      new Decimal(0),
    );
  const totalWithoutVat = sum((line) => line.base);
  const totalVat = sum((line) => line.vat);
  const totalPayable = selfAssessed
    ? totalWithoutVat
    : totalWithoutVat.add(totalVat);
  const totalPayableForeign = exchangeRate
    ? selfAssessed
      ? sum((line) => line.baseForeign)
      : sum((line) => line.baseForeign).add(sum((line) => line.vatForeign))
    : null;
  return {
    lines: computed,
    totalWithoutVat: totalWithoutVat.toFixed(2),
    totalVat: totalVat.toFixed(2),
    totalPayable: totalPayable.toFixed(2),
    totalPayableForeign: totalPayableForeign?.toFixed(2) ?? null,
  };
}

export type ReceivedDocumentForValidation = {
  vatRegime: ReceivedVatRegime;
  supplierVatId: string | null;
  reverseChargeCode: string | null;
  taxableSupplyDate: Date;
  deductionDate: Date;
  lines: Array<{ vatRate: number; vat: string }>;
};

/** Kontroly přijatého dokladu podle režimu DPH a plátcovství odběratele. */
export function validateReceivedDocument(
  document: ReceivedDocumentForValidation,
  subject: { isVatPayer: boolean },
): void {
  const regime = document.vatRegime;
  if (!subject.isVatPayer && regime !== 'no_deduction') {
    throw new BadRequestException(
      'Neplátce DPH eviduje přijaté doklady jen v režimu „bez nároku na odpočet“.',
    );
  }
  if (document.deductionDate < document.taxableSupplyDate) {
    throw new BadRequestException(
      'Odpočet lze uplatnit nejdříve v období, kdy nastalo DUZP.',
    );
  }
  const rates = document.lines.map((line) => line.vatRate);

  if (regime === 'domestic_standard') {
    const hasVat = document.lines.some((line) => new Decimal(line.vat).gt(0));
    if (hasVat && !isCzVatId(document.supplierVatId)) {
      throw new BadRequestException(
        'Pro odpočet DPH z tuzemského dokladu je povinné české DIČ dodavatele.',
      );
    }
    return;
  }

  if (
    isSelfAssessed(regime) &&
    rates.some((rate) => rate !== 21 && rate !== 12)
  ) {
    throw new BadRequestException(
      'V režimu, kdy daň přiznává příjemce, uveďte sazbu 21 % nebo 12 %.',
    );
  }

  if (regime === 'domestic_reverse_charge') {
    if (!isCzVatId(document.supplierVatId)) {
      throw new BadRequestException(
        'Pro přenesení daňové povinnosti je povinné české DIČ dodavatele.',
      );
    }
    if (!document.reverseChargeCode) {
      throw new BadRequestException(
        'Pro přenesení daňové povinnosti vyberte kód předmětu plnění.',
      );
    }
  }

  if (
    (regime === 'eu_goods' || regime === 'eu_service') &&
    !parseForeignEuVatId(document.supplierVatId)
  ) {
    throw new BadRequestException(
      'Pro plnění z EU zadejte VAT ID dodavatele včetně kódu státu (např. DE123456789).',
    );
  }
}
