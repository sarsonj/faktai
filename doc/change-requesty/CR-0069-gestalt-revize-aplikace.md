# CR-0069 - Revize aplikace podle Gestalt principů

## 0. Metadata
- ID: `CR-0069`
- Datum: `2026-12-28`
- Stav: `Implementováno`
- Priorita: `Could`
- Technický dopad: `T1` (jen frontend)
- Úkol: `FAK-1010`

## 1. Business kontext
- Vlastník chce mít v aplikaci uplatněné Gestalt principy: blízkost, podobnost, společnou oblast, figuru a pozadí, plynulost, uzavřenost, společný osud, Prägnanz a ohnisko.
- Revize prošla 10 obrazovek. Vlastník v prezentaci „před / po“ schválil všech 39 změn.

## 2. Cílový stav

### Společná pravidla
- **Filtry seznamů** (záložky, hledání, rok) jsou v liště uvnitř karty seznamu, stejně na všech seznamech (`ListCard`).
- **Souhrn** s hlavní akcí je v editorech přilepený. Nastavení subjektu má dole lištu „Neuložené změny“ se Zahodit / Uložit změny; objeví se až po změně.
- **Poznámka** nemá vlastní kartu: faktura → karta Položky („Poznámka na faktuře“), přijatý doklad → karta Doklad.
- **Čísla** v polích se zobrazují česky („1 600,00“), přijímají čárku i tečku (`DecimalInput`).
- **ARES:** tlačítko „Načíst z ARES“ u IČO místo samostatného řádku hledání. Hledání podle názvu je poslední položka našeptávače názvu.
- **Menu:** nadpis „Nastavení“ nad Nastavením subjektu a API klíčem. Karty bez stínu.

### Vydané faktury
- Koncept má ve sloupci Doklad šedé „bez čísla“.
- Splatnost faktury po splatnosti je červená a tučná; záložka „Po splatnosti“ je červená, když je počet > 0.
- Jedna částka „Částka s DPH“ (bez řádku „bez DPH“).

### Detail faktury
- Podtitulek „847,00 Kč · splatná 1. 1. 2027, za 4 dny“.
- Akce ve skupinách: [Označit jako uhrazenou] [QR platba, PDF] [Upravit, ···]; Upravit má stejný styl jako ostatní sekundární tlačítka.

### Editor faktury
- Titulek „Nová faktura“, popis „Číslo dostane při vystavení.“. VS je prázdný s nápovědou „Doplní se z čísla faktury“.
- Pod Vystavit: „Dostane číslo 2026000009 · vlastní číslo“ (odkaz přepíná vlastní číslo místo dřívějšího checkboxu).
- Data v jednom řádku (Vystavení, DUZP, Splatnost), pod nimi VS a Daňový režim.
- Položka v jednom řádku: Popis | Množ. | Jednotka | Cena/j. | DPH | Celkem | koš, se záhlavím. V úzkém kontejneru se zalomí.

### Přijaté doklady
- Lišta s počtem dokladů, hledáním a rokem.
- Samostatný sloupec „DPH k odpočtu“; K úhradě má pod sebou cizí měnu.
- Štítek režimu jen u netuzemských režimů, pod názvem dodavatele.

### Přijatý doklad
- Měna (a kurz) v kartě DPH vedle Režimu DPH.
- „(prázdné se dopočítá)“ v záhlaví sloupce DPH.
- Smazat doklad v menu ··· v hlavičce stránky; v Souhrnu zůstává Uložit a Zrušit.
- Řádek dat: Vystaveno, DUZP, Splatnost, Odpočet k datu; poznámka v kartě Doklad.

### Zákazníci a produkty
- Prázdné IČO bez „–“.
- Cena produktu s jednotkou v jednom sloupci („1 600,00 Kč / balíček“).

### DPH podklady
- Výchozí období je to s nejbližší neprošlou lhůtou (28. 12. 2026 → 4. čtvrtletí 2026, lhůta 25. 1. 2027).
- Výběr období v hlavičce vpravo, podtitulek „4. čtvrtletí 2026 · podat do 25. 1. 2027“; samostatná karta filtru zrušena.
- Karty období neopakují: přiznání „Z 8 vydaných faktur a 4 přijatých dokladů“, KH „Oddíly podle dokladů v období“.
- Obě tlačítka stažení primární; jedna poznámka o ověření proti schématu a portálu EPO pod oběma kartami.

### Nastavení
- Nastavení subjektu: poznámka o propsání údajů je v popisu stránky.
- API klíč: jedna karta – stav a tlačítko nahoře, pod oddělovačem Použití.

## 3. Mimo rozsah
- Homepage (CR-0068), onboarding a přihlášení.
- Změny API a datového modelu.

## 4. Ověření
- Lint, testy (nově test výchozího období DPH) a build webu prošly.
- Vizuální kontrola na lokální instanci s ukázkovými daty:
  - šířka 1400 px,
  - šířka 390 px: bez vodorovného přetečení, položky faktury se zalamují.
