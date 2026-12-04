# CR-0063 - Náhled kontrolního hlášení včetně přijatých dokladů

## 0. Metadata
- ID: `CR-0063`
- Datum: `2026-12-04`
- Stav: `Implementováno`
- Priorita: `Should`
- Technický dopad: `T1`
- Úkol: `FAK-786`

## 1. Business kontext
- `POST /tax-reports/preview` pro `control_statement` vracel jen oddíly A.1, A.4 a A.5. Přijaté doklady (A.2, B.1, B.2, B.3) v náhledu chyběly, i když je XML export obsahoval správně.
- Web náhled kontrolního hlášení vůbec nezobrazoval, jen popis oddílů a tlačítko exportu.
- Při kontrole podání tak nešlo bez stažení XML ověřit, že se přijaté doklady započítaly.

## 2. Cílový stav
- **API:** souhrn náhledu KH obsahuje i oddíly přijatých dokladů. Data pocházejí ze stejného mapování (`mapControlStatement`) jako XML:
  - `a2[]`: `documentId`, `documentNumber`, `supplierName`, `supplierVatId` (VAT ID vč. kódu státu), částky po sazbách,
  - `b1[]`: navíc `supplierDic` (kmenová část) a `reverseChargeCode`,
  - `b2[]`: navíc `supplierDic` a `totalWithVat`,
  - `b3`: `documentCount` + souhrnné částky, nebo `null`.
  - Částky po sazbách: `base21`, `vat21`, `base12`, `vat12`.
- **Web (DPH podklady):** karta Kontrolní hlášení zobrazuje náhled všech neprázdných oddílů (A.1, A.2, A.4, A.5, B.1, B.2, B.3) s čísly dokladů, protistranou a DPH.

## 3. Rozsah změn
- **API:**
  - `tax-reports/mapping/control-statement.mapping.ts`: `counterpartyName` u řádků A.2 a B.1/B.2,
  - `TaxReportsService.buildControlStatementSummary`: nové oddíly `a2`, `b1`, `b2`, `b3`.
- **Web:**
  - `previewControlStatement` a typ `ControlStatementPreviewSummary` v `tax-reports-api.ts`,
  - komponenta `ControlStatementPreview` v `TaxReportsPage.tsx`.
- **Dokumentace:** technická specifikace 5.5.

## 4. Test plan
- **Jednotkové testy:**
  - API: náhled KH s přijatými doklady (služba z EU → A.2, tuzemský nad 10 000 Kč → B.2, do 10 000 Kč → B.3),
  - web: vykreslení oddílů A.2/B.2/B.3 a prázdného období.
- **Ruční ověření po nasazení** proti ostrým datům Q4 2026: náhled musí odpovídat větám `VetaA2`, `VetaB2` a `VetaB3` v exportovaném XML.
