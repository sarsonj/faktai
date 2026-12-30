# CR-0070 Párování plateb z Fio – plán implementace

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** FaktAI každou hodinu načte příchozí platby z Fio účtu a uhradí nebo navrhne k potvrzení odpovídající faktury.

**Architecture:** Nový modul `apps/api/src/bank`. Čistá funkce `matchPayments` rozhoduje, služby kolem ní řeší Fio, šifrování a databázi. Zápis výsledku běží v jedné transakci. Web má stránku nastavení, stránku návrhů, pruh v seznamu a údaj v detailu.

**Tech Stack:** NestJS 11, Prisma 6 + SQLite, `node:crypto`, React + react-query, Tailwind/shadcn, Jest.

**Spec:** `doc/change-requesty/CR-0070-parovani-plateb-fio.md`

## Global Constraints
- Částky v haléřích jako celá čísla; jen CZK a `objem > 0`.
- Okno 89 dní; kontrola každou hodinu; `GET {FIO_API_URL}/periods/{token}/{od}/{do}/transactions.json`, výchozí základ `https://fioapi.fio.cz/v1/rest`.
- Token ani URL s tokenem nesmí do logu, výjimky ani odpovědi. Původní chyba z `fetch` se nepředává.
- `BANK_TOKEN_KEY` = 32 bajtů v base64. Chybí nebo je neplatný → napojení je vypnuté, aplikace běží.
- Vše se filtruje podle `subjectId` přihlášeného uživatele. Správa připojení jen z webové session.
- Texty česky. Žádné nové závislosti.

## Review Focus
1. Dvě kontroly zároveň nebo kontrola souběžně s potvrzením: faktura se uhradí nejvýš jednou a vazba zůstane konzistentní (test v úkolu 3).
2. Faktura ručně uhrazená mezi zobrazením návrhu a kliknutím na potvrzení: `409`, stav faktury se nezmění (test v úkolu 3).
3. Datum pohybu jako text s posunem i jako časová značka: vždy správný český kalendářní den (test v úkolu 2).
4. Fio vrátí HTML nebo jiný tvar s kódem 200: srozumitelná chyba, žádné návrhy se nesmažou (test v úkolech 2 a 3).
5. Změna `BANK_TOKEN_KEY`: připojení hlásí nutnost vložit token znovu, server nespadne (test v úkolu 3).

## Úkol 1: Párovací pravidla
**Soubory:** `apps/api/src/bank/domain/match-payments.ts`, `match-payments.spec.ts`

**Vytváří:**
```ts
type IncomingPayment = { transactionId: string; date: string; amount: number; variableSymbol: string | null; counterAccount: string | null; counterBank: string | null };
type MatchInvoice = { id: string; amount: number; variableSymbol: string; issueDate: string; customerKey: string; autoMatchDisabled: boolean };
type PaidInvoice = MatchInvoice & { paidAt: string };
type Suggestion = { transactionId: string; mode: 'choose' | 'all'; invoiceIds: string[] };
matchPayments(input: { payments; openInvoices; manuallyPaid; knownPayers: Set<string>; rejections: Set<string> }): { auto: { transactionId: string; invoiceId: string }[]; suggestions: Suggestion[] }
customerKey(ico, name): string; payerKey(account, bank): string | null; knownPayerKey(payer, customer): string; rejectionKey(transactionId, invoiceId): string; toHalere(value): number
```
- [ ] Testy: každé pravidlo 1–5, každá pojistka z kapitoly 5.3, dále VS s nulami na začátku, stejné částky, cizí VS, více součtů, odmítnutá dvojice.
- [ ] Implementace, `pnpm --filter @tappyfaktur/api test match-payments`, commit.

## Úkol 2: Šifrování a Fio klient
**Soubory:** `apps/api/src/bank/token-cipher.ts`, `fio/fio-client.ts`, `fio/parse-statement.ts` + testy

**Vytváří:** `parseTokenKey(raw): Buffer | null`, `encryptToken(token, key, subjectId): string`, `decryptToken(value, key, subjectId): string`; `parseFioStatement(json): FioStatement`; `FioClient.fetchStatement(token, from, to): Promise<FioStatement>`; `FioError.kind: 'token' | 'rate_limit' | 'history' | 'unavailable' | 'format'`.
- [ ] Testy: jiný klíč i jiný subjekt dešifrování odmítne; mapování `409/422/500/502`, síťové chyby a HTML; žádná chyba neobsahuje token; obě podoby data.
- [ ] Implementace, testy, commit.

## Úkol 3: Databáze a služby
**Soubory:** `schema.prisma`, migrace `20261230120000_bank_payments`, `bank/bank-connection.service.ts`, `bank/bank-payment.service.ts`, `bank/bank-sync.scheduler.ts`, controllery, DTO, `bank.module.ts`, `app.module.ts`; test `bank/bank.integration.spec.ts` nad dočasnou SQLite a falešným Fio klientem
- Migrace jen přidává tabulky a sloupce (`ALTER TABLE … ADD COLUMN`), tabulku `Invoice` nepřestavuje.
- `PUT /bank-connection` token vyzkouší rovnou celým oknem 89 dní a výpis hned zpracuje, aby nenarazil na limit 30 sekund.
- Návrhy se při `GET /bank-payments` počítají z aktuálního stavu faktur.
- [ ] Testy: akceptační kritéria 1–8, 10, 11 a body Review Focus 1, 2, 4, 5.
- [ ] Implementace, `prisma migrate diff` bez rozdílu, testy, commit.

## Úkol 4: Vazba ve fakturách
**Soubory:** `invoice.service.ts`, `invoice.mapper.ts`, `bank/domain/release-payment.ts`
- `markInvoiceUnpaid`: `autoMatchDisabled = true`, odmítnutí dvojice, zrušení známého plátce, úklid platby. `deleteInvoice`: úklid platby. Detail: `bankPayment: { date, counterAccount, counterBank, counterName, matchedBy } | null`.
- [ ] Testy: kritéria 5 a 9, společná platba více faktur, smazání faktury. Commit.

## Úkol 5: Web
**Soubory:** `bank-api.ts`, `pages/SettingsBankPage.tsx`, `pages/BankPaymentsPage.tsx`, `features/bank/BankNotice.tsx`, `App.tsx`, `AppLayout.tsx`, `InvoicesPage.tsx`, `InvoiceDetailPage.tsx`, `types.ts`, `lib-api.ts`
- [ ] Obrazovky podle 5.1, 5.4 a 5.5 a Gestalt principů; lint, typecheck, build; ruční kontrola v prohlížeči proti falešnému Fio serveru. Commit.

## Úkol 6: Dokumentace a nasazení
- [ ] Funkční a technická specifikace, `nasazeni-caprover.md`, `.env.example`, stav CR.
- [ ] Nezávislá kontrola celé větve, opravy, sloučení do `main`, `caprover deploy -n oldwebs -a fakturai-new -b main`, ověření produkce.
