import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Produkt / služba v katalogu (CR-0067). */
export class UpsertProductDto {
  /** Název = popis položky na faktuře. */
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Název produktu je povinný.' })
  @MaxLength(300, { message: 'Název může mít maximálně 300 znaků.' })
  name!: string;

  @Transform(trim)
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Jednotka je povinná.' })
  @MaxLength(20, { message: 'Jednotka může mít maximálně 20 znaků.' })
  unit?: string;

  /** Cena za jednotku bez DPH, např. "1600" nebo "1250.50". */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replace(/\s+/g, '').replace(',', '.')
      : typeof value === 'number'
        ? String(value)
        : value,
  )
  @IsString({ message: 'Cena musí být číslo.' })
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'Cena musí být nezáporné číslo s nejvýše 2 desetinnými místy.',
  })
  unitPrice!: string;

  @Transform(({ value }: { value: unknown }) =>
    value === undefined ? undefined : Number(value),
  )
  @IsOptional()
  @IsIn([21, 12, 0], { message: 'Sazba DPH musí být 21, 12 nebo 0.' })
  vatRate?: number;
}

export class ListProductsQueryDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  q?: string;
}
