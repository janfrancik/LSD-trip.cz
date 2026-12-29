-- 017_obsah_webu.sql
--
-- Redakční obsah webu do databáze (etapa O1 fáze 2). Do teď byl v
-- public/assets/js/data.js a natvrdo v app.js, takže každá oprava překlepu
-- znamenala nasazení. Po téhle migraci je to práce pro administraci.
--
-- Rozdělení proti návrhu v docs/plan-administrace.md §3.10:
--
--   * `bloky` drží jen klíč a hodnotu, stejně jako tabulka `nastaveni`.
--     Popisek, typ, nápověda i skupina jsou v registru v kódu
--     (src/obsah/registr.js) - jinak by se při každé změně formuláře musela
--     editovat data a dva zdroje pravdy by se rozešly.
--   * `seznamy` + `seznam_polozky` z návrhu nevznikají. Jediné, co je
--     potřebovalo, byly kroky tandemu, a na ty už je `produkt_kroky`
--     z migrace 008. Druhý obecný způsob, jak uložit totéž, by byl jen
--     past na příští úpravu.
--   * Fotky nemají náhradní sloupec s cizí adresou. Odkazují do `soubory`,
--     kam je přenese scripts/import-fotek-stareho-webu.js - tabulka má na to
--     od migrace 009 připravené `zdroj = 'import'` a `zdroj_url`.
--
-- Migrace plní texty z dnešního data.js, aby web po nasazení vypadal stejně.
-- Fotky doplní až import; dokud neproběhne, jsou vazby prázdné.

-- Stránky veřejného webu. SEO texty zůstávají prázdné - majitelka je doplní
-- v administraci a výchozí hodnota by se tvářila jako rozhodnutí.
CREATE TABLE IF NOT EXISTS stranky (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(60) NOT NULL,
  nazev VARCHAR(120) NOT NULL,
  seo_title VARCHAR(200) NULL,
  seo_description VARCHAR(400) NULL,
  og_soubor_id INT UNSIGNED NULL,
  viditelna TINYINT(1) NOT NULL DEFAULT 1,
  poradi INT NOT NULL DEFAULT 0,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stranky_slug (slug),
  KEY idx_stranky_poradi (poradi),
  CONSTRAINT fk_stranky_og_soubor FOREIGN KEY (og_soubor_id)
    REFERENCES soubory (id) ON DELETE SET NULL,
  CONSTRAINT fk_stranky_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Jednotlivé texty na stránkách. Klíč je stejný jako v registru v kódu;
-- co registr nezná, administrace neukáže a veřejný web nepoužije.
CREATE TABLE IF NOT EXISTS bloky (
  klic VARCHAR(120) NOT NULL,
  hodnota MEDIUMTEXT NULL,
  upravil_id INT UNSIGNED NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (klic),
  CONSTRAINT fk_bloky_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faq (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  otazka VARCHAR(255) NOT NULL,
  odpoved TEXT NOT NULL,
  kategorie VARCHAR(60) NULL,
  poradi INT NOT NULL DEFAULT 0,
  viditelne TINYINT(1) NOT NULL DEFAULT 1,
  smazano_at DATETIME NULL,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_faq_poradi (viditelne, smazano_at, poradi),
  CONSTRAINT fk_faq_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tym (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  jmeno VARCHAR(120) NOT NULL,
  role VARCHAR(160) NULL,
  bio TEXT NULL,
  soubor_id INT UNSIGNED NULL,
  poradi INT NOT NULL DEFAULT 0,
  viditelne TINYINT(1) NOT NULL DEFAULT 1,
  smazano_at DATETIME NULL,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_tym_poradi (viditelne, smazano_at, poradi),
  CONSTRAINT fk_tym_soubor FOREIGN KEY (soubor_id)
    REFERENCES soubory (id) ON DELETE SET NULL,
  CONSTRAINT fk_tym_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aktuality (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  titulek VARCHAR(200) NOT NULL,
  text TEXT NOT NULL,
  soubor_id INT UNSIGNED NULL,
  -- Datum zveřejnění. Prázdné znamená "bez data" - stará aktualita z webu
  -- žádné nemá a vymýšlet jí ho by byla lež v datech.
  datum DATE NULL,
  viditelne TINYINT(1) NOT NULL DEFAULT 1,
  poradi INT NOT NULL DEFAULT 0,
  smazano_at DATETIME NULL,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_aktuality_poradi (viditelne, smazano_at, poradi, datum),
  CONSTRAINT fk_aktuality_soubor FOREIGN KEY (soubor_id)
    REFERENCES soubory (id) ON DELETE SET NULL,
  CONSTRAINT fk_aktuality_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fotogalerie na webu. Pořadí určuje majitelka, popis je povinný až
-- v administraci (čtečka pro nevidomé a stav, kdy se obrázek nenačte).
CREATE TABLE IF NOT EXISTS galerie (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  soubor_id INT UNSIGNED NULL,
  popis VARCHAR(255) NULL,
  poradi INT NOT NULL DEFAULT 0,
  viditelne TINYINT(1) NOT NULL DEFAULT 1,
  smazano_at DATETIME NULL,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_galerie_poradi (viditelne, smazano_at, poradi),
  CONSTRAINT fk_galerie_soubor FOREIGN KEY (soubor_id)
    REFERENCES soubory (id) ON DELETE SET NULL,
  CONSTRAINT fk_galerie_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Oznámení přes celou šířku stránky (zrušený provoz, změna termínu).
-- Platnost se zadává od-do, aby šlo oznámení připravit dopředu a nemuselo
-- se v sobotu ráno nic ručně vypínat.
CREATE TABLE IF NOT EXISTS bannery (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  text VARCHAR(400) NOT NULL,
  typ ENUM('info','vystraha','uspech') NOT NULL DEFAULT 'info',
  odkaz_text VARCHAR(80) NULL,
  odkaz_url VARCHAR(500) NULL,
  aktivni_od DATETIME NULL,
  aktivni_do DATETIME NULL,
  aktivni TINYINT(1) NOT NULL DEFAULT 0,
  poradi INT NOT NULL DEFAULT 0,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_bannery_aktivni (aktivni, aktivni_od, aktivni_do),
  CONSTRAINT fk_bannery_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS navigace (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  umisteni ENUM('hlavicka','patka_zazitky','patka_info') NOT NULL DEFAULT 'hlavicka',
  label VARCHAR(60) NOT NULL,
  route VARCHAR(120) NOT NULL,
  poradi INT NOT NULL DEFAULT 0,
  viditelne TINYINT(1) NOT NULL DEFAULT 1,
  upravil_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_navigace_poradi (umisteni, viditelne, poradi),
  CONSTRAINT fk_navigace_upravil FOREIGN KEY (upravil_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- obsah webu
--
-- Dál se plní to, co dnes stojí v data.js. Vkládá se jen do prázdné tabulky
-- (NOT EXISTS), takže opakované spuštění migrace nic nezdvojí ani nepřepíše
-- text, který mezitím někdo upravil.

INSERT INTO stranky (slug, nazev, poradi)
SELECT * FROM (
  SELECT 'home' AS slug, 'Úvodní stránka' AS nazev, 1 AS poradi UNION ALL
  SELECT 'tandem', 'Tandemový seskok', 2 UNION ALL
  SELECT 'kurzy', 'Kurzy', 3 UNION ALL
  SELECT 'kalendar', 'Kalendář', 4 UNION ALL
  SELECT 'expedice', 'Expedice', 5 UNION ALL
  SELECT 'galerie', 'Galerie', 6 UNION ALL
  SELECT 'onas', 'O nás', 7 UNION ALL
  SELECT 'faq', 'Časté dotazy', 8 UNION ALL
  SELECT 'kontakt', 'Kontakt', 9
) AS vychozi
WHERE NOT EXISTS (SELECT 1 FROM stranky);

INSERT INTO navigace (umisteni, label, route, poradi)
SELECT * FROM (
  SELECT 'hlavicka' AS umisteni, 'Tandem' AS label, 'tandem' AS route, 1 AS poradi UNION ALL
  SELECT 'hlavicka', 'Kurzy', 'kurzy', 2 UNION ALL
  SELECT 'hlavicka', 'Kalendář', 'kalendar', 3 UNION ALL
  SELECT 'hlavicka', 'Expedice', 'expedice', 4 UNION ALL
  SELECT 'hlavicka', 'Galerie', 'galerie', 5 UNION ALL
  SELECT 'hlavicka', 'O nás', 'onas', 6 UNION ALL
  SELECT 'hlavicka', 'FAQ', 'faq', 7 UNION ALL
  SELECT 'hlavicka', 'Kontakt', 'kontakt', 8
) AS vychozi
WHERE NOT EXISTS (SELECT 1 FROM navigace);

INSERT INTO faq (otazka, odpoved, poradi)
SELECT * FROM (
  SELECT 'Musím mít nějakou zkušenost?' AS otazka,
         'Ne. Na tandemový seskok stačí přijít — vše potřebné se dozvíš při instruktáži přímo na letišti. Zvládají to i lidé, kteří nikdy neletěli.' AS odpoved,
         1 AS poradi UNION ALL
  SELECT 'Jaký je váhový a věkový limit?',
         'Do 95 kg a od 15 let. Účastníkům do 18 let stačí písemný souhlas zákonného zástupce.', 2 UNION ALL
  SELECT 'Co když bude špatné počasí?',
         'Provoz závisí na počasí. Pokud se neskáče, termín přesuneme bez jakéhokoli poplatku — o startu informujeme SMS den předem.', 3 UNION ALL
  SELECT 'Jak dlouho jsem na letišti?',
         'U tandemu dvě až tři hodiny včetně čekání a předání videa. U základního kurzu jde o 48 hodin výuky rozdělených do dnů.', 4 UNION ALL
  SELECT 'Můžu mít s sebou doprovod?',
         'Ano a rádi. Doprovod má na letiště vstup zdarma a seskok pěkně vidí ze země.', 5 UNION ALL
  SELECT 'Kdy dostanu video?',
         'Sestříhané video z tandemu ti předáme ještě týž den, případně posíláme odkaz ke stažení do 48 hodin.', 6 UNION ALL
  SELECT 'Jak funguje dárkový poukaz?',
         'Vystavíme ho do pěti minut, pošleme v PDF nebo tištěný poštou. Platí 12 měsíců a termín si obdarovaný vybere sám v kalendáři.', 7 UNION ALL
  SELECT 'Je seskok pojištěný?',
         'Ano, každý účastník je pojištěn v rámci provozu spolku. Doporučujeme si ověřit i vlastní cestovní pojištění pro adrenalinové sporty.', 8
) AS vychozi
WHERE NOT EXISTS (SELECT 1 FROM faq);

INSERT INTO tym (jmeno, role, bio, poradi)
SELECT * FROM (
  SELECT 'Kateřina Fojtová' AS jmeno, 'Zakladatelka spolku od 2009' AS role,
         'Vedení, plánování a vyjasňování cílů týmu. Stará se o to, abyste se u nás cítili skvěle.' AS bio,
         1 AS poradi UNION ALL
  SELECT 'Markéta Svobodová', 'Instruktorka parašutismu, kameramanka',
         'Kategorie D, oprávnění H a H-AFF, trenérka I. a II. stupně. Na kontě 1200+ seskoků.', 2 UNION ALL
  SELECT 'Pavel „Líza“ Linhart', 'Instruktor parašutismu, kameraman',
         'Nejmladší člen týmu. Držitel kategorie D a speciálního oprávnění H.', 3 UNION ALL
  SELECT 'Eva Nováková', 'Parašutistka, balička, rezervace tandemů',
         'Se spolkem spolupracuje od roku 2015. Většinou právě ona ti potvrdí termín.', 4 UNION ALL
  SELECT 'Andrea Průchová', 'Parašutistka, programová koordinátorka',
         'Ve spolku od 2012. Skákání i balení padáků. Momentálně žije na Bali.', 5 UNION ALL
  SELECT 'Pavlína Streichsbierová', 'Střihačka videí',
         'Stará se o stříhání tandemových videí — díky ní má seskok i pořádnou dohru.', 6
) AS vychozi
WHERE NOT EXISTS (SELECT 1 FROM tym);

INSERT INTO aktuality (titulek, text, poradi)
SELECT * FROM (
  SELECT 'Jihlava 4. — 6. 9. 2026' AS titulek,
         'Teorie ZV v pátek od 10:00, start ve 13:30. Sobota starty 7:30 — 15:00 (15:30 seskok Křižanov), neděle od 9:00.' AS text,
         1 AS poradi UNION ALL
  SELECT 'Jihlava 21. — 23. 8. 2026',
         'Výcvik teorie v pátek od 10:00, seskoky od 14:00. Provoz sobota a neděle od 8:30.', 2 UNION ALL
  SELECT 'Jihlava 7. — 9. 8. 2026',
         'ZV teorie v pátek od 10:00, start ve 14:00. Sobota a neděle od 8:30.', 3
) AS vychozi
WHERE NOT EXISTS (SELECT 1 FROM aktuality);
