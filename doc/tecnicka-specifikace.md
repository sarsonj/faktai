# Technická specifikace projektu FakturAI

## 0. Stav dokumentu
- Verze: `1.4`
- Datum: `2026-02-13`
- Stav: `Rozpracováno`
- Vazba na funkční specifikaci: `doc/funkcni-specifikace.md` (verze `1.11`)

## 1. Technologický stack

### 1.1 Povinné technologie ze zadání
- Backend: `Node.js` 24 LTS (verze v `.nvmrc`, `engines` v root `package.json`; CI i Docker image `node:24-alpine`)
- Frontend: `React`
- Databáze: `SQLite` přes Prisma (od CR-0061; dříve PostgreSQL – historické migrace v `apps/api/prisma/postgres-legacy`)
- Provoz: `Docker` – jeden kontejner (API servíruje i web), data v `/data`

### 1.2 Navržený stack v1
- Jazyk: `TypeScript` (backend + frontend)
- Backend framework: `NestJS` (REST API)
- Frontend build: `Vite`
- Frontend routing: `React Router`
- Frontend data fetching: `TanStack Query`
- Formuláře + validace: `React Hook Form` + `Zod`
- ORM/migrace: `Prisma`
- Auth: `argon2` (hash hesel) + session cookie (httpOnly)
- PDF: `pdfkit`
- QR (SPD): knihovna generující QR PNG/SVG + vlastní builder SPD payloadu
- XML: `fast-xml-parser` + XSD validace
- Testy backend: `Jest` + `Supertest`
- Testy frontend: `Vitest` + `Testing Library`
- E2E: `Playwright`

### 1.3 Lokální tooling pro PDF QA (macOS/Homebrew)
- V prostředí projektu jsou dostupné CLI nástroje pro kontrolu kvality PDF faktur:
  - `poppler`: `pdfinfo`, `pdffonts`, `pdftotext`, `pdftoppm`
  - `imagemagick`: `magick` (včetně `magick compare` pro vizuální diff)
  - `ghostscript`: podpůrné renderovací utility pro práci s PDF/fonty
- Tyto nástroje se používají při ladění vzhledu faktur, zejména pro:
  - kontrolu vložených fontů a podpory české diakritiky,
  - render PDF do PNG pro vizuální porovnání s referenčním vzorem,
  - extrakci textu pro ověření, že se diakritika nedegraduje už při exportu.

### 1.4 Kvalita kódu a CI
- Docker build (`infra/docker/app.Dockerfile`) instaluje závislosti striktně podle `pnpm-lock.yaml` (`--frozen-lockfile`).
- CI (`.github/workflows/ci.yml`): Node z `.nvmrc`, `pnpm install --frozen-lockfile` → `pnpm build` (vč. `prisma generate`) → `pnpm typecheck` → `pnpm lint` → `pnpm test`.
- `pnpm lint` pouze kontroluje (bez `--fix`); opravy přes `pnpm --filter @tappyfaktur/api lint:fix`.
- API: ESLint `recommendedTypeChecked` + Prettier; v testech (`*.spec.ts`, `test/**`) jsou vypnutá pravidla `no-unsafe-*` kvůli mockům.
- Web: ESLint s `react-hooks` a `react-refresh` (komponentové soubory exportují jen komponenty – např. hook `useAuth` je v `auth/auth-context.ts`).

## 2. Architektura systému

### 2.1 Logická architektura
1. `web` (React SPA) – v produkci ho jako statické soubory servíruje `api` (CR-0061)
2. `api` (Node.js REST API, `/api/v1`)
3. `db` – soubor SQLite v perzistentním adresáři (`/data/faktai.db`)
4. `smtp` (odeslání e-mailu pro reset hesla)

Web a API běží na stejném originu: bez CORS (zapíná se jen při nastaveném `WEB_ORIGIN` pro vývoj), session cookie jen pro jednu doménu. Klientské routy (GET mimo `/api`) dostanou `index.html` (`common/web-app.ts`).

V1 běží synchronně přes REST API; samostatný worker/queue není povinný.

### 2.2 Návrh repozitářové struktury
1. `apps/web` - React aplikace
2. `apps/api` - Node API
3. `packages/shared` - sdílené typy/schéma (DTO, enumy)
4. `infra/docker` - Dockerfile, compose, init skripty
5. `doc` - funkční + technická dokumentace

### 2.3 Vrstvy v API (CR-0057)
- **Doména (čisté funkce, bez Nestu a DB)** – testuje se bez mocků:
  - `invoice/domain/invoice-calculation.ts` – výpočet řádků a součtů, rekapitulace DPH,
  - `invoice/domain/invoice-issue-validation.ts` – kontroly před vystavením,
  - `invoice/domain/invoice-numbering.ts` – formát čísla dokladu,
  - `invoice/domain/supplier-snapshot.ts` – snapshot dodavatele,
  - `invoice/payment/payment-qr.ts` – IBAN a SPD payload,
  - `tax/vat-regime.ts` – pravidla DPH režimů, číselník kódů předmětu plnění,
  - `tax/vat-entries.ts` – **DPH záznamy**: normalizovaná podoba dokladů pro podání (směr výstup/vstup, režim, sazba, základ, daň, DUZP, doklad, protistrana),
  - `tax-reports/mapping/vat-return.mapping.ts`, `control-statement.mapping.ts` – DPH záznamy → řádky přiznání / oddíly KH.
- **Prezentace**: `invoice/invoice.mapper.ts` (DB → tvar API odpovědí), `invoice/pdf/invoice-pdf.renderer.ts` (PDF, injektovatelná služba).
- **Aplikační služby (Nest)**: `InvoiceService`, `TaxReportsService` – načítají a ukládají data přes Prismu a orchestrují doménu. `TaxReportsService` převede doklady období na DPH záznamy a z nich přes mapování sestaví XML.
- Pravidlo: nový typ dokladu (přijatý doklad, opravný doklad) = nový převodník na DPH záznamy; mapování podání se nemění, jen začne zpracovávat i záznamy `input`.
- Přijaté doklady (CR-0060): `vatEntriesFromReceivedDocument` → záznamy `input`; `TaxReportsService` načítá tuzemské přijaté doklady podle `deductionDate`, přenesení a EU podle `taxableSupplyDate`.

### 2.4 Komunikační pravidla
- Frontend komunikuje pouze s API (`/api/v1/*`).
- API komunikuje s DB přes ORM.
- Žádný přímý přístup z frontend do DB.

## 3. Docker a runtime

### 3.1 Kontejner (CR-0061)
- Jeden image `infra/docker/app.Dockerfile`, port `3000`, `captain-definition` v kořeni repozitáře.
- `docker-compose.yml`: služba `app` + volume `faktai_data` → `/data`.
- Při vývoji běží API (`pnpm --filter @tappyfaktur/api dev`, port 4000) a Vite (proxy `/api` → API) zvlášť.

### 3.2 Inicializace databáze
Při startu kontejneru (`apps/api/scripts/start-with-migrations.sh`):
1. `prisma migrate deploy` (SQLite, `apps/api/prisma/migrations`),
2. je-li nastaveno `IMPORT_FROM_POSTGRES_URL`, jednorázový převod ze staré PostgreSQL databáze (`src/tools/import-from-postgres.ts`):
   - jen do prázdné databáze,
   - zdroj se nejdřív dorovná migracemi z `prisma/postgres-legacy`,
   - kopie v jedné transakci s kontrolou počtů řádků a součtů částek,
3. start aplikace.

SQLite specifika:
- `PRAGMA journal_mode = WAL` při startu.
- Částky (`Decimal`) ukládá Prisma jako REAL. Rozsah `15,2` se vejde do přesnosti double, proto se částky **nesčítají v SQL** (`_sum`), ale v aplikaci přes `decimal.js`.
- `DateTime` jsou milisekundy od epochy. Rok pro filtry počítá `prisma/sqlite-sql.ts`.
- Hledání v seznamech bez ohledu na velikost písmen a diakritiku řeší aplikace (`utils/search.ts`), protože SQLite `LIKE` umí jen ASCII.

### 3.3 Persistovaná data (`/data`)
- `faktai.db` – databáze (`DATABASE_URL=file:/data/faktai.db`),
- `attachments/` – přílohy přijatých dokladů (`ATTACHMENTS_DIR`),
- `backups/` – denní zálohy `faktai-YYYY-MM-DD.db` přes `VACUUM INTO` (`BACKUP_DIR`, `BACKUP_KEEP` = 14; `storage/database-backup.service.ts`).

### 3.4 Základní env proměnné
- `DATABASE_URL`
- `TZ=Europe/Prague`
- `API_PORT` (v kontejneru 3000)
- `APP_BASE_URL`
- `WEB_DIST_DIR` (adresář sestaveného webu; v image nastaveno)
- `ATTACHMENTS_DIR`, `BACKUP_DIR`, `BACKUP_KEEP`
- `WEB_ORIGIN` (jen vývoj – povolí CORS)
- `IMPORT_FROM_POSTGRES_URL` (jen jednorázový převod)
- `INVOICE_NUMBER_FORMAT`
- `XML_SCHEMA_DPH_VERSION`
- `XML_SCHEMA_KH_VERSION`
- `SESSION_SECRET`
- `SESSION_TTL_HOURS`
- `RESET_TOKEN_TTL_MINUTES`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `REGISTRY_TIMEOUT_MS`
- `REGISTRY_USER_AGENT`
- `BANK_TOKEN_KEY` (32 bajtů v base64; bez něj je napojení banky vypnuté, CR-0070)
- `FIO_API_URL` (jen vývoj a testy – adresa falešného Fio serveru)

## 4. Datový model (Prisma, SQLite)

### 4.1 Přehled tabulek
1. `users`
2. `user_sessions`
3. `password_reset_tokens`
4. `subjects`
5. `invoice_number_sequences`
6. `invoices`
7. `invoice_items`
8. `pdf_export_metadata`
9. `tax_report_runs`
10. `tax_report_run_entries`

### 4.2 Klíčové tabulky

#### 4.2.1 users
- `id` UUID PK
- `email` unique (case-insensitive)
- `password_hash`
- `is_active` bool default true
- `last_login_at` nullable
- `created_at`, `updated_at`

#### 4.2.2 user_sessions
- `id` UUID PK
- `user_id` FK -> users
- `session_token_hash` unique
- `user_agent` nullable
- `ip_address` nullable
- `expires_at`
- `revoked_at` nullable
- `created_at`

Poznámka:
- Do cookie se ukládá pouze opaque session token, v DB je uložen pouze jeho hash.

#### 4.2.3 password_reset_tokens
- `id` UUID PK
- `user_id` FK -> users
- `token_hash` unique
- `expires_at`
- `used_at` nullable
- `created_at`

Pravidla:
- Token je jednorázový.
- Po úspěšném resetu hesla se všechny aktivní session uživatele revokují.

#### 4.2.4 subjects
- `id` UUID PK
- `user_id` FK -> users (1:1 v1)
- Identita: `first_name`, `last_name`, `business_name`, `ico`, `dic`
- Adresa: `street`, `city`, `postal_code`, `country_code`
- DPH: `is_vat_payer`, `vat_registration_date`, `vat_period_type` (`month|quarter`, default `quarter`)
- Místní příslušnost FÚ: `tax_office_pracufo` (`k_ufo_vema` z číselníku `c_ufo.xml`)
- Kontakt pro FÚ: `contact_phone` (nullable), `contact_email` (nullable)
- Banka: `bank_account_prefix`, `bank_account_number`, `bank_code`
- Výchozí nastavení: `default_variable_symbol_type`, `default_variable_symbol_value`, `default_due_days`
- Unikátní constraint: `user_id` (v1 jen 1 subjekt na účet)

#### 4.2.5 invoice_number_sequences
- `id` UUID PK
- `subject_id` FK unique
- `period_year` int
- `current_value` int
- Unikátní constraint: (`subject_id`, `period_year`)

#### 4.2.6 invoices
- `id` UUID PK
- `subject_id` FK
- `status` enum: `draft | issued | paid | cancelled`
- `invoice_number` nullable, unique per subject when not null
- `variable_symbol`
- `issue_date`, `taxable_supply_date`, `due_date`
- `payment_method` enum: `bank_transfer`
- `tax_classification` enum:
  - `domestic_standard`
  - `domestic_reverse_charge`
  - `eu_service`
  - `eu_goods`
  - `export_third_country`
  - `exempt_without_credit`
- `reverse_charge_code` nullable `VARCHAR(4)` – kód předmětu plnění pro KH A.1, vyplněný jen u `domestic_reverse_charge`
- Odběratel snapshot:
  - `customer_name`, `customer_ico`, `customer_dic`
  - `customer_street`, `customer_city`, `customer_postal_code`, `customer_country_code`
- Dodavatel snapshot (JSONB): `supplier_snapshot`
- Součty:
  - `total_without_vat`
  - `total_vat`
  - `total_with_vat`
- Platební metadata:
  - `paid_at` nullable
  - `bank_payment_id` nullable FK (ON DELETE SET NULL) – platba z banky, která fakturu uhradila; jedna platba může hradit více faktur (CR-0070)
  - `auto_match_disabled` – nastaví `mark-unpaid`; platby se pak jen navrhují
- Poznámka: `note`
- PDF metadata:
  - `pdf_version` int default 0
  - `pdf_payload_hash` nullable
- Audit:
  - `created_at`, `updated_at`

Poznámka ke stavu `overdue`:
- V DB se neukládá fyzicky.
- API vrací vypočtený `effectiveStatus`:
  - `overdue`, pokud `status='issued'` a `due_date < local_today`.
  - jinak hodnota `status`.

#### 4.2.7 invoice_items
- `id` UUID PK
- `invoice_id` FK (ON DELETE CASCADE)
- `position` int
- `description`
- `quantity` numeric(15,3)
- `unit` varchar(20)
- `unit_price` numeric(15,2)
- `vat_rate` smallint (`0|12|21`)
- `line_total_without_vat` numeric(15,2)
- `line_vat_amount` numeric(15,2)
- `line_total_with_vat` numeric(15,2)

#### 4.2.8 pdf_export_metadata
- `id` UUID PK
- `invoice_id` FK
- `exported_at`
- `exported_by_user_id` FK
- `pdf_version`
- `payload_hash`

#### 4.2.9 tax_report_runs
- `id` UUID PK
- `subject_id` FK
- `report_type` enum: `vat_return | summary_statement | control_statement` (v1 používá jen `vat_return` a `control_statement`)
- `period_type` enum: `month | quarter`
- `period_year` int
- `period_value` int
- `run_version` int
- `dataset_hash`
- `generated_by_user_id` FK
- `generated_at`

#### 4.2.10 tax_report_run_entries
- `id` UUID PK
- `run_id` FK -> tax_report_runs (ON DELETE CASCADE)
- `invoice_id` FK -> invoices
- `invoice_updated_at_snapshot`

### 4.3 Indexy a constrainty
- Unique index na `lower(users.email)`.
- Index `user_sessions(user_id, expires_at)`.
- Index `password_reset_tokens(user_id, expires_at)`.
- Index `invoices(subject_id, issue_date desc)`
- Index `invoices(subject_id, due_date)`
- Index `invoices(subject_id, status)`
- Index `invoices(subject_id, taxable_supply_date)`
- Fulltext-like index pro hledání (trigram) nad:
  - `invoice_number`
  - `customer_name`
  - `note`
- Constraint: `due_date >= issue_date`
- Constraint: `default_due_days between 1 and 90`
- Constraint: `vat_rate in (0,12,21)`

## 5. API kontrakty (REST, /api/v1)

### 5.1 Auth (Scope 7)
1. `POST /auth/register`
2. `POST /auth/login`
3. `POST /auth/logout`
4. `POST /auth/forgot-password`
5. `POST /auth/reset-password`
6. `GET /auth/me`

Pravidla:
- `register`:
  - vytvoří uživatele,
  - založí session,
  - vrací profil `me`,
  - validuje heslo minimálně na 8 znaků.
- `login`:
  - validuje credentials,
  - zakládá novou session pro aktuální zařízení.
- `logout`:
  - ruší pouze aktuální session (potvrzené rozhodnutí Scope 7).
- `forgot-password`:
  - vždy vrací obecnou odpověď bez prozrazení existence účtu.
- `reset-password`:
  - ověří reset token,
  - uloží nové heslo,
  - revokuje všechny aktivní session uživatele.
- session je přenášena přes `httpOnly` cookie.
- validační zprávy jsou v češtině.
- `GET /auth/me` funguje se session i s API klíčem.

### 5.1.1 API klíč a veřejné použití API (CR-0058)
1. `GET /api-key` – stav klíče (`exists`, `prefix`, `createdAt`, `lastUsedAt`)
2. `POST /api-key` – vygeneruje nový klíč (starý přestane platit); celý klíč vrací jen v této odpovědi (`key`)
3. `DELETE /api-key` – zruší klíč

Pravidla:
- Jeden klíč na uživatele, plný přístup jako přihlášený uživatel (bez oprávnění/scopes).
- Formát `fai_` + 43 znaků base64url; v DB (`ApiKey`) jen SHA-256 hash a prefix pro zobrazení.
- Autentizace: `Authorization: Bearer fai_…` na všech endpointech chráněných `SessionAuthGuard`. Pokud je hlavička přítomná, cookie se neověřuje (neplatný klíč = 401).
- Správa klíče (`/api-key`) je povolená jen ze session (ne klíčem samotným) → 403.
- `lastUsedAt` se aktualizuje nejvýš jednou za minutu.
- Idempotence: `POST /invoices` a `POST /invoices/:id/copy` přijímají hlavičku `Idempotency-Key` (max. 255 znaků; `IdempotencyInterceptor`, tabulka `IdempotencyRecord`):
  - stejný klíč + stejná metoda, cesta a tělo do 24 h → uložená odpověď, hlavička `Idempotency-Replayed: true`,
  - stejný klíč s jiným požadavkem → `422`,
  - souběžný požadavek se stejným klíčem → `409`,
  - chybové odpovědi se neukládají.
- OpenAPI: UI `/api/docs`, JSON `/api/docs-json` (`@nestjs/swagger`, schémata požadavků z DTO přes CLI plugin; vypnutí `API_DOCS_ENABLED=0`). Pro stránku dokumentace je vypnuté CSP v `helmet`.

### 5.2 Subject (Scope 1)
1. `GET /subject`
2. `POST /subject`
3. `PATCH /subject`
4. `GET /subject/tax-offices`

Backend validace:
- IČO checksum.
- DIČ povinné jen když `isVatPayer=true`.
- `taxOfficePracufo` povinné jen když `isVatPayer=true` a musí existovat v číselníku FÚ.
- `contactPhone` je volitelné; pokud je vyplněno, validuje se povolená sada znaků/délka.
- `contactEmail` je volitelné; pokud je vyplněno, validuje se formát e-mailu.
- `vatPeriodType` povoluje jen `month|quarter`.
- Bankovní účet validace délky/povolených znaků.
- normalizace vstupů (IČO/PSČ bez mezer, země uppercase).
- lookup endpointy pro ARES a adresy:
  1. `GET /registry/company/:ico`
  2. `GET /registry/company-search?q=...`
  3. `GET /registry/address-search?q=...`

### 5.3 Invoices (Scope 2 + 3)
1. `GET /invoices`
2. `POST /invoices` (create draft; s `?issue=true` vytvoří a rovnou vystaví – připravenost se ověří před uložením, neplatný požadavek nespotřebuje číslo)
3. `POST /invoices/reserve-number`
4. `POST /invoices/:id/copy`
5. `GET /invoices/:id`
5a. `GET /invoices/by-number/:invoiceNumber` (detail podle čísla dokladu)
6. `PATCH /invoices/:id`
7. `PATCH /invoices/:id/number` (pokročilá změna čísla dokladu)
8. `POST /invoices/:id/refresh-supplier-snapshot`
9. `POST /invoices/:id/issue`
10. `POST /invoices/:id/mark-paid`
11. `POST /invoices/:id/mark-unpaid`
12. `DELETE /invoices/:id`

`GET /invoices` query:
- `status=all|paid|unpaid|overdue`
- `q=string`
- `page=int`
- `pageSize=10|20|50`
- `year=int`

`GET /invoices` response (rozšíření):
- `year` (aktuálně aplikovaný rok filtru)
- `availableYears[]` (roky, pro které má subjekt alespoň jeden doklad)

Pravidla:
- `DELETE` je povoleno pro koncept vždy; u vystavené / uhrazené faktury s automatickým číslem jen pokud jde o nejvyšší číslo roku, jinak `409` (CR-0065).
- Výchozí `year` je aktuální rok (pokud není explicitně zadán).
- `reserve-number` vrací pouze read-only preview dalšího čísla v roční řadě podle `issueDate` (bez rezervace/bez zápisu).
- `POST /invoices` a `POST /invoices/:id/copy` vytvoří koncept bez čísla (pokud není zadané vlastní číslo) a s prázdným VS (CR-0065).
- `issue` běží transakčně; konceptu bez čísla přidělí číslo `max(auto YYYYNNNNNN v roce) + 1`. `InvoiceNumberSequence` se nastaví na přidělenou hodnotu (evidence, ne zdroj čísla).
- `mark-paid`:
  - pro `issued/overdue` nastaví `status=paid` + `paid_at` (default `today`, nebo explicitní datum z payloadu),
  - pro `paid` umožní změnit `paid_at`, pokud je v payloadu explicitní datum.
- `mark-unpaid` přepne `paid -> issued` a nastaví `paid_at=NULL`; zruší vazbu na platbu z banky a dvojici platba + faktura odmítne (CR-0070).
- Detail faktury obsahuje `bankPayment` (`date`, `counterAccount`, `counterName`, `matchedBy`), nebo `null`.
- `PATCH /invoices/:id/number` validuje neprázdnost + unikátnost čísla v rámci subjektu.
- `POST /invoices/:id/refresh-supplier-snapshot` přepíše `supplierSnapshot` aktuálními údaji subjektu; povoleno jen pro `issued|paid|overdue`.
- `customerIco` se před uložením normalizuje bez mezer.
- FE může využít `GET /registry/company-search` pro předvyplnění odběratele.

### 5.4 PDF export (Scope 4)
1. `GET /invoices/:id/pdf`
2. `GET /invoices/:id/payment-qr` (CR-0062) – JSON `{ iban, bankAccount, amount, currency, variableSymbol, dueDate, paid, spdPayload, qrSvg }`; stejné stavy jako PDF (`draft`/`cancelled` → `409`). Platební údaje počítá `invoice/payment/payment-qr.ts` (`invoicePayment`) společně pro PDF i toto API; QR jako SVG přes `qrcode`.

Pravidla:
- Povolené stavy: `issued|paid|overdue`.
- `draft` vrací `409`.
- Export vrací `application/pdf` stream.
- Pokud se payload změnil od posledního exportu, zvýší se `pdf_version`.
- Renderer používá blokový layout:
  - hlavička + identifikace stran,
  - platební tabulka,
  - položková tabulka,
  - QR + tabulka souhrnu DPH + zvýrazněný grand total.

### 5.4.1 Received documents (CR-0060)
1. `GET /received-documents?year=&q=&page=&pageSize=` – seznam (rok podle DUZP)
2. `POST /received-documents` – založení (podporuje `Idempotency-Key`)
3. `GET|PATCH|DELETE /received-documents/:id`
4. `POST /received-documents/:id/attachments` – multipart, pole `file`; PDF/PNG/JPEG/WEBP/HEIC, max. 15 MB; typ se určuje podle signatury souboru (ne z `Content-Type`), jinak `415`
5. `GET /received-documents/:id/attachments/:attachmentId` – stažení (`Content-Disposition: inline`, `X-Content-Type-Options: nosniff`)
6. `DELETE /received-documents/:id/attachments/:attachmentId`
7. `GET /exchange-rates/cnb?currency=EUR&date=YYYY-MM-DD` (CR-0064) – kurz devizového trhu ČNB platný k danému dni: `{ currency, requestedDate, rateDate, amount, rate, ratePerUnit, source: "cnb" }`. Zdroj `denni_kurz.txt` (URL lze přepsat `CNB_RATES_URL`), minulé lístky se cachují v paměti; budoucí datum `400`, měna mimo lístek `400`, nedostupná ČNB `503`.

Cizí měna (CR-0064): `POST|PATCH /received-documents` přijímá `currency` (ISO 4217, výchozí `CZK`) a `exchangeRate` (Kč za 1 jednotku, max. 6 desetinných míst). U cizí měny jsou `lines[].base|vat` v měně dokladu; bez `exchangeRate` server použije kurz ČNB k `taxableSupplyDate`. Přepočet: `base = round2(baseForeign × kurz)`, DPH u tuzemska `round2(vatForeign × kurz)` (jinak dopočet), u samovyměření vždy `round2(base × sazba)`. Odpověď navíc obsahuje `currency`, `exchangeRate`, `exchangeRateDate` (den lístku ČNB; `null` = ruční kurz), `totalPayableForeign` a u řádků `baseForeign`, `vatForeign`. Při úpravě se stejným kurzem a měnou zůstává `exchangeRateDate` zachováno.

Datový model: `ReceivedDocument` (`internalNumber` – interní číslo `PD` + rok zaevidování + pořadí, unikátní v subjektu, přidělí se při založení jako max + 1 v roce (CR-0065); enum `ReceivedVatRegime`, `taxableSupplyDate`, `deductionDate`, `totalWithoutVat`, `totalVat`, `totalPayable`, `currency`, `exchangeRate`, `exchangeRateDate`, `totalPayableForeign`), `ReceivedDocumentLine` (sazba, základ, DPH v Kč; `baseForeign`, `vatForeign` v měně dokladu), `ReceivedDocumentAttachment` (metadata; soubor v `ATTACHMENTS_DIR` pod náhodným `storageKey`).
Doména: `received-document/domain/received-calculation.ts` (výpočet, validace podle režimu), `tax/vat-id.ts` (VAT ID z EU).
Úložiště: `storage/attachment-storage.service.ts`; `ATTACHMENTS_DIR` (výchozí `./storage/attachments`, v Docker image `/data/attachments`, v CapRoveru persistent directory `/data`).

### 5.4.2 Customers a products (CR-0066, CR-0067)
1. `GET /customers?q=`, `POST /customers`, `GET /customers/:id`, `PATCH /customers/:id`, `DELETE /customers/:id`.
   - Duplicita (stejné IČO, bez IČO stejný normalizovaný název) → `409`.
   - Seznam není stránkovaný (adresář je malý); řazení podle `lastInvoicedAt` sestupně, pak podle názvu.
2. `GET /products?q=`, `POST /products`, `GET /products/:id`, `PATCH /products/:id`, `DELETE /products/:id`.
   - `unitPrice` je text s nejvýše 2 desetinnými místy (akceptuje i desetinnou čárku), výchozí `unit` = `ks`, `vatRate` = 21.
3. `POST /invoices/:id/issue` v téže transakci volá `syncCustomerFromInvoice` (`customer/domain/customer-sync.ts`): najde odběratele podle IČO, jinak podle `normalizeSearchText(name)`, a založí ho nebo aktualizuje (jen pokud faktura není starší než `lastInvoicedAt`).
4. Migrace `20261228120000_customers_products` založí tabulky `Customer` a `Product` a naplní `Customer` z vystavených faktur (okno `ROW_NUMBER` podle IČO, resp. `TRIM(name)`; údaje z poslední faktury).

Datový model: `Customer` (`name`, `ico`, `dic`, adresa, `countryCode`, `lastInvoicedAt`), `Product` (`name`, `unit`, `unitPrice`, `vatRate`); oba patří subjektu (`onDelete: Cascade`).

### 5.4.3 Platby z banky (CR-0070)
1. `GET|PUT|DELETE /bank-connection`, `POST /bank-connection/sync` – jen z webové session (API klíč → `403`). `PUT { token }` token ověří stažením celého okna a výpis rovnou zpracuje.
2. `GET /bank-payments` – platby čekající na potvrzení včetně nabízených faktur; `mode: choose | all`.
3. `POST /bank-payments/:id/confirm { invoiceIds }`, `POST /bank-payments/:id/reject { invoiceIds }` – i přes API klíč; když se návrh nebo faktura mezitím změnily, `409`.
4. `PATCH /invoices/:id` a `POST /invoices/:id/mark-paid` přijímají volitelné `expectedPaid` (jak klient fakturu viděl); při neshodě `409`.

Datový model: `BankConnection` (jedna na subjekt), `BankPayment` (unikátní subjekt + účet + ID pohybu; `matched | suggested`), `BankPaymentRejection` (ID pohybu + faktura), `KnownPayer` (účet plátce + odběratel).

- **Pravidla:** čistá funkce `bank/domain/match-payments.ts`. Volá ji kontrola i `GET /bank-payments`, návrhy se tedy vždy počítají z aktuálního stavu faktur.
- **Kontrola:** `BankSyncScheduler` každou hodinu, poprvé minutu po startu. Pokaždé načte celých 89 dní a zpracuje je v jedné transakci; opakování nic nezmění. Pro subjekt běží vždy jen jedna kontrola (zámek v procesu, appka má jednu instanci).
- **Fio klient:** `bank/fio/fio-client.ts`. Token je součástí URL, proto se URL ani původní chyba z `fetch` nikam nepředávají; ven jde jen `FioError` s druhem chyby.
- **Token:** AES-256-GCM (`bank/token-cipher.ts`), jako AAD slouží ID subjektu. Po 3 odmítnutích za sebou má připojení stav `token_invalid`, zkouší se ale dál.

### 5.5 Tax reports (Scope 5)
1. `POST /tax-reports/preview`
2. `POST /tax-reports/export`

`POST /tax-reports/preview` vstup:
- `reportType`: `vat_return|control_statement`
- `periodType`: `month|quarter`
- `year`
- `value` (1-12 nebo 1-4)

`POST /tax-reports/preview` výstup `summary`:
- `vat_return`: `rows` (řádky přiznání `r1_base` … `r65_excessDeduction`),
- `control_statement` (CR-0063): oddíly ze stejného mapování jako XML:
  - vydané: `a1[]`, `a4[]`, `a5` (souhrn nebo `null`),
  - přijaté: `a2[]` (VAT ID dodavatele z EU), `b1[]`, `b2[]` (kmenové DIČ dodavatele), `b3` (souhrn nebo `null`),
  - částky po sazbách: `base21`, `vat21`, `base12`, `vat12`.

`POST /tax-reports/export`:
- stejné vstupy jako preview
- odpověď: `application/xml`
- soubor se vždy generuje z aktuálních dat (bez historie exportů v UI).
- `vat_return` exportuje FU strukturu `Pisemnost/DPHDP3`.
- `control_statement` exportuje FU strukturu `Pisemnost/DPHKH1`.
- názvy souborů:
  - `${ICO}_DPH_${YEAR}${PERIOD}M|Q.xml`
  - `${ICO}_DPHKH_${YEAR}${PERIOD}M|Q.xml`
  - `PERIOD=01..12` pro `month`, `PERIOD=1..4` pro `quarter`
  - příklad: `24755851_DPH_202601M.xml`, `24755851_DPHKH_20254Q.xml`
- mapování `VetaP`:
  - `c_pracufo` se bere z `subject.taxOfficePracufo`,
  - `c_ufo` se mapuje na nadřazený úřad:
    - `lookupKey = first2(c_pracufo) + "00"`,
    - lookup v `c_ufo.xml` na záznamu `k_ufo_vema=lookupKey` a `d_zaniku=""`,
    - do XML jde `c_ufo` z nalezeného záznamu,
  - `c_telef` a `sest_telef` se berou z `subject.contactPhone` (jinak prázdný string),
  - `email` se bere z `subject.contactEmail` (jinak prázdný string),
  - `street` se při exportu rozpadá na `ulice`, `c_pop`, `c_orient` (pokud adresa obsahuje čísla).

## 6. Klíčové transakční scénáře

### 6.1 Registrace uživatele
1. Validace vstupu (`email`, `heslo`, `potvrzení hesla`).
2. V DB transakci:
   - kontrola unikátnosti e-mailu,
   - vytvoření uživatele s `password_hash`,
   - vytvoření session.
3. Nastavení auth cookie.

Poznámka:
- Heslo: min. 8 znaků, speciální znak není povinný.

### 6.2 Přihlášení uživatele
1. Ověření credentials.
2. Vytvoření session záznamu (`user_sessions`).
3. Nastavení auth cookie.
4. Aktualizace `users.last_login_at`.

### 6.3 Reset hesla
1. `forgot-password`: vytvoření jednorázového tokenu a odeslání e-mailu.
2. `reset-password`:
   - validace tokenu,
   - update `users.password_hash`,
   - označení tokenu jako použitý,
   - revokace všech aktivních session uživatele.

### 6.4 Vystavení faktury
1. Validace draftu.
2. DB transakce:
   - update faktury na `issued`,
   - pokud draft nemá `invoiceNumber` (běžný stav od CR-0065), backend při transakčním zápisu přidělí další číslo podle `max(auto YYYYNNNNNN v roce) + 1`,
   - `variableSymbol` se zachová (pokud je prázdný, doplní se `invoiceNumber`).
3. Commit.

### 6.4.1 Editace vystavené faktury
1. `PATCH /invoices/:id` je povoleno i pro stav `issued`.
2. V běžném UI není `invoiceNumber` samostatné editovatelné pole; změna čísla probíhá jen přes pokročilé volby.
3. `variableSymbol` se defaultně bere z `invoiceNumber`, ale pokud je odeslán explicitně, backend ho respektuje.
4. Frontend po úspěšném `PATCH` v režimu edit přesměruje uživatele zpět na `/invoices` se stejným query stringem.

### 6.4.2 Pokročilé zásahy
1. `PATCH /invoices/:id/number` mění číslo dokladu i u již uhrazené faktury.
2. Volitelně lze synchronizovat variabilní symbol na novou hodnotu čísla dokladu.
3. `POST /invoices/:id/mark-unpaid` vrací uhrazenou fakturu do stavu `issued`.
4. `POST /invoices/:id/mark-paid` s explicitním `paidAt` umožní změnu data úhrady i u již uhrazené faktury.
5. Frontend zpřístupňuje pokročilé zásahy přes zanořenou sekci v detailu faktury.
6. Při vytváření nové faktury je v pokročilé sekci volba `Použít vlastní číslo dokladu`; backend pro ruční číslo nevyžaduje formát `YYYYNNNNNN`.
7. `POST /invoices/:id/refresh-supplier-snapshot` je explicitní vědomá akce; běžná editace faktury dodavatelský snapshot sama nepřepisuje.

### 6.5 Kopie faktury
1. FE po akci `Kopie` otevře editor nové faktury (`/invoices/new`) se zdrojovým `invoiceId` v query.
2. FE načte zdrojovou fakturu a předvyplní odběratele, položky, poznámku a daňovou klasifikaci.
3. FE nastaví nové datumy (`issueDate=today`, `taxableSupplyDate=today`, `dueDate=+defaultDueDays`) a vyžádá preview čísla z číselné řady.
4. Nový doklad vznikne až při `Uložit`/`Vystavit fakturu` přes `POST /invoices`.

### 6.6 Mazání faktury
1. Ověřit `status=draft`.
2. Smazat fakturu (cascade položek).
3. Vrátit `204`.

### 6.7 Export PDF
1. Načíst fakturu + položky + subject snapshot.
2. Ověřit pravidla exportu.
3. Sestavit render payload + hash.
4. Pokud hash != `pdf_payload_hash`:
   - `pdf_version += 1`,
   - uložit nový hash.
5. Vyrenderovat sekce dokumentu v pořadí:
   - hlavička dokladu,
   - strany dokladu,
   - platební tabulka,
   - položková tabulka,
   - QR + souhrn DPH + grand total,
   - patička.
6. Streamovat PDF.

### 6.8 Export XML daňových podkladů
1. Spočítat dataset pro období.
2. Sestavit XML dle typu podání:
   - `vat_return` -> `DPHDP3` + `VetaD/VetaP/Veta1..Veta6`,
   - `control_statement` -> `DPHKH1` + `VetaD/VetaP/VetaA4/VetaC` v tomto pořadí.
3. Validovat proti XSD.
4. Vrátit XML stream.

### 6.9 Registry lookup (ARES + adresa)
1. FE odešle dotaz na interní `registry` endpoint.
2. API validuje vstup a zavolá externí službu:
   - ARES pro firmy,
   - Nominatim/OpenStreetMap pro adresy.
3. API odpověď normalizuje na interní datový model.
4. FE použije výsledek pro předvyplnění formuláře; uživatel může hodnoty ručně upravit.
5. Při výpadku externí služby API vrátí kontrolovanou chybu, ruční vstup zůstává dostupný.

## 7. Frontend technický návrh

### 7.1 Routing
- React Router routes odpovídají funkční mapě:
  - `/`
  - `/onboarding/start`
  - `/auth/login`
  - `/auth/forgot-password`
  - `/auth/reset-password`
  - `/onboarding/subject`
  - `/invoices`
  - `/invoices/new`
  - `/invoices/payments`
  - `/invoices/:invoiceId`
  - `/invoices/:invoiceId/edit`
  - `/invoices/:invoiceId/copy`
  - `/tax-reports`
  - `/settings/subject`
  - `/settings/bank`
  - `/settings/api`
- Chráněné routy aplikace jsou seskupeny do společného layoutu (`AppLayout`) přes nested routing.

### 7.2 Stav a data
- Server state: `TanStack Query` (`QueryClientProvider` v `main.tsx`): seznam faktur (`['invoices', filtr]`), detail (`['invoice', id]`), subjekt (`['subject']`), náhled DPH (`['tax-preview', období]`). Po změně dokladu se aktualizuje cache detailu a zneplatní seznam.
- Formuláře: lokální stav + sdílené čisté moduly se stavem a validací:
  - editor faktury `features/invoice-editor/editor-state.ts` (výpočty zaokrouhlují po řádcích half-even stejně jako API, přijímají desetinnou čárku; testy ve Vitestu),
  - subjekt `features/subject/subject-form-state.ts` (jedna validace pro nastavení i onboarding).
- Kontext seznamu faktur (stav, hledání, stránka, rok) je v URL query parametrech.
- Auth guard:
  - veřejné routy: `/`, `/auth/*`, `/onboarding/start`,
  - ostatní routy vyžadují validní session (`/auth/me`),
  - aplikační routy pod `AppLayout` vyžadují navíc existující subjekt (`me.hasSubject=true`), jinak redirect na `/onboarding/subject`.

### 7.3 UI komponenty (CR-0059)
- Knihovny: **Tailwind CSS v4** (`@tailwindcss/vite`) + **shadcn/ui** (styl new-york, Radix UI, ikony lucide-react, toasty sonner). Komponenty shadcn v `src/components/ui` (generované CLI, upravují se jen výjimečně), alias `@/` → `src/`.
- Aplikační komponenty v `src/components/app`:
  - `PageHeader` – titulek, popis, akce stránky,
  - `StatusBadge` – stav dokladu (tečka + text, barvy z tokenů `--status-*`),
  - `Field` – popisek + prvek + nápověda,
  - `RegistryLookup` – vyhledání v ARES / adresách s výběrem,
  - `ConfirmProvider` + `useConfirm()` – potvrzovací dialog místo `window.confirm`.
- Výsledky akcí se hlásí toastem (`toast.success/error`), chyby akcí nenahrazují obsah stránky.
- Funkční celky: `features/invoice-editor` (sekce odběratele a položek), `features/subject` (sekce identifikace, sídla, DPH, plateb – skládá je `SubjectForm` i `OnboardingSubjectWizard`).

### 7.4 Design foundation (varianta A „Klidná přehlednost“)
- Tokeny v `apps/web/src/index.css` (CSS proměnné shadcn: `--background`, `--foreground`, `--primary` = `#0f766e`, `--muted`, `--border`, `--destructive`…, plus `--status-*` pro stavy dokladů), písmo Inter.
- App shell (`AppLayout`): bílý sidebar se sekcemi *Doklady* a *Daně*, dole nastavení a uživatelské menu (dropdown s odhlášením); pod `lg` se sidebar mění na horní lištu s rozbalovacím menu. Obsah má max. šířku 1080 px.
- Veřejné stránky (`PublicLayout` + `SiteHeader`): landing, přihlášení (`AuthLayout` – informační sloupec + karta s formulářem), onboarding, 404.
- Seznam faktur: záložky stavů s počty za celý rok (`statusCounts` z API), hledání, výběr roku, tabulka s akcemi „Stáhnout PDF“ + menu „⋯“ (otevřít, upravit, kopírovat, smazat).
- Detail faktury: hlavička se stavem a kontextovou primární akcí (vystavit / označit jako uhrazenou), dialogy pro úhradu a změnu čísla, pokročilé akce v menu „⋯“.
- Editor faktury: dvousloupcové rozvržení, vpravo lepící souhrn s akcemi.
- Responzivita: tabulky se posouvají vodorovně v kontejneru, záložky stavů jsou posuvné, formulářové mřížky se na mobilu skládají do jednoho sloupce.

## 8. Výpočty a formátování

### 8.1 Finanční výpočty
- Výpočty probíhají na backendu.
- Frontend jen zobrazuje výsledky.
- Decimal aritmetika přes knihovnu (`decimal.js`), nikdy `float`.

### 8.2 Datum a čas
- Ukládání timestampů v UTC.
- Neočekávané chyby (HTTP 5xx) loguje globální `HttpExceptionFilter` včetně metody, URL, `x-request-id` a stacku; klient dostává jen obecnou zprávu.
- Business pravidla (splatnost, overdue) podle `Europe/Prague`.
- Datumy dokladů (vystavení, DUZP, splatnost, úhrada) jsou kalendářní dny uložené jako UTC půlnoc; „dnes“ se určuje podle kalendáře `Europe/Prague` nezávisle na `TZ` serveru (`apps/api/src/utils/date-only.ts`). Frontend je zobrazuje v UTC a výchozí datum v editoru bere z lokálního kalendáře prohlížeče (`apps/web/src/date-utils.ts`).
- Formát zobrazení: `DD.MM.YYYY`.

### 8.3 Měna
- V1 pouze `CZK`.
- Formát částek: `1 234,56 Kč`.

## 9. PDF a QR (SPD)

### 9.1 PDF renderer
- Server-side render do PDF.
- Embedded font s podporou češtiny.
- Layout odpovídá funkční specifikaci Scope 4.
- Vícestránkový výstup: `bufferPages: true`, položky se zalamují na další strany, patička se stránkováním se kreslí po vykreslení obsahu na všechny strany.
- Vizuální baseline pro v1 odpovídá referenci `doc/examples/Vydaná faktura - 0126.pdf`.

### 9.2 SPD payload
- Povinná pole: `ACC`, `AM`, `CC`, `X-VS`.
- `ACC` se skládá z IBAN.
- Převod CZ účtu (`prefix/number/bankCode`) -> `CZ IBAN` probíhá backendově.
- `bankCode` se na webu udržuje jako 4místný kód banky z lokálního exportu oficiálního číselníku ČNB; název banky se do DB neukládá.

### 9.3 Chybové stavy
- Chybějící bankovní údaje: `422 Unprocessable Entity`.
- Nevalidní IBAN/SPD payload: `422`.

## 10. XML výstupy pro daňová podání

### 10.1 Obecně
- Každý typ podání má vlastní mapper dat -> XML model.
- Nad výsledkem probíhá XSD validace (`xmllint-wasm`, bez nativních závislostí; `apps/api/src/tax-reports/fu-xsd-validator.ts`).
- Atributy s prázdnou hodnotou se do XML nevypisují (XSD je u typovaných atributů odmítá); telefon se normalizuje bez mezer (max. 14 znaků).
- Pravidla DPH režimů (kdy se účtuje DPH, doložky na PDF, kódy předmětu plnění) jsou v `apps/api/src/tax/vat-regime.ts`; web má zrcadlový číselník kódů v `apps/web/src/vat-regime.ts`.
- Chyby mapování/validace vrací `422` s detailním listem problémů.
- Pro `vat_return` a `control_statement` se používá FU-compatible struktura atributových vět (`Veta*`).
- Pro mapování místní příslušnosti FÚ se používá číselník `apps/api/assets/tax/c_ufo.xml`.
- Referenční XSD podklady jsou dostupné v `apps/api/assets/xsd/`.

### 10.2 Typy exportu v1
1. `Přiznání k DPH`
2. `Kontrolní hlášení`

Mapování v1:
1. `Přiznání k DPH` -> `Pisemnost/DPHDP3`
2. `Kontrolní hlášení` -> `Pisemnost/DPHKH1`
   - mapování řádků/oddílů viz funkční specifikace 5.7.1 a 5.7.2.
3. Referenční struktury: `doc/examples/iDoklad_DPH3_2025Q04B`, `doc/examples/iDoklad_DPHKH_2025Q04B`

### 10.3 Strategie verzování běhů
- Verze běhu je interní metadata.
- XML soubor se nearchivuje, vždy se generuje z aktuálních dat.

## 11. Bezpečnost a audit

### 11.1 API bezpečnost
- `helmet`, `cors`, size limits.
- Basic rate limit na write endpointy.
- Validace všech vstupů na DTO vrstvě.
- Hesla hashovaná přes `argon2id`.
- Session cookie:
  - `httpOnly`,
  - `secure` (mimo local dev),
  - `sameSite=lax`.
- Přísnější rate limiting na auth endpointy (`/auth/login`, `/auth/forgot-password`).
  - Existuje jen jeden globální throttler `default` (150 req/min na route a IP); auth endpointy ho zpřísňují přes `@Throttle({ default: ... })`. Další pojmenované throttlery nepřidávat – `@nestjs/throttler` je aplikuje na všechny routy.

### 11.2 Auditní logika
- `created_at`, `updated_at` na hlavních tabulkách.
- `pdf_export_metadata` jako audit PDF exportů.
- `user_sessions` a `password_reset_tokens` jako audit auth operací.

### 11.3 Přístupový model v1
- 1 uživatel = 1 subjekt.
- Multi-user role model je mimo v1.

## 12. Testovací strategie

### 12.1 Unit testy
- Výpočet DPH a součtů.
- IČO validace.
- IBAN/SPD builder.
- Mappery pro XML.
- Validace hesla.
- Hash/verify auth helpery.

### 12.2 Integrační testy
- Auth lifecycle: register -> login -> me -> logout.
- Forgot/reset password včetně revokace session.
- CRUD Subject.
- Subject onboarding včetně lookupu přes interní `registry` API.
- Invoice lifecycle: create -> issue -> paid.
- Invoice editor: lookup odběratele + ruční editace po předvyplnění.
- Delete draft vs. zákaz delete issued.
- PDF export a verze včetně layout smoke kontroly.
- Tax report export (přímý export XML bez historie v UI).
- Kontrola, že `vat_return` export obsahuje `DPHDP3` a `Veta1..Veta6`.
- Kontrola, že `control_statement` export obsahuje `DPHKH1` a `VetaA4/VetaC`.
- Platby z banky nad skutečnou SQLite se všemi migracemi a falešným Fio klientem (`bank/bank.integration.spec.ts`).

### 12.3 E2E testy
- Registrace -> onboarding subjektu -> invoices landing.
- Onboarding -> vytvoření faktury -> export PDF.
- Seznam faktur: filtry + stránkování + návrat kontextu.
- DPH podklady: přímý export XML.

## 13. Nefunkční požadavky

### 13.1 Výkonové cíle v1
- `GET /invoices` p95 < 500 ms pro dataset do 10k faktur/subjekt.
- `GET /invoices/:id/pdf` p95 < 2 s.
- `POST /tax-reports/export` p95 < 5 s pro běžné období.

### 13.2 Dostupnost a provoz
- Lokální provoz přes Docker Compose.
- Produkce: CapRover, jedna appka s perzistentním adresářem `/data` (viz `doc/nasazeni-caprover.md`).

### 13.3 Logging a observabilita
- Strukturované logy JSON.
- Request ID korelace mezi web/api.
- Error tracking hook (Sentry-compatible).

## 14. Potvrzená rozhodnutí
1. Automatická číselná řada faktur používá formát `YYYYNNNNNN` (např. `2026000001`); pokročilý režim umožňuje ruční číslo dokladu bez formátového omezení.
2. V1 používá login (single-user bez autentizace se nepoužije).
3. PDF renderer pro v1 je `pdfkit`.
4. Registrace ve v1 nevyžaduje ověření e-mailu před prvním přihlášením.
5. Ve v1 je povolena samoregistrace bez pozvánky.
6. Odhlášení ukončí pouze aktuální session.

## 15. Potvrzené rozhodnutí k XSD verzím
1. XML schémata jsou konfigurovatelná přes env.
2. Aplikace povolí pouze whitelist podporovaných verzí.
3. V kódu je definována výchozí pinned verze pro každý typ podání.

## 16. Technický proces Change Request

### 16.1 Vazba CR -> kód
1. Každý CR má vlastní záznam v `doc/change-requesty/`.
2. V commitu implementace se uvádí odkaz na CR ID v textu commit message nebo v popisu PR.
3. Pokud CR mění API/DB, musí obsahovat explicitní seznam dotčených endpointů/migrací.

### 16.2 Implementační pravidla
1. Změny datového modelu jsou pouze forward přes Prisma migrace.
2. Breaking změny kontraktu se řeší verzováním endpointu nebo kompatibilní přechodovou vrstvou.
3. Každý CR musí mít minimálně:
   - build zelený,
   - unit/integration testy zelené,
   - smoke ověření dotčeného flow.

### 16.3 Klasifikace dopadu CR
Technický dopad CR se značí:
1. `T0` - pouze textace/UI copy, bez dopadu na API/DB.
2. `T1` - změna FE/BE logiky bez migrace DB.
3. `T2` - změna API nebo DB migrace.
4. `T3` - architektonická změna (security/performance/provoz).

### 16.4 Povinná technická část CR
Každý CR musí obsahovat:
1. Dotčené soubory/moduly.
2. Rizika a fallback plán.
3. Test plan (co přesně ověřit).
4. Rollout poznámku (nutnost migrace, env změn, restartu služeb).
