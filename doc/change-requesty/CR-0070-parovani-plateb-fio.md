# CR-0070 - Automatické párování plateb z Fio banky

## 0. Metadata
- ID: `CR-0070`
- Datum: `2026-12-30`
- Stav: `Implementováno`
- Priorita: `Should`
- Technický dopad: `T2` (migrace DB, nová proměnná prostředí, volání externí služby)

## 1. Business kontext
- Vlastník chce, aby FaktAI sám poznal, že je faktura zaplacená. Dnes se úhrada označuje ručně.
- Začíná se bankou Fio. Používá ji vlastník i jeho manželka, každý má ve FaktAI vlastní účet a vlastní subjekt.
- Faktury se platí vždy celé. Částečné úhrady se neřeší.
- Variabilní symbol nemusí odpovídat faktuře: odběratel může platit hromadným příkazem s pevným VS a částkou z vlastních podkladů, ne z faktury.

## 2. Aktuální vs. cílový stav
- **Dnes:** `issued` → `paid` jen ručně, s datem úhrady (CR-0042).
- **Cíl:** server každou hodinu načte příchozí platby z Fia. Jednoznačnou platbu spáruje sám, nejasnou nabídne k potvrzení. Ruční označení funguje dál beze změny.

### 2.1 Necíle
- Další banky, více bankovních účtů u jednoho subjektu, platby v jiné měně než CZK.
- Částečné úhrady, přeplatky, zálohy.
- Párování přijatých dokladů a odchozích plateb.
- Zadávání plateb do banky.
- Notifikace e-mailem.

### 2.2 Co se nesmí stát
- Faktura se automaticky označí jako uhrazená platbou, která k ní nepatří.
- Uživatel zruší spárování a další kontrola ho sama vrátí.
- Token unikne do logu, API odpovědi nebo chybové hlášky, nebo bude čitelný v databázi či záloze.
- Uloží se pohyby, které s fakturami nesouvisejí.

## 3. Zvažované varianty
| Varianta | Pro | Proti |
|---|---|---|
| **A) Napojení přímo ve FaktAI** | funguje samo, pro oba uživatele | na serveru leží šifrovaný token s přístupem k výpisu |
| B) Přes lokální aplikaci `doklady` | token zůstane na Macu | jen se zapnutým Macem, manželka by potřebovala vlastní instalaci |
| C) Ruční nahrání výpisu | bez tokenu | pravidelná ruční práce, což je v rozporu s účelem |

**Vlastník vybral A (2026-12-30).**

## 4. Pravidla Fio API
Zdroj: [API Bankovnictví](https://www.fio.cz/docs/cz/API_Bankovnictvi.pdf), verze 16. 10. 2025.
- Token platí pro jeden účet. Právo „Sledování účtu“ umožňuje jen čtení.
- Nový token funguje až 5 minut po autorizaci.
- Platnost je nejvýše 180 dní. S automatickým prodlužováním se při každém přihlášení do internetbankingu nebo Smartbankingu prodlouží na dalších 180 dní.
- Na jeden token lze poslat 1 dotaz za 30 sekund, jinak `409`.
- `500` = neexistující nebo neaktivní token. Fio tuto odpověď pošle až po 30 sekundách (ověřeno 2026-12-30), klient proto čeká 50 sekund.
- `422` = data starší než 90 dní bez dodatečné autorizace v bance.
- Pohyby: `GET https://fioapi.fio.cz/v1/rest/periods/{token}/{od}/{do}/transactions.json`. Token je součástí URL.

## 5. Chování

### 5.1 Připojení banky (`/settings/bank`)
- Uživatel vloží token. Stránka vysvětlí, kde ho ve Fiu založit, že má zvolit jen „Sledování účtu“ a zapnout automatické prodlužování.
- Při uložení aplikace token vyzkouší jedním dotazem. Uloží jen funkční token.
- Pokud účet tokenu neodpovídá účtu v nastavení subjektu, stránka to ukáže jako upozornění. Připojení to neblokuje.
- Stránka ukazuje číslo účtu, poslední 4 znaky tokenu, poslední úspěšnou kontrolu a případnou chybu. Celý token se už nikdy nezobrazí.
- Akce: `Zkontrolovat teď`, `Vyměnit token`, `Odpojit`. Odpojení smaže token; už uhrazené faktury zůstanou uhrazené.

### 5.2 Stahování
- Kontrola běží každou hodinu v procesu API (stejný vzor jako `DatabaseBackupService`), připojení se zpracují postupně.
- Pokaždé se načte celé okno posledních 89 dní. Kontrola je tak opakovatelná, zvládne výpadek a najde i platbu, která přišla před vystavením faktury. Zarážky Fia (`last`) se nepoužívají.
- Zpracují se jen příchozí platby v CZK (`objem > 0`).
- Ukládají se jen platby, které jsou spárované nebo čekají na potvrzení. Ostatní pohyby se po zpracování zahodí. U odmítnuté platby zůstane jen ID pohybu a ID faktury.

### 5.3 Pravidla párování
Kandidáti jsou faktury subjektu ve stavu `issued` s `totalWithVat > 0`, u kterých uživatel danou platbu neodmítl. Částky se porovnávají přesně na haléře. Platba, která už nějakou fakturu hradí, se přeskočí. U ostatních se pravidla vyhodnotí v tomto pořadí, první shoda platí:

| # | Podmínka | Výsledek |
|---|---|---|
| 1 | VS (bez úvodních nul) i částka odpovídají právě jedné faktuře | **uhradit automaticky** |
| 2 | Částka odpovídá právě jedné faktuře, účet plátce je u tohoto odběratele už potvrzený a VS neukazuje na jinou neuhrazenou fakturu | **uhradit automaticky** |
| 3 | Částka odpovídá jedné nebo více fakturám, ale podmínky 1 a 2 nejsou splněné | navrhnout; když VS ukazuje na jinou fakturu, nabídnout i ji |
| 4 | Částka je přesný součet 2 až 6 faktur jednoho odběratele a taková kombinace je jediná | navrhnout všechny najednou |
| 5 | Částka nesedí, ale VS odpovídá faktuře, nebo je plátce známý a má právě jednu neuhrazenou fakturu | navrhnout a ukázat rozdíl |
| – | Jinak | nic |

**Pojistky** (při pochybnosti se jen navrhuje, nikdy neoznačuje):
- **Stáří platby:** pravidla 2 až 5 berou jen platby, které nejsou starší než vystavení faktury. Platbu předem pozná jen pravidlo 1.
- **Více plateb na jednu fakturu:** když pravidlo 1 nebo 2 ukáže na stejnou fakturu u více plateb, všechny se jen navrhnou.
- **Ručně uhrazené faktury:** ručně uhrazená faktura bez vazby na platbu může platbu vysvětlit, když má stejnou částku a platba přišla mezi jejím vystavením a 7 dny po datu úhrady. V takovém případě:
  - pravidlo 2 platbu jen navrhne a na výběr dá i tuto fakturu; její volba jen doplní vazbu na platbu,
  - pravidlo 5 se nepoužije,
  - pravidlo 1 platí, jen když má ručně uhrazená faktura jiný VS; se stejným VS se platba navrhne.
- **VS uhrazené faktury:** když VS platby patří už uhrazené faktuře, pravidlo 2 platbu jen navrhne. Může jít o dvojí zaplacení.
- **Vrácené faktury:** faktura, kterou uživatel označil jako neuhrazenou, se už nikdy neoznačí automaticky, jen se navrhuje. Platí to i pro faktury uhrazené původně ručně.

**Známý plátce** je dvojice účet plátce + odběratel (IČO, jinak název):
- vznikne potvrzením návrhu, u kterého částka přesně sedí (pravidla 3 a 4), ne potvrzením s rozdílem,
- zanikne, když uživatel fakturu uhrazenou z tohoto účtu označí jako neuhrazenou; příště se aplikace znovu zeptá,
- shoda jména plátce sama o sobě k automatickému označení nestačí.

**Datum úhrady** je datum pohybu v bance.

**Návrhy** se při každé kontrole přepočítají. Nepotvrzená platba zůstává i po 89 dnech, kdy už ji Fio nevrací. Návrh zmizí, když přestane platit, například po ruční úhradě faktury.

### 5.4 Platby k potvrzení (`/invoices/payments`)
- Seznam faktur ukáže nad tabulkou pruh jen tehdy, když je co řešit: `2 platby čekají na potvrzení` nebo `Fio token přestal platit`.

```text
Platby k potvrzení

┌──────────────────────────────────────────────────────────────┐
│ 12 100,00 Kč    10. 1. 2027                                  │
│ Odběratel s.r.o. · 123456789/2010 · VS 1234                  │
│                                                              │
│   Faktura 2027000002 · konzultace za prosinec 2026          │
│   Částka sedí, VS ne. Příště se platba spáruje sama.         │
│                                                              │
│                        [Nepatří k faktuře]  [Potvrdit úhradu]│
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ 25 000,00 Kč    12. 1. 2027                                  │
│ …                                                            │
│   Faktura 2027000001                      24 200,00 Kč       │
│   Rozdíl +800,00 Kč                                          │
└──────────────────────────────────────────────────────────────┘
```

- Pokud částce odpovídá více faktur (pravidlo 3), uživatel vybere jednu z nich.
- `Potvrdit úhradu` označí navržené faktury jako uhrazené, i když částka nesedí (pravidlo 5).
- Když se návrh od zobrazení stránky změnil, potvrzení i odmítnutí skončí hláškou a nic se neuloží.
- `Nepatří k faktuře` odmítne platbu jen pro nabízené faktury. K jiné nebo později vystavené faktuře se může spárovat.
- **Gestalt:** platba a její faktura leží v jedné kartě (společná oblast), údaje o platbě jsou u sebe a oddělené od faktury (blízkost), karty mají stejnou stavbu (podobnost) a jednu hlavní akci (ohnisko). Rozdíl v částce je jediný barevně zvýrazněný údaj (figura a pozadí).

### 5.5 Detail faktury a vrácení
- U faktury uhrazené platbou se ukáže: `Uhrazeno 10. 1. 2027 · platba z Fio, 123456789/2010, spárováno automaticky`.
- Stávající akce „označit jako neuhrazenou“ zruší i vazbu na platbu a tuto dvojici odmítne. Fakturu pak žádná platba neoznačí automaticky. Pokud platba hradila více faktur, vrátí se jen tato a ostatní zůstanou uhrazené.
- Když fakturu uhradí platba, zatímco ji má uživatel otevřenou, uložení úprav nebo ruční označení úhrady skončí hláškou a data z banky nepřepíše.
- Smazání faktury vazbu zruší; platba, která už žádnou fakturu nehradí, se smaže.

### 5.6 Chyby
| Stav | Chování |
|---|---|
| `409`, síťová chyba, timeout, `5xx` mimo `500` | jen zapsat, další pokus za hodinu |
| `500` | u nového tokenu hláška „Token neplatí. Nový token začne fungovat až 5 minut po založení.“; u uloženého tokenu po 3 neúspěších za sebou stav `Token neplatí` a pruh v seznamu faktur |
| neznámý formát odpovědi | zapsat chybu bez obsahu, nic nepárovat |

## 6. Scope změny
- **Datový model:**
  - `BankConnection`: jedna na subjekt, zašifrovaný token, poslední 4 znaky, účet, stav, časy kontrol,
  - `BankPayment`: ID pohybu (unikátní v rámci subjektu a účtu), datum, částka, protiúčet, název, VS, zpráva, stav `matched | suggested`, způsob spárování `auto | confirmed`,
  - `BankPaymentRejection`: ID pohybu + faktura, bez dalších údajů o platbě,
  - `KnownPayer`: účet plátce + odběratel,
  - `Invoice.bankPaymentId`: volitelná vazba na platbu; jedna platba může hradit více faktur,
  - `Invoice.autoMatchDisabled`: nastaví se při označení jako neuhrazené.
- **API** (vše v rámci subjektu přihlášeného uživatele):
  - `GET | PUT | DELETE /bank-connection`, `POST /bank-connection/sync`,
  - `GET /bank-payments?status=suggested`, `POST /bank-payments/:id/confirm` (`invoiceIds`), `POST /bank-payments/:id/reject`,
  - správa připojení jen z webové session, ne přes API klíč (stejně jako u API klíče),
  - číst a potvrzovat platby jde i přes API klíč, protože ten už dnes může faktury označovat jako uhrazené,
  - `markInvoiceUnpaid`, `deleteInvoice` a detail faktury rozšířené o vazbu na platbu.
- **Web:** `/settings/bank` s položkou menu `Banka`, `/invoices/payments`, pruh v seznamu faktur, detail faktury.
- **Provoz:** nová proměnná `BANK_TOKEN_KEY`. Bez ní aplikace běží dál, jen je napojení banky vypnuté a stránka to oznámí.
- **Dokumentace:** funkční specifikace (scope 2, 3 a nová kapitola), technická specifikace, `nasazeni-caprover.md`, `.env.example`.

## 7. Bezpečnost
- Token je šifrovaný AES-256-GCM klíčem z `BANK_TOKEN_KEY` a svázaný s ID subjektu. Databáze i denní zálohy obsahují jen šifrovanou podobu.
- Token je součástí URL, proto se do logu ani do chyb nikdy nepředává URL ani původní chyba z `fetch`.
- Doporučený je token jen pro čtení. Práva tokenu nejdou přes API ověřit, stránka proto na volbu výslovně upozorní.
- Údaje o spárovaných a navržených platbách (účet a jméno plátce, VS, zpráva) jsou v databázi čitelné, stejně jako údaje odběratelů.
- Při ztrátě `BANK_TOKEN_KEY` je potřeba token vložit znovu, o jiná data se nepřijde.

## 8. Akceptační kritéria
1. Platba se správným VS a částkou označí fakturu do hodiny jako uhrazenou s datem pohybu.
2. Platba s cizím VS a správnou částkou se poprvé jen navrhne. Po potvrzení se další platba ze stejného účtu za stejného odběratele spáruje sama.
3. Platba odpovídající součtu více faktur se navrhne a jedním potvrzením je uhradí všechny.
4. Platba s jinou částkou se nikdy nespáruje automaticky.
5. Fakturu označenou jako neuhrazenou žádná další kontrola sama neuhradí, ani když byla původně uhrazená ručně.
6. Opakovaná kontrola stejných dat nic nezmění.
7. Uživatel nevidí a nemůže potvrdit platby jiného subjektu.
8. Token není v odpovědích API, v logu ani v čitelné podobě v databázi.
9. Faktura B se neuhradí automaticky platbou, která mohla patřit ručně uhrazené faktuře A se stejnou částkou.
10. Platba odmítnutá u jedné faktury se může spárovat s jinou, později vystavenou fakturou.
11. Neplatný token se pozná v aplikaci. Ruční označení úhrady funguje i bez připojené banky.

## 9. Rizika a poznámky
- **Starší faktury:** platby starší než 90 dní Fio bez další autorizace nevydá. Dříve uhrazené faktury je potřeba jednou označit ručně, hlavně tři z roku 2025.
- **Vypršení tokenu:** bez automatického prodlužování skončí nejpozději za 180 dní. Pokrývá to pruh v seznamu faktur.
- **Stejné částky:** dvě neuhrazené faktury se stejnou částkou se bez správného VS vždy jen navrhnou.

## 10. Na rozhodnutí při implementaci
- Rozdělení do modulů a názvy tříd, přesné texty, ikony a rozložení v rámci stávajícího vzhledu.
- Fio klient a parser lze převzít z projektu `doklady` (`src/fio/`). Datum pohybu může přijít jako text i jako časová značka.

## 11. Implementace a ověření
- Commit(y): větev `feat/cr-0070-fio-platby`, commity s označením `(CR-0070)`.
- Test plan: unit testy pravidel párování, šifrování a parseru; integrační testy s falešným Fio serverem (adresa přes proměnnou prostředí); ruční ověření se skutečným tokenem jen pro čtení.
- Výsledek (2026-12-30):
  - API: 192 testů, z toho integrační nad SQLite se všemi migracemi a falešným Fio klientem.
  - Prohlížeč s falešným Fio serverem: neplatný token, připojení, automatická úhrada, výběr faktury, součet, odmítnutí, detail, mobil. Token není v logu ani v databázi.
  - Nezávislá kontrola větve vedla ke zpřesnění pojistek v kap. 5.3 (opakovaný VS, dvojí platba) a k ochraně proti přepsání z otevřené stránky (kap. 5.4 a 5.5).
  - Ověření se skutečným tokenem zbývá: token musí založit vlastník.
