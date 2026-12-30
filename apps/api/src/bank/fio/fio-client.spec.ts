import { FioClient, FioError } from './fio-client';
import { parseFioStatement } from './parse-statement';

const TOKEN = 'TajnyToken1234567890';
const cell = (value: unknown) => ({ value, name: 'x', id: 0 });
const statement = (transactions: unknown[] | null = []) => ({
  accountStatement: {
    info: { accountId: '2400222222', bankId: '2010', currency: 'CZK' },
    transactionList: { transaction: transactions },
  },
});
const row = (patch: Record<string, unknown> = {}) => ({
  column22: cell(1148734530),
  column0: cell('2026-12-30+0100'),
  column1: cell(1.1),
  column14: cell('CZK'),
  column2: cell('2900233333'),
  column3: cell('2010'),
  column10: cell('Novák, Pavel'),
  column5: null,
  column16: null,
  ...patch,
});

describe('parseFioStatement', () => {
  it('reads the documented columns', () => {
    expect(parseFioStatement(statement([row()]))).toEqual({
      accountNumber: '2400222222',
      bankCode: '2010',
      currency: 'CZK',
      transactions: [
        {
          id: '1148734530',
          date: '2026-12-30',
          amount: 1.1,
          currency: 'CZK',
          counterAccount: '2900233333',
          counterBank: '2010',
          counterName: 'Novák, Pavel',
          variableSymbol: null,
          message: null,
        },
      ],
    });
  });

  it('turns a midnight timestamp into the Czech calendar day', () => {
    // 1340661600000 = 26. 6. 2012 00:00 v Praze (příklad z dokumentace)
    const parsed = parseFioStatement(
      statement([row({ column0: cell(1340661600000) })]),
    );
    expect(parsed?.transactions[0].date).toBe('2012-06-26');
  });

  it('accepts an account without movements', () => {
    expect(parseFioStatement(statement(null))?.transactions).toEqual([]);
    const { info } = statement().accountStatement;
    expect(
      parseFioStatement({ accountStatement: { info } })?.transactions,
    ).toEqual([]);
  });

  it('refuses an unknown shape instead of guessing', () => {
    expect(parseFioStatement({})).toBeNull();
    expect(parseFioStatement(null)).toBeNull();
    expect(parseFioStatement(statement([row({ column1: null })]))).toBeNull();
    expect(parseFioStatement(statement([row({ column0: null })]))).toBeNull();
  });
});

describe('FioClient', () => {
  const client = new FioClient({ get: () => undefined } as any);
  let fetchSpy: jest.SpyInstance;
  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => fetchSpy.mockRestore());

  const load = () => client.fetchStatement(TOKEN, '2026-10-02', '2026-12-30');

  it('asks for the period and refuses redirects', async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify(statement())));
    await load();
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe(
      `https://fioapi.fio.cz/v1/rest/periods/${TOKEN}/2026-10-02/2026-12-30/transactions.json`,
    );
    expect(options.redirect).toBe('error');
  });

  it.each([
    [409, 'rate_limit'],
    [422, 'history'],
    [500, 'token'],
    [404, 'unavailable'],
    [503, 'unavailable'],
  ])('maps HTTP %i to %s without leaking the token', async (status, kind) => {
    fetchSpy.mockResolvedValue(new Response(TOKEN, { status }));
    const error = await load().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FioError);
    expect((error as FioError).kind).toBe(kind);
    expect(
      JSON.stringify(error) + String((error as Error).stack),
    ).not.toContain(TOKEN);
  });

  it('hides the original network error', async () => {
    fetchSpy.mockRejectedValue(new Error(`failed ${TOKEN}`));
    const error = (await load().catch((e: unknown) => e)) as FioError;
    expect(error.kind).toBe('unavailable');
    expect(error.cause).toBeUndefined();
    expect(String(error.stack)).not.toContain(TOKEN);
  });

  it.each(['<html>údržba</html>', '{"neco":"jineho"}'])(
    'reports an unreadable body %s as a format error',
    async (body) => {
      fetchSpy.mockResolvedValue(new Response(body));
      await expect(load()).rejects.toMatchObject({ kind: 'format' });
    },
  );
});
