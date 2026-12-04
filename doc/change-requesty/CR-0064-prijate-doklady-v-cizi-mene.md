# CR-0064 - Přijaté doklady v cizí měně s kurzem ČNB

## 0. Metadata
- ID: `CR-0064`
- Datum: `2026-12-04`
- Stav: `Implementováno`
- Priorita: `Should`
- Technický dopad: `T2` (migrace DB)
- Úkol: `FAK-787`

## 1. Business kontext
- Část nákladů chodí v cizí měně (Anthropic a DeepL v EUR, Appfigures v USD). Dosud se musely ručně přepočítat na Kč a kurz zapsat do poznámky.

## 2. Pravidlo přepočtu (ověřeno)
- **§ 4 odst. 5 ZDPH:** cizí měna se přepočítává kurzem platným ke dni vzniku povinnosti přiznat daň (DUZP). Použije se kurz devizového trhu vyhlášený ČNB, případně poslední kurz vyhlášený ECB. Aplikace používá ČNB.
- **Platnost kurzu ČNB:** kurz se vyhlašuje každý pracovní den ve 14:30. Platí pro daný pracovní den a pro následující sobotu, neděli a státní svátek. Lístek ČNB pro víkendové datum proto vrací kurz posledního pracovního dne.
- **Tuzemský dodavatel fakturující v cizí měně** uvádí DPH v Kč podle svého kurzu. Kurz lze v aplikaci přepsat ručně, aby částky odpovídaly dokladu.

## 3. Cílový stav
- **Doklad:**
  - nová pole měna (výchozí `CZK`) a kurz (Kč za 1 jednotku),
  - u cizí měny se rozpis zadává v měně dokladu a server ho přepočte na Kč,
  - do DPH a kontrolního hlášení jdou jen částky v Kč (beze změny mapování podání).
- **Kurz:**
  - když chybí, server načte kurz ČNB k DUZP,
  - v editoru je tlačítko `Kurz ČNB` a kurz se automaticky přenačte po změně měny nebo DUZP,
  - ruční kurz je možný,
  - u dokladu se ukládá den lístku ČNB.
- **Zaokrouhlení:**
  - základ v Kč: `round2(základ v měně × kurz)`,
  - DPH u tuzemska: `round2(DPH v měně × kurz)` (prázdné DPH se dopočte ze základu v Kč),
  - DPH u samovyměření: vždy `round2(základ v Kč × sazba)`.
- **Zobrazení:** seznam i souhrn dokladu ukazují částku k úhradě v měně dokladu.

## 4. Rozsah změn
- **DB:**
  - migrace `20261204184107_received_document_currency`: `ReceivedDocument.currency|exchangeRate|exchangeRateDate|totalPayableForeign` a `ReceivedDocumentLine.baseForeign|vatForeign`,
  - jde jen o `ADD COLUMN`, existující doklady zůstávají v CZK.
- **API:**
  - modul `exchange-rate` (parser lístku ČNB, `ExchangeRateService` s cache, `GET /exchange-rates/cnb`),
  - `computeReceivedDocument` s kurzem,
  - DTO, služba a mapper přijatých dokladů.
- **Web:**
  - editor (měna, kurz, `Kurz ČNB`, souhrn v měně i v Kč),
  - seznam (částka v měně),
  - `getCnbExchangeRate`, `formatCurrency`.
- **Dokumentace:** funkční specifikace 7b bod 10, technická specifikace 5.4.1.

## 5. Test plan
- **Jednotkové testy:**
  - parser lístku ČNB (kurz za množství, např. 100 JPY),
  - služba (víkend → lístek pátku, cache, neznámá měna 400, budoucí datum 400, výpadek 503),
  - výpočet (služba z EU 180 EUR × 24,335 = 4 380,30 Kč, DPH 919,86; tuzemsko v EUR; CZK beze změny; nekladný kurz).
- **E2E na lokální instanci proti živému ČNB:**
  - Anthropic 180 EUR bez kurzu → kurz 24,335 (ČNB 2. 12. 2026), DPH 919,86, v přiznání ř. 5 i ř. 43 = 920,
  - úprava se stejným kurzem zachová den lístku,
  - Appfigures 19,24 USD → 432,50 Kč,
  - AED → 400 s výzvou k ručnímu kurzu,
  - editor zkontrolován v prohlížeči.
