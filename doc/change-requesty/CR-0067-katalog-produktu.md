# CR-0067 - Katalog produktů

## 0. Metadata
- ID: `CR-0067`
- Datum: `2026-12-28`
- Stav: `Implementováno`
- Priorita: `Should`
- Technický dopad: `T2` (migrace DB)
- Úkol: `FAK-1007`

## 1. Business kontext
- Stejné položky (např. „Balíček 5 lekcí – 1 600 Kč“) se musely na každou fakturu vypisovat ručně.

## 2. Cílový stav
- **Stránka `Produkty`:** název, jednotka, cena za jednotku, sazba DPH (jen u plátce); přidání, úprava, smazání.
- **Editor faktury:**
  - popis položky nabízí při psaní produkty; výběr doplní popis, jednotku, cenu a sazbu,
  - položku, která v katalogu není, lze uložit ikonou záložky.
- Podrobně: funkční specifikace §7d, technická specifikace §5.4.2.

## 3. Mimo rozsah
- Sklad, varianty, kategorie, ceny v cizí měně.

## 4. Ověření
- **API:** založení produktu s desetinnou čárkou (`350,50` → `350.50`), výchozí jednotka a sazba.
- **Lokální instance:**
  - v editoru faktury se po napsání „bal“ nabídl „Balíček 5 lekcí“,
  - výběr doplnil jednotku `balíček` a cenu `1600.00`; součet faktury 1 600 Kč,
  - stránka Produkty zobrazuje katalog (u neplátce bez sloupce DPH).
