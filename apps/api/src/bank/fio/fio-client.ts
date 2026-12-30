import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseFioStatement, type FioStatement } from './parse-statement';

export type FioErrorKind =
  | 'token'
  | 'rate_limit'
  | 'history'
  | 'unavailable'
  | 'format';

const MESSAGES: Record<FioErrorKind, string> = {
  token: 'Token neplatí.',
  rate_limit:
    'Fio povolí jeden dotaz za 30 sekund. Zkuste to prosím za chvíli.',
  history: 'Fio odmítlo vydat pohyby starší než 90 dní.',
  unavailable: 'Fio banka teď neodpovídá.',
  format: 'Fio vrátilo odpověď, které aplikace nerozumí.',
};

/** Chyba bez jakýchkoli podrobností z požadavku – token je součástí URL. */
export class FioError extends Error {
  constructor(public readonly kind: FioErrorKind) {
    super(MESSAGES[kind]);
  }
}

const DEFAULT_URL = 'https://fioapi.fio.cz/v1/rest';
/**
 * Na neplatný token Fio odpoví až po 30 sekundách. Horní mez je pod 60 sekundami,
 * po kterých by požadavek z webu ukončil nginx v CapRoveru.
 */
const TIMEOUT_MS = 50_000;

@Injectable()
export class FioClient {
  constructor(private readonly config: ConfigService) {}

  /** Pohyby na účtu za období (dny YYYY-MM-DD, včetně). */
  async fetchStatement(
    token: string,
    from: string,
    to: string,
  ): Promise<FioStatement> {
    const base = this.config.get<string>('FIO_API_URL') ?? DEFAULT_URL;
    const url = `${base}/periods/${encodeURIComponent(token)}/${from}/${to}/transactions.json`;

    let status: number;
    let body: string;
    try {
      // Přesměrování by poslalo token na jinou adresu.
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      body = await response.text();
    } catch {
      // Původní chyba může obsahovat URL s tokenem, proto se nepředává dál.
      throw new FioError('unavailable');
    }

    if (status === 409) throw new FioError('rate_limit');
    if (status === 422) throw new FioError('history');
    if (status === 500) throw new FioError('token');
    if (status !== 200) throw new FioError('unavailable');

    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new FioError('format');
    }
    const statement = parseFioStatement(json);
    if (!statement) throw new FioError('format');
    return statement;
  }
}
