-- 020_dva_prodavajici.sql
--
-- Kurzy prodává spolek (12 % DPH), tandemy Helitour s.r.o. (21 % DPH).
-- Rozhodnutí Jana z 29. 12. 2026.
--
-- Zpětná kompatibilita: sloupce jsou NULL, předchozí verze o nich neví. Kód
-- si u prázdné hodnoty prodávajícího odvodí z typu produktu.
-- Opakované spuštění: mění se jen řádky, kde prodávající ještě není.

ALTER TABLE produkty
  ADD COLUMN IF NOT EXISTS prodavajici ENUM('spolek','helitour') NULL;
-- U přihlášky a poukazu je to kopie z chvíle prodeje: pozdější změna nabídky
-- nesmí přesměrovat platbu už prodané věci na jiný účet.
ALTER TABLE rezervace
  ADD COLUMN IF NOT EXISTS prodavajici ENUM('spolek','helitour') NULL;
ALTER TABLE poukazy
  ADD COLUMN IF NOT EXISTS prodavajici ENUM('spolek','helitour') NULL;

-- Sazba se opravuje jen tam, kde zůstala výchozí. Osvobozené položky se nemění.
UPDATE produkty
   SET dph_sazba_id = (SELECT id FROM dph_sazby WHERE kod = 'snizena12')
 WHERE prodavajici IS NULL AND typ <> 'tandem'
   AND (dph_sazba_id IS NULL
        OR dph_sazba_id = (SELECT id FROM dph_sazby WHERE kod = 'zakladni21'));

UPDATE produkty SET prodavajici = IF(typ = 'tandem', 'helitour', 'spolek')
 WHERE prodavajici IS NULL;

UPDATE rezervace r JOIN produkty p ON p.id = r.produkt_id
   SET r.prodavajici = p.prodavajici WHERE r.prodavajici IS NULL;
UPDATE poukazy v JOIN produkty p ON p.id = v.produkt_id
   SET v.prodavajici = p.prodavajici WHERE v.prodavajici IS NULL;

-- Údaje firem podle ARES, účet Helitour podle registru plátců DPH a účet
-- spolku podle kontaktů na dosavadním webu (vše k 29. 12. 2026). Co už je
-- v nastavení vyplněné, zůstává.
INSERT INTO nastaveni (klic, hodnota) VALUES
  ('spolek.ico', '26561506'),
  ('spolek.dic', 'CZ26561506'),
  ('spolek.zapis', 'Spolek zapsaný u Městského soudu v Praze, sp. zn. L 20092'),
  ('helitour.ico', '03469981'),
  ('helitour.dic', 'CZ03469981'),
  ('helitour.zapis', 'Společnost zapsaná u Městského soudu v Praze, sp. zn. C 231674')
ON DUPLICATE KEY UPDATE hodnota = IF(COALESCE(hodnota, '') = '', VALUES(hodnota), hodnota);

-- Účet a IBAN patří k sobě: doplní se jen tehdy, když chybí oboje.
INSERT INTO nastaveni (klic, hodnota)
SELECT n.klic, n.hodnota FROM (
    SELECT 'spolek' AS firma, 'spolek.bankovni_ucet' AS klic, '4345990001/5500' AS hodnota
    UNION ALL SELECT 'spolek', 'spolek.iban', 'CZ3055000000004345990001'
    UNION ALL SELECT 'helitour', 'helitour.bankovni_ucet', '2900680477/2010'
    UNION ALL SELECT 'helitour', 'helitour.iban', 'CZ7820100000002900680477'
  ) n
 WHERE NOT EXISTS (
    SELECT 1 FROM (SELECT klic, hodnota FROM nastaveni) s
     WHERE s.klic IN (CONCAT(n.firma, '.bankovni_ucet'), CONCAT(n.firma, '.iban'))
       AND COALESCE(s.hodnota, '') <> '')
ON DUPLICATE KEY UPDATE hodnota = VALUES(hodnota);
