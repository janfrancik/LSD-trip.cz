-- 025_vouchery_prodejcu.sql
--
-- Vouchery, které na naše služby prodává někdo jiný (Slevomat, časem další).
-- Od poukazů z webu jsou oddělené: kód vydal prodejce, my ho jen evidujeme
-- a nevíme u něj cenu ani nutně kupujícího.
--
-- Zpětná kompatibilita: jen nové tabulky.

CREATE TABLE IF NOT EXISTS voucher_prodejci (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nazev VARCHAR(120) NOT NULL,
  -- Která naše firma přes prodejce prodává. Nemusí sedět s firmou u služby
  -- v nabídce: přes Slevomat prodává Helitour i kurzy.
  prodavajici ENUM('spolek','helitour') NOT NULL,
  email VARCHAR(255) NULL,
  telefon VARCHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_voucher_prodejci_nazev (nazev)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS voucher_importy (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  prodejce_id INT UNSIGNED NOT NULL,
  produkt_id INT UNSIGNED NOT NULL,
  nazev_souboru VARCHAR(200) NOT NULL,
  pocet_novych INT UNSIGNED NOT NULL,
  pocet_preskocenych INT UNSIGNED NOT NULL,
  uzivatel_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_voucher_importy_prodejce (prodejce_id),
  CONSTRAINT fk_voucher_importy_prodejce FOREIGN KEY (prodejce_id)
    REFERENCES voucher_prodejci (id) ON DELETE RESTRICT,
  CONSTRAINT fk_voucher_importy_produkt FOREIGN KEY (produkt_id)
    REFERENCES produkty (id) ON DELETE RESTRICT,
  CONSTRAINT fk_voucher_importy_uzivatel FOREIGN KEY (uzivatel_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vouchery (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  prodejce_id INT UNSIGNED NOT NULL,
  import_id INT UNSIGNED NOT NULL,
  kod VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  produkt_id INT UNSIGNED NOT NULL,
  nazev_snapshot VARCHAR(200) NOT NULL,
  prodavajici ENUM('spolek','helitour') NOT NULL,
  stav ENUM('neuplatneny','uplatneny','storno') NOT NULL DEFAULT 'neuplatneny',
  -- NULL = prodejce platnost nesdělil.
  platnost_do DATE NULL,
  jmeno VARCHAR(160) NULL,
  email VARCHAR(255) NULL,
  telefon VARCHAR(40) NULL,
  poznamka VARCHAR(500) NULL,
  uplatneno_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_vouchery_kod (prodejce_id, kod),
  KEY idx_vouchery_stav (stav, platnost_do),
  KEY idx_vouchery_import (import_id),
  CONSTRAINT fk_vouchery_prodejce FOREIGN KEY (prodejce_id)
    REFERENCES voucher_prodejci (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vouchery_import FOREIGN KEY (import_id)
    REFERENCES voucher_importy (id) ON DELETE RESTRICT,
  CONSTRAINT fk_vouchery_produkt FOREIGN KEY (produkt_id)
    REFERENCES produkty (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Řádky se jen přidávají: oprava je nový pohyb.
CREATE TABLE IF NOT EXISTS voucher_pohyby (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  voucher_id INT UNSIGNED NOT NULL,
  typ ENUM('import','uprava','oprava_sluzby','uplatneni','vraceni','storno') NOT NULL,
  poznamka VARCHAR(500) NULL,
  uzivatel_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_voucher_pohyby_voucher (voucher_id, id),
  CONSTRAINT fk_voucher_pohyby_voucher FOREIGN KEY (voucher_id)
    REFERENCES vouchery (id) ON DELETE RESTRICT,
  CONSTRAINT fk_voucher_pohyby_uzivatel FOREIGN KEY (uzivatel_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO voucher_prodejci (nazev, prodavajici) VALUES ('Slevomat', 'helitour')
ON DUPLICATE KEY UPDATE nazev = nazev;
