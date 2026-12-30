import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  Matches,
} from 'class-validator';

export class ConnectBankDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\s+/g, '') : value,
  )
  @IsString({ message: 'Token musí být text.' })
  @Matches(/^[A-Za-z0-9]{20,128}$/, {
    message: 'Token nemá správný tvar. Zkopírujte ho z Fia celý.',
  })
  token!: string;
}

/** Faktury, které uživatel u platby potvrzuje nebo odmítá. */
export class BankPaymentInvoicesDto {
  @IsArray({ message: 'Faktury musí být pole.' })
  @ArrayMinSize(1, { message: 'Vyberte aspoň jednu fakturu.' })
  @ArrayMaxSize(200, { message: 'Faktur je příliš mnoho.' })
  @IsString({ each: true, message: 'ID faktury musí být text.' })
  invoiceIds!: string[];
}
