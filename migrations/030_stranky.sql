-- 030_stranky.sql
--
-- Obsah stránek webu, který správce upravuje v administraci (sekce Stránky).
--
-- Verze je vždycky celá stránka v jednom JSON, obnovit starší podobu proto
-- znamená vzít jeden řádek. Dokud stránku nikdo nezveřejnil, web ukazuje
-- výchozí podobu z kódu (src/stranky/vychozi.js) a tabulky zůstávají prázdné.
--
-- Zpětná kompatibilita: tabulky zavádí verze, která je používá, nic se nemaže.

CREATE TABLE IF NOT EXISTS stranky (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  klic VARCHAR(60) NOT NULL,
  -- Rozdělané změny, které na webu ještě nejsou. NULL = žádné.
  koncept LONGTEXT NULL,
  koncept_upravil_id INT UNSIGNED NULL,
  koncept_at DATETIME NULL,
  zverejnena_verze_id INT UNSIGNED NULL,
  -- Roste s každým zápisem. Kdo ukládá nad starším číslem, dostane upozornění,
  -- místo aby přepsal cizí práci.
  revize INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stranky_klic (klic),
  CONSTRAINT fk_stranky_koncept_upravil FOREIGN KEY (koncept_upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stranky_verze (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  stranka_id INT UNSIGNED NOT NULL,
  cislo INT UNSIGNED NOT NULL,
  obsah LONGTEXT NOT NULL,
  zverejnil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stranky_verze_cislo (stranka_id, cislo),
  CONSTRAINT fk_stranky_verze_stranka FOREIGN KEY (stranka_id)
    REFERENCES stranky (id) ON DELETE CASCADE,
  CONSTRAINT fk_stranky_verze_zverejnil FOREIGN KEY (zverejnil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Které nahrané fotky stránka používá. verze_id = 0 je koncept.
-- Bez téhle evidence by smazání fotky rozbilo zveřejněnou stránku.
CREATE TABLE IF NOT EXISTS stranky_fotky (
  stranka_id INT UNSIGNED NOT NULL,
  verze_id INT UNSIGNED NOT NULL DEFAULT 0,
  soubor_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (stranka_id, verze_id, soubor_id),
  KEY idx_stranky_fotky_soubor (soubor_id),
  CONSTRAINT fk_stranky_fotky_stranka FOREIGN KEY (stranka_id)
    REFERENCES stranky (id) ON DELETE CASCADE,
  CONSTRAINT fk_stranky_fotky_soubor FOREIGN KEY (soubor_id)
    REFERENCES soubory (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
