-- 023_galerie_webu.sql
--
-- Fotogalerie na webu spravovaná v administraci (úvodní stránka a /galerie).
--
-- Fotka je buď nahraná v administraci (`soubor_id`), nebo jedna z osmi, se
-- kterými web přišel (`vestavena` = jméno souboru v public/assets/img/galerie/).
-- Díky tomu galerie po nasazení není prázdná a majitelka všechny fotky spravuje
-- stejně.
--
-- Zpětná kompatibilita: tabulku zavádí verze, která ji používá, nic se nemaže.
-- ALTER je tu pro databázi, kde by tabulka `galerie` už vznikla jinou migrací.

CREATE TABLE IF NOT EXISTS galerie (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  soubor_id INT UNSIGNED NULL,
  vestavena VARCHAR(40) NULL,
  popis VARCHAR(255) NULL,
  poradi INT NOT NULL DEFAULT 0,
  smazano_at DATETIME NULL,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_galerie_poradi (smazano_at, poradi),
  CONSTRAINT fk_galerie_soubor FOREIGN KEY (soubor_id)
    REFERENCES soubory (id) ON DELETE SET NULL,
  CONSTRAINT fk_galerie_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE galerie
  ADD COLUMN IF NOT EXISTS vestavena VARCHAR(40) NULL AFTER soubor_id;

INSERT INTO galerie (vestavena, popis, poradi)
SELECT * FROM (
  SELECT 'radost' AS vestavena, 'Zrzavá pasažérka křičí radostí ve volném pádu, instruktor za ní mává' AS popis, 1 AS poradi UNION ALL
  SELECT 'padak-slunce', 'Tandem pod červeným padákem proti slunci', 2 UNION ALL
  SELECT 'pred-letadlem', 'Osm parašutistů před modrožlutým letadlem OK-AJH', 3 UNION ALL
  SELECT 'pod-padakem', 'Pasažérka a instruktor se usmívají pod otevřeným padákem', 4 UNION ALL
  SELECT 'nad-mraky', 'Parašutista letí nad souvislou vrstvou mraků vedle tandemové dvojice', 5 UNION ALL
  SELECT 'parta', 'Skupina kamarádek s instruktory se směje na letišti', 6 UNION ALL
  SELECT 'podana-ruka', 'Pasažér se ve volném pádu drží za ruku s kameramanem', 7 UNION ALL
  SELECT 'po-pristani', 'Instruktor a pasažér po přistání na louce, za nimi složený padák', 8
) AS vychozi
WHERE NOT EXISTS (SELECT 1 FROM galerie);

-- E-mail, který byl na stránce Kontakt napsaný přímo v kódu. Od teď se mění
-- v Nastavení; hodnotu, kterou už někdo zadal, příkaz nepřepíše.
INSERT IGNORE INTO nastaveni (klic, hodnota) VALUES ('web.email', 'info@lsd-trip.cz');
