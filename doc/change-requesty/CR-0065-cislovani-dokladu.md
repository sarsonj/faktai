# CR-0065 - Číslování dokladů bez děr a interní číslo přijatých dokladů

## 0. Metadata
- ID: `CR-0065`
- Datum: `2026-12-05`
- Stav: `Implementováno`
- Priorita: `Must`
- Technický dopad: `T2` (migrace DB)
- Úkol: `FAK-798`

## 1. Business kontext
- **Díry v řadě vydaných faktur.** V produkční řadě 2026 chybí čísla `2026000004`–`2026000021`.
  - Příčina: číslo se přidělovalo už při uložení konceptu a při kopii faktury, a to z čítače, který nikdy neklesal. Smazaný nebo nevystavený koncept tak číslo spotřeboval natrvalo.
  - Díru mohlo vytvořit i smazání vystavené faktury uprostřed řady.
- **Přijaté doklady neměly interní číslo.** Evidovaly se jen pod číslem dodavatele, které je u každého dodavatele v jiném formátu a může se opakovat.

## 2. Cílový stav
- **Vydané faktury:**
  - Koncept (nový i kopie) nemá číslo ani VS, pokud uživatel nezadal vlastní.
  - Číslo `YYYYNNNNNN` se přidělí až při vystavení, jako nejvyšší číslo roku + 1. VS se doplní z čísla, pokud nebyl zadán ručně.
  - Smazání:
    - koncept lze smazat vždy,
    - vystavenou / uhrazenou fakturu z automatické řady jen jako poslední číslo roku (jinak `409` s vysvětlením).
  - Náhled čísla (`reserve-number`) a nadpis editoru dál ukazují číslo, které faktura dostane při vystavení.
- **Přijaté doklady:**
  - Interní číslo `PD` + rok zaevidování + čtyřmístné pořadí (např. `PD20260001`). Přidělí se při založení jako max + 1 v roce a dál se nemění.
  - V seznamu i v editoru je hlavním označením dokladu; číslo dodavatele je uvedené pod ním. Vyhledávání hledá i podle interního čísla.
  - Do kontrolního hlášení jde dál číslo dokladu dodavatele.

## 3. Mimo rozsah
- Přečíslování existujících vystavených faktur: chybějící čísla `2026000004`–`2026000021` zůstávají. Vystavené daňové doklady se zpětně nepřečíslovávají; nové faktury navazují na `2026000028`.

## 4. Technické řešení
- `InvoiceService`:
  - `createDraft`, `updateInvoice` a `copyInvoice` číslo nepřidělují,
  - `issueInvoice` volá `reserveNextInvoiceNumber`, který počítá `max + 1` a hodnotu zapíše do `InvoiceNumberSequence` (jen evidence),
  - `deleteInvoice` hlídá poslední číslo řady.
- Migrace `20261205090000_received_document_internal_number`:
  - přidá `ReceivedDocument.internalNumber`,
  - existujícím dokladům doplní čísla podle `createdAt` v rámci subjektu a roku,
  - přidá unikátní index `(subjectId, internalNumber)`.
  - Tabulka se přestaví (odstranění pomocného výchozího `''`). Ověřeno na databázi s daty: řádky rozpisu i přílohy zůstanou.
- `ReceivedDocumentService.create`: číslo se přiděluje v transakci, při souběhu (unikátní index) až 3 pokusy.
- Převod ze staré PostgreSQL databáze (`import-from-postgres`) doplní interní čísla stejně jako migrace.

## 5. Akceptační kritéria
1. Uložení a smazání konceptu ani kopie faktury nespotřebuje číslo; další vystavená faktura navazuje bez díry.
2. Smazání vystavené faktury uprostřed řady vrátí `409`; smazání poslední faktury číslo uvolní.
3. Nový přijatý doklad dostane `PD{rok}{pořadí}`; existující doklady dostanou čísla migrací.

## 6. Ověření
- **Testy:** API 118/118 (nové `invoice.numbering.spec.ts`, `received-numbering.spec.ts`), web 6/6, lint, build.
- **Lokální instance s dočasnou SQLite:**
  - faktury:
    - koncept → vystavení `2026000001`,
    - smazaný koncept nic nespotřeboval, kopie → `2026000002`, další → `2026000003`,
    - smazání `…002` → `409`; smazání `…003` → OK a další vystavená dostala opět `…003`,
  - přijaté doklady:
    - `PD20260001`–`PD20260003`,
    - po smazání posledního dostal nový opět `PD20260003`,
    - hledání podle `pd20260002` funguje,
  - UI seznamu a editoru zkontrolováno vizuálně.
