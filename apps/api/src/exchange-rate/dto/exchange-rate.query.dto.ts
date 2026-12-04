import { Transform } from 'class-transformer';
import { IsDateString, Matches } from 'class-validator';

export class ExchangeRateQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{3}$/, { message: 'Měna musí být třípísmenný kód ISO 4217.' })
  currency!: string;

  /** Den, ke kterému se kurz hledá (YYYY-MM-DD), typicky DUZP. */
  @IsDateString({}, { message: 'Datum musí být platné datum.' })
  date!: string;
}
