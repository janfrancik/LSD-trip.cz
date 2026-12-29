-- 019_poukazy_a_tandemy.sql
--
-- Nákup dárkových poukazů a tandemů. Číslo 017 je obsazené rozpracovaným
-- obsahem webu, proto 019.
--
-- Poukaz je vždy na konkrétní zážitek (produkt) a počet osob. Hodnotový
-- poukaz na částku tu schválně není: má jiné DPH a nikdo ho zatím nechce.
--
-- Zpětná kompatibilita: nové tabulky a sloupec s výchozí hodnotou, nic se
-- nemaže. Opakované spuštění nic nepřepíše.

ALTER TABLE produkty
  ADD COLUMN IF NOT EXISTS poukaz_prodej TINYINT(1) NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS poukazy (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Číslo objednávky: POU-2026-0001. Zná ho kupující i před zaplacením.
  cislo VARCHAR(20) NULL,
  -- Kód k uplatnění. Vzniká až zaplacením, do té doby není co uplatnit.
  kod CHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL,
  verejny_token CHAR(32) NOT NULL,
  -- Klíč z formuláře: totéž odeslání dvakrát založí poukaz jen jednou.
  klic_odeslani CHAR(36) NOT NULL,

  zakaznik_id INT UNSIGNED NOT NULL,
  produkt_id INT UNSIGNED NOT NULL,
  -- Kopie z dneška: změna ceníku nesmí přepsat už prodaný poukaz.
  nazev_snapshot VARCHAR(200) NOT NULL,
  pocet_osob INT UNSIGNED NOT NULL DEFAULT 1,
  cena_hal INT UNSIGNED NOT NULL,
  dph_procento DECIMAL(5,2) NULL,

  pro_koho VARCHAR(120) NULL,
  vzkaz VARCHAR(300) NULL,
  zdroj ENUM('web','admin') NOT NULL DEFAULT 'web',
  stav ENUM('objednany','zaplaceny','uplatneny','storno') NOT NULL DEFAULT 'objednany',
  splatnost DATE NULL,
  zaplaceno_at DATETIME NULL,
  platnost_do DATE NULL,
  uplatneno_at DATETIME NULL,
  -- Na kterou přihlášku se poukaz uplatnil. NULL = uplatněný ručně.
  rezervace_id INT UNSIGNED NULL,

  souhlas_vop_at DATETIME NULL,
  souhlas_vop_text TEXT NULL,
  souhlas_gdpr_at DATETIME NULL,
  souhlas_gdpr_text TEXT NULL,

  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  vytvoril_id INT UNSIGNED NULL,

  PRIMARY KEY (id),
  UNIQUE KEY uq_poukazy_cislo (cislo),
  UNIQUE KEY uq_poukazy_kod (kod),
  UNIQUE KEY uq_poukazy_klic (klic_odeslani),
  KEY idx_poukazy_stav (stav, platnost_do),
  KEY idx_poukazy_zakaznik (zakaznik_id),
  KEY idx_poukazy_rezervace (rezervace_id),
  CONSTRAINT fk_poukazy_zakaznik FOREIGN KEY (zakaznik_id)
    REFERENCES zakaznici (id) ON DELETE RESTRICT,
  CONSTRAINT fk_poukazy_produkt FOREIGN KEY (produkt_id)
    REFERENCES produkty (id) ON DELETE RESTRICT,
  CONSTRAINT fk_poukazy_rezervace FOREIGN KEY (rezervace_id)
    REFERENCES rezervace (id) ON DELETE RESTRICT,
  CONSTRAINT fk_poukazy_vytvoril FOREIGN KEY (vytvoril_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Co se s poukazem dělo. Řádky se jen přidávají: oprava je nový pohyb.
CREATE TABLE IF NOT EXISTS poukaz_pohyby (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  poukaz_id INT UNSIGNED NOT NULL,
  typ ENUM('objednavka','platba','uplatneni','vraceni','prodlouzeni','storno') NOT NULL,
  castka_hal INT NOT NULL DEFAULT 0,
  zpusob_platby ENUM('prevod','hotove','karta') NULL,
  rezervace_id INT UNSIGNED NULL,
  poznamka VARCHAR(500) NULL,
  uzivatel_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_poukaz_pohyby_poukaz (poukaz_id, id),
  CONSTRAINT fk_poukaz_pohyby_poukaz FOREIGN KEY (poukaz_id)
    REFERENCES poukazy (id) ON DELETE RESTRICT,
  CONSTRAINT fk_poukaz_pohyby_uzivatel FOREIGN KEY (uzivatel_id)
    REFERENCES uzivatele (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nabídka, která byla do teď natvrdo v public/assets/js/data.js, se stejnými
-- cenami. Zakládá se jen tam, kde ještě žádný takový produkt není.
INSERT INTO produkty
  (typ, slug, nazev, stitek, perex, cena_hal, dph_sazba_id, min_vek, max_vaha_kg,
   souhlas_zastupce_do_let, vyzaduje_zdravotni_prohlaseni, delka_text, aktivni, poradi)
SELECT n.typ, n.slug, n.nazev, n.stitek, n.perex, n.cena_hal,
       (SELECT id FROM dph_sazby WHERE vychozi = 1 ORDER BY id LIMIT 1),
       15, n.max_vaha, 18, 1, n.delka, 1, n.poradi
  FROM (
    SELECT 'tandem' AS typ, 'tandemovy-seskok' AS slug, 'Tandemový seskok' AS nazev,
           'Nejžádanější' AS stitek,
           'Skok z 4 000 metrů připoutaný k instruktorovi. Instruktáž, postroj a pojištění v ceně.' AS perex,
           470000 AS cena_hal, 95 AS max_vaha, '2–3 hodiny' AS delka, 1 AS poradi
    UNION ALL
    SELECT 'tandem', 'tandem-s-kamerou-a-foto', 'Tandem s kamerou a foto', 'S videem',
           'Externí kameraman letí s tebou. Sestříhané video a fotky ze seskoku.',
           650000, 95, '2–3 hodiny', 2
    UNION ALL
    SELECT 'poukaz', 'vycvik-se-2-seskoky', 'Výcvik se 2 seskoky', NULL,
           '48 hodin teorie a praxe, vlastní seskok.',
           460000, 95, '48 hodin', 1
  ) n
 WHERE NOT EXISTS (SELECT 1 FROM produkty p WHERE p.typ = n.typ OR p.slug = n.slug);

INSERT INTO email_sablony (klic, nazev, popis, predmet, telo, promenne) VALUES
('poukaz_objednan', 'Objednávka poukazu (kupujícímu)',
 'Odejde hned po objednání poukazu na webu. Řádek s platbou se vynechá, dokud v nastavení chybí číslo účtu.',
 'Objednávka poukazu {{cislo}} — LSD',
 'Dobrý den, {{jmeno}},\n\nobjednávku dárkového poukazu máme.\n\nPoukaz: {{poukaz}}\nCena: {{cena}}\nČíslo objednávky: {{cislo}}\n{{platba}}\n\nStav objednávky a po zaplacení i poukaz k vytištění najdete tady: {{odkaz}}\n\nKdyby cokoli, stačí odpovědět na tenhle e-mail.',
 'jmeno, poukaz, cena, cislo, platba, odkaz'),
('poukaz_vystaven', 'Poukaz k vytištění (kupujícímu)',
 'Odejde po zaplacení poukazu. Obsahuje kód, kterým se poukaz uplatní.',
 'Váš dárkový poukaz — LSD',
 'Dobrý den, {{jmeno}},\n\nplatbu máme a poukaz je hotový.\n\nPoukaz: {{poukaz}}\nKód: {{kod}}\nPlatí do: {{platnost}}\n\nVytisknout si ho můžete tady: {{odkaz}}\n\nObdarovaný si vybere termín na našem webu a kód zadá do přihlášky, nebo nám zavolá.',
 'jmeno, poukaz, kod, platnost, cislo, odkaz'),
('poukaz_provoz', 'Nová objednávka poukazu (provozu)',
 'Upozornění pro provoz, že si někdo na webu objednal poukaz. Chodí na adresu z nastavení.',
 '[LSD] Nový poukaz: {{poukaz}}, {{cislo}}',
 'Přišla nová objednávka poukazu.\n\nPoukaz: {{poukaz}}\nCena: {{cena}}\nKupující: {{jmeno}}, {{email}}, {{telefon}}\nČíslo: {{cislo}}\n\nAž peníze dorazí, označte poukaz jako zaplacený: {{odkaz_admin}}',
 'jmeno, email, telefon, poukaz, cena, cislo, odkaz_admin')
ON DUPLICATE KEY UPDATE klic = klic;

-- Přihláška teď platí i pro tandem, texty proto nesmějí mluvit jen o kurzu.
-- Co si majitelka upravila sama (upravil_id), na to se nesahá.
UPDATE email_sablony
   SET telo = REPLACE(REPLACE(REPLACE(telo,
         'na kurz {{kurz}}', 'na {{kurz}}'),
         'kurzu {{kurz}}', '({{kurz}})'),
         'najdete na stránce kurzu', 'najdete na našem webu')
 WHERE upravil_id IS NULL
   AND klic IN ('prihlaska_prijata', 'prihlaska_potvrzena', 'prihlaska_zrusena', 'termin_zruseny');

UPDATE email_sablony
   SET telo = REPLACE(telo, 'Cena: {{cena}}', 'Cena: {{cena}}\n{{platba}}'),
       promenne = CONCAT(promenne, ', platba')
 WHERE upravil_id IS NULL AND klic = 'prihlaska_prijata' AND telo NOT LIKE '%{{platba}}%';
