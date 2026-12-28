# CR-0068 - Nová homepage (varianta A „Papír a čísla“)

## 0. Metadata
- ID: `CR-0068`
- Datum: `2026-12-28`
- Stav: `Implementováno`
- Priorita: `Could`
- Technický dopad: `T1` (jen frontend)
- Úkol: `FAK-1009`

## 1. Business kontext
- Homepage působila „AIčkovsky“:
  - lesklé generované ilustrace s jiskřičkami,
  - nadpis „…který fakt naprogramovala AI“,
  - šablonovitá mřížka tří karet.
- Ze tří navržených směrů vlastník vybral variantu A.

## 2. Cílový stav
- **Pozadí a písmo:** teplé papírové pozadí, nadpisy patkovým písmem Newsreader, text v Inter, akcent teal `#0f766e`.
- **Hero:**
  - nadpis „Fakturuj v klidu. DPH se sečte samo.“,
  - jedno hlavní tlačítko (`Vytvořit účet`, přihlášenému `Pokračovat do aplikace`),
  - odkaz „Co všechno umí“.
- **Hero obrázek:** místo ilustrace ukázková faktura s QR kódem vykreslená v HTML.
- **Sekce funkcí:** „Co za tebe udělá“ jako očíslovaný seznam čtyř funkcí: faktury, DPH a KH, přijaté doklady, API.
- **Sekce „Pro koho to je“:** zmínka o AI a GitHubu.
- **Tmavá patička** s výzvou k založení účtu.
- **Odstraněné ilustrace:** `public/graphics/landing-*.webp`.
- **Texty:** `LANDING_HIGHLIGHTS` mají nově 4 položky. Používá je i informační sloupec přihlášení.

## 3. Mimo rozsah
- Vzhled samotné aplikace (případná revize podle Gestalt principů bude samostatný CR).

## 4. Ověření
- Lint, testy a build webu prošly.
- Vizuální kontrola na lokální instanci:
  - šířka 1280 px,
  - šířka 390 px: sekce se skládají pod sebe a nic nepřetéká do šířky.
