# CR-0066 - Adresář zákazníků

## 0. Metadata
- ID: `CR-0066`
- Datum: `2026-12-28`
- Stav: `Implementováno`
- Priorita: `Should`
- Technický dopad: `T2` (migrace DB)
- Úkol: `FAK-1008`

## 1. Business kontext
- Odběratel se u každé faktury vypisoval znovu, i když se fakturuje stále stejným lidem (požadavek uživatelky, která fakturuje lekce).

## 2. Cílový stav
- **Stránka `Zákazníci`:** seznam, hledání, přidání, úprava (včetně ARES) a smazání.
- **Automatické plnění:**
  - při vystavení faktury se odběratel uloží nebo aktualizuje (shoda podle IČO, bez IČO podle názvu),
  - při nasazení se adresář naplní z dosud vystavených faktur.
- **Editor faktury:** pole `Název / jméno` nabízí při psaní zákazníky z adresáře a výběr vyplní celou adresu.
- Podrobně: funkční specifikace §7c, technická specifikace §5.4.2.

## 3. Mimo rozsah
- Kontaktní údaje (e-mail, telefon) a odesílání faktur e-mailem.
- Výchozí splatnost nebo poznámka per zákazník.

## 4. Ověření
- **Testy:** `customer-sync.spec.ts` (shoda IČO / název bez diakritiky, založení, aktualizace jen z novější faktury); test vystavení v `invoice.numbering.spec.ts`.
- **Migrace na databázi se vzorovými fakturami:** jedna položka na IČO s adresou z poslední faktury, odběratel bez IČO podle názvu, koncept se nepřenesl.
- **Lokální instance:**
  - vystavení faktury založilo zákazníka,
  - ruční duplicita (jiná velikost písmen, bez diakritiky) → `409`,
  - v editoru faktury se po napsání „pet“ nabídla „Petra Svobodová“ a výběr vyplnil adresu,
  - dialog úpravy na stránce Zákazníci funguje.
