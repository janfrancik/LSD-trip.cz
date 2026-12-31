-- 028_promo_akce.sql
--
-- Cenové akce spolku: na určité dny platí u vybraných položek nabídky nižší
-- cena, nebo je k nákupu něco navíc. Základní cena v `produkty` se nemění.
--
-- Zpětná kompatibilita: nové tabulky a nové sloupce, které smí být prázdné.

CREATE TABLE IF NOT EXISTS promo_akce (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nazev VARCHAR(80) NOT NULL,
  text_web VARCHAR(200) NULL,
  darek VARCHAR(120) NULL,
  -- Pražské kalendářní dny, oba včetně.
  plati_od DATE NOT NULL,
  plati_do DATE NOT NULL,
  -- Předčasný konec. Datum v plati_do zůstává, jak bylo vypsané.
  ukonceno_at DATETIME NULL,
  vytvoril_id INT UNSIGNED NULL,
  smazano_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_promo_akce_obdobi (plati_od, plati_do),
  CONSTRAINT fk_promo_akce_uzivatel FOREIGN KEY (vytvoril_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS promo_akce_produkty (
  akce_id INT UNSIGNED NOT NULL,
  produkt_id INT UNSIGNED NOT NULL,
  -- NULL = cena se nemění, v akci je jen dárek.
  cena_hal INT UNSIGNED NULL,
  PRIMARY KEY (akce_id, produkt_id),
  KEY idx_promo_akce_produkty_produkt (produkt_id),
  CONSTRAINT fk_promo_akce_produkty_akce FOREIGN KEY (akce_id)
    REFERENCES promo_akce (id) ON DELETE CASCADE,
  CONSTRAINT fk_promo_akce_produkty_produkt FOREIGN KEY (produkt_id)
    REFERENCES produkty (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Z jaké akce nákup je. Text je kopie z dneška: dárek slíbený zákazníkovi se
-- pozdější úpravou akce nesmí změnit.
ALTER TABLE poukazy
  ADD COLUMN IF NOT EXISTS promo_akce_id INT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS promo_akce_text VARCHAR(220) NULL,
  ADD KEY IF NOT EXISTS idx_poukazy_promo_akce (promo_akce_id);

ALTER TABLE rezervace
  ADD COLUMN IF NOT EXISTS promo_akce_id INT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS promo_akce_text VARCHAR(220) NULL,
  ADD KEY IF NOT EXISTS idx_rezervace_promo_akce (promo_akce_id);
