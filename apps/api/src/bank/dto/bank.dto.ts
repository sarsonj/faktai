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

export class ConfirmBankPaymentDto {
  @IsArray({ message: 'Faktury musí být pole.' })
  @ArrayMinSize(1, { message: 'Vyberte aspoň jednu fakturu.' })
  @ArrayMaxSize(6, { message: 'Platba může hradit nejvýš 6 faktur.' })
  @IsString({ each: true, message: 'ID faktury musí být text.' })
  invoiceIds!: string[];
}
