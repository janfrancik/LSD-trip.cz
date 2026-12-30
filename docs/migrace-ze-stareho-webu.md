# Migrace ze starého webu: postup a testovací scénář

Stejný postup platí pro zkoušku na testu i pro den překlopení. Liší se jen daty a prostředím.

## Co se převádí

| Data | Jak |
| --- | --- |
| Vouchery v platnosti a bez termínu | do Voucherů jako neuplatněné, i s poznámkou o doplatku |
| Vouchery s budoucím termínem | do Voucherů jako uplatněné a k nim rezervace na termínu |
| Budoucí termíny tandemů a výcviků | do Termínů, bez míst, která správce zablokoval |
| Zákazníci | jen ti s převáděnou rezervací |

Nepřevádí se použité a prošlé vouchery, objednávky, dotazy, komentáře, aktuality, fotky,
videa, účty ani hesla. Zůstávají v archivované záloze.

Kódy ze starého e-shopu mají 10 číslic a do Poukazů se nevejdou (8 znaků). Jsou proto mezi
Vouchery pod prodejcem „E-shop starého webu“.

Co skript nerozhodne (nezaplacené vouchery, termín bez data, dvojí kód, jiná akce než tandem
nebo výcvik), zapíše do `vynechane.csv` k ruční kontrole.

## Den překlopení

1. Na starém webu zastavit rezervace a zadávání voucherů. Od té chvíle se tam nesmí nic měnit.
2. Stáhnout zálohu databáze a složku `image`.
3. Zazálohovat nový systém: `./zaloha.sh` v adresáři prostředí. Zapsat si název souboru.
4. Připravit data: `node scripts/priprav-prevod.js <zaloha.sql.gz> <složka mimo repozitář>`.
   Zálohu starší než den skript odmítne.
5. Projít `vynechane.csv` s majitelkou.
6. Náhled: `docker compose exec -T app node scripts/nahraj-prevod.js --produkce < prevod.json`.
   Počty se musí shodovat s výpisem z kroku 4.
7. Zápis: totéž s `--zapis`.
8. Projít kontroly níže. Když některá nevyjde, vrátit se podle části Návrat zpět.
9. Zapnout vouchery v produkci (`voucheryZapnute`, `jenNaTestu`) a přepnout doménu.
10. Soubory `prevod.json` a `vynechane.csv` smazat, zálohu starého webu uložit do archivu.

Do produkce skript pustí jen čerstvá skutečná data a jen s `--produkce`. Na test pustí jen
data se smyšlenými jmény, kontakty a kódy (`--smyslene`).

## Kontroly

| # | Kontrola | Správný výsledek |
| --- | --- | --- |
| 1 | Počty v náhledu proti výpisu ze staré databáze | shodné termíny, vouchery i rezervace |
| 2 | Náhled databázi nezmění | počty řádků před a po jsou stejné |
| 3 | Zápis | stejné počty jako náhled |
| 4 | Druhé spuštění zápisu | založeno 0, všechno „už převedeno“ |
| 5 | Namátkou 5 voucherů proti starému webu | sedí služba, platnost, poznámka |
| 6 | Uplatnění převedeného voucheru | jde jednou, podruhé ho systém odmítne |
| 7 | Vrácení uplatnění | voucher jde zase uplatnit |
| 8 | Voucher s rezervací | je uplatněný a znovu použít nejde |
| 9 | Rezervace na termínu | drží místo, k úhradě 0 Kč, je u ní kontakt |
| 10 | Termíny na webu | ukazují se s volnými místy |
| 11 | E-maily | převod žádný nevytvořil ani neodeslal |
| 12 | Chyba uprostřed převodu | v databázi nezůstane nic |
| 13 | Návrat zpět ze zálohy | počty jsou stejné jako před převodem |
| 14 | Osobní údaje na testu | jen smyšlená jména, adresy `@example.invalid`, jiné kódy |

## Návrat zpět

Převod běží v jedné transakci, takže nedokončený převod po sobě nic nenechá. Dokončený se
vrací obnovou zálohy z kroku 3 (postup v [nasazeni-vps.md](nasazeni-vps.md)). Vrátit se dá jen
do chvíle, než v novém systému přibudou skutečné objednávky, proto kontroly 1 až 11 projít
před přepnutím domény. Starý web se do té doby nemaže.

## Na co si dát pozor

- U rezervací ze starého webu chybí hmotnost, datum narození (pole tam bylo, ale skoro nikdo
  ho nevyplnil) i souhlasy. Doplní se se zákazníkem, u tandemu na hmotnosti závisí příplatek.
- Zrušení převedené rezervace nevrátí voucher samo. Vrátí se na kartě voucheru.
- Většina voucherů od prodejců nemá kontakt. Pozná se až podle kódu, když se zákazník ozve.
- Termín, který už je v novém systému na stejný den a službu vypsaný, se použije a kapacita
  zůstane podle nového systému.
