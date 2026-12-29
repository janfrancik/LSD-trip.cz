-- 021_nabidka_ze_stareho_webu.sql
--
-- Ceny a chybějící položky podle e-shopu na lsd-trip.cz k 29. 12. 2026,
-- schválil Jan. Prodané poukazy a přihlášky mají vlastní kopii ceny.
--
-- Opakované spuštění: cena se mění jen tam, kde je pořád původní z migrace 019,
-- a položka se zakládá jen tehdy, když v nabídce žádná se stejnou adresou nebo
-- stejným názvem není (ani smazaná).

INSERT INTO cenik_historie (entita, entita_id, cena_hal_pred, cena_hal_po, duvod)
SELECT 'produkt', p.id, p.cena_hal, n.nova, 'Cena podle e-shopu na lsd-trip.cz'
  FROM produkty p
  JOIN (SELECT 'tandemovy-seskok' AS slug, 470000 AS stara, 490000 AS nova
        UNION ALL SELECT 'tandem-s-kamerou-a-foto', 650000, 680000
        UNION ALL SELECT 'vycvik-se-2-seskoky', 460000, 520000) n
    ON n.slug = p.slug AND n.stara = p.cena_hal;

UPDATE produkty SET cena_hal = 490000 WHERE slug = 'tandemovy-seskok' AND cena_hal = 470000;
UPDATE produkty SET cena_hal = 680000 WHERE slug = 'tandem-s-kamerou-a-foto' AND cena_hal = 650000;
UPDATE produkty SET cena_hal = 520000 WHERE slug = 'vycvik-se-2-seskoky' AND cena_hal = 460000;

-- Vedle varianty s handy kamerou musí být z názvu poznat, která kamera to je.
UPDATE produkty SET nazev = 'Tandem s externí kamerou a foto', poradi = 3
 WHERE slug = 'tandem-s-kamerou-a-foto' AND nazev = 'Tandem s kamerou a foto';

INSERT INTO produkty
  (typ, prodavajici, slug, nazev, stitek, perex, cena_hal, dph_sazba_id, min_vek,
   max_vaha_kg, souhlas_zastupce_do_let, vyzaduje_lekarskou_prohlidku,
   vyzaduje_zdravotni_prohlaseni, delka_text, uroven_text, aktivni, poradi)
SELECT n.typ, n.prodavajici, n.slug, n.nazev, n.stitek, n.perex, n.cena_hal,
       (SELECT id FROM dph_sazby WHERE kod = n.dph), 15,
       n.max_vaha, 18, n.lekar, 1, n.delka, n.uroven, 1, n.poradi
  FROM (
    SELECT 'tandem' AS typ, 'helitour' AS prodavajici, 'zakladni21' AS dph,
           'tandem-s-handy-kamerou' AS slug, 'Tandem s handy kamerou' AS nazev,
           NULL AS stitek,
           'Celý seskok natočí tandempilot kamerou na ruce.' AS perex,
           590000 AS cena_hal, 95 AS max_vaha, 0 AS lekar,
           '2–3 hodiny' AS delka, NULL AS uroven, 2 AS poradi
    UNION ALL
    SELECT 'tandem', 'helitour', 'zakladni21',
           'tandem-s-handy-a-externi-kamerou', 'Tandem s handy i externí kamerou', NULL,
           'Záběry z ruky tandempilota i od kameramana, který letí s tebou.',
           780000, 95, 0, '2–3 hodiny', NULL, 4
    UNION ALL
    SELECT 'kurz', 'spolek', 'snizena12',
           'vycvik-s-1-seskokem', 'Parašutistický výcvik s 1 seskokem', NULL,
           'Dva dny teorie a praxe zakončené vlastním seskokem z 1 200 metrů.',
           380000, 100, 1, '48 hodin', 'Začátečník', 1
    UNION ALL
    SELECT 'kurz', 'spolek', 'snizena12',
           'kurz-aff-s-vetrnym-tunelem', 'Kurz AFF s větrným tunelem', 'Zrychlený výcvik',
           'Nejrychlejší cesta k samostatnému skákání: 20 minut ve větrném tunelu a 8 seskoků pod vedením instruktorů AFF.',
           4820000, NULL, 1, NULL, 'Začátečník', 3
  ) n
 WHERE NOT EXISTS (SELECT 1 FROM produkty p WHERE p.slug = n.slug OR p.nazev = n.nazev);

INSERT INTO cenik_historie (entita, entita_id, cena_hal_pred, cena_hal_po, duvod)
SELECT 'produkt', p.id, NULL, p.cena_hal, 'Založeno podle e-shopu na lsd-trip.cz'
  FROM produkty p
 WHERE p.slug IN ('tandem-s-handy-kamerou', 'tandem-s-handy-a-externi-kamerou',
                  'vycvik-s-1-seskokem', 'kurz-aff-s-vetrnym-tunelem')
   AND NOT EXISTS (SELECT 1 FROM cenik_historie c
                    WHERE c.entita = 'produkt' AND c.entita_id = p.id);

-- Výcvik se 2 seskoky šel koupit jen jako poukaz. Na starém webu je to běžný
-- kurz, tak ať má i stránku a termíny. Prodané poukazy na něj platí dál.
UPDATE produkty
   SET typ = 'kurz', nazev = 'Parašutistický výcvik se 2 seskoky', poradi = 2,
       perex = 'Dva dny teorie a praxe zakončené dvěma vlastními seskoky z 1 200 metrů.',
       max_vaha_kg = 100, vyzaduje_lekarskou_prohlidku = 1, uroven_text = 'Začátečník'
 WHERE slug = 'vycvik-se-2-seskoky' AND typ = 'poukaz' AND upravil_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM (SELECT nazev FROM produkty) j
                    WHERE j.nazev = 'Parašutistický výcvik se 2 seskoky');

UPDATE produkty
   SET popis = 'Výuka probíhá podle osnov Úřadu pro civilní letectví a je rozšířená o fyzickou a psychologickou přípravu. Začíná se v pátek v 10:00 teorií, druhý den následuje praxe.\n\nSkáče se na školním padáku typu křídlo a po celou dobu letu na padáku jsi v rádiovém spojení s instruktorem. Všechny padáky mají zabezpečovací přístroj, který v případě potřeby otevře záložní padák.\n\nKurz se koná nejméně od 4 účastníků, pro skupiny od 8 lidí jde domluvit vlastní termín. Když nevyjde počasí, stanovíme náhradní. Na letišti se platí jednorázová letištní taxa 150 Kč na osobu.'
 WHERE slug IN ('vycvik-s-1-seskokem', 'vycvik-se-2-seskoky') AND typ = 'kurz' AND popis IS NULL;

UPDATE produkty
   SET popis = 'Kurz je pro ty, kdo se chtějí skydivingu věnovat soustavně. Volný pád si užiješ hned od prvního seskoku a díky individuálnímu vedení si nevytvoříš špatné návyky.\n\nPrvní tři seskoky absolvuješ se dvěma instruktory, další čtyři s jedním a osmý už úplně samostatně. Skáče se z výšky 3 500 až 4 200 metrů. Každý seskok natočíme a společně rozebereme.\n\nVýcvik probíhá na letišti Jihlava-Henčov, tunel se absolvuje před jeho zahájením. Úlohy jde platit i jednotlivě. Kdo už u nás absolvoval kurz nebo tandem, má nárok na slevu, ozvi se nám před objednáním.',
       co_je_v_cene = '20 minut ve větrném tunelu\nTeoretická, pozemní a předseskoková příprava, nejméně 10 hodin\n8 seskoků, z toho 7 s instruktorem AFF\nVideo z každého seskoku a jeho rozbor\nZapůjčení padáku se záchranným přístrojem\nZapůjčení výškoměru, přilby, kombinézy a brýlí'
 WHERE slug = 'kurz-aff-s-vetrnym-tunelem' AND popis IS NULL;

-- Věk, váhu, souhlas rodičů a lékařskou prohlídku vypisuje web sám podle
-- polí u produktu.
INSERT INTO produkt_pozadavky (produkt_id, text, poradi)
SELECT p.id, t.text, t.poradi
  FROM produkty p
  JOIN (SELECT 1 AS poradi, 'Oděv s dlouhým rukávem a dlouhými nohavicemi' AS text
        UNION ALL SELECT 2, 'Pevné boty nad kotníky, nejlépe bez háčků') t
 WHERE p.typ = 'kurz'
   AND p.slug IN ('vycvik-s-1-seskokem', 'vycvik-se-2-seskoky', 'kurz-aff-s-vetrnym-tunelem')
   AND NOT EXISTS (SELECT 1 FROM (SELECT produkt_id FROM produkt_pozadavky) j
                    WHERE j.produkt_id = p.id);
