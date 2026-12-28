import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === ''
    ? undefined
    : trim({ value });

/** Odběratel v adresáři (CR-0066). Pole odpovídají odběrateli na faktuře. */
export class UpsertCustomerDto {
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Název odběratele je povinný.' })
  @MaxLength(200, { message: 'Název může mít maximálně 200 znaků.' })
  name!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.replace(/\s+/g, '') !== ''
      ? value.replace(/\s+/g, '')
      : undefined,
  )
  @IsOptional()
  @Matches(/^\d{1,8}$/, { message: 'IČO musí mít nejvýše 8 číslic.' })
  ico?: string;

  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(20, { message: 'DIČ může mít maximálně 20 znaků.' })
  dic?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Ulice je povinná.' })
  @MaxLength(200)
  street!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Město je povinné.' })
  @MaxLength(100)
  city!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\s+/g, '') : value,
  )
  @IsString()
  @MinLength(1, { message: 'PSČ je povinné.' })
  @MaxLength(12)
  postalCode!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsOptional()
  @Matches(/^[A-Z]{2}$/, { message: 'Kód země musí mít 2 písmena (např. CZ).' })
  countryCode?: string;
}

export class ListCustomersQueryDto {
  @Transform(trim)
  @IsOptional()
  @IsString()
  q?: string;
}
