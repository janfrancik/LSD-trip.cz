// src/obsah/registr.js
//
// Texty veřejného webu: schéma je tady v kódu, hodnoty v tabulce `bloky`.
// Stejné rozdělení jako u nastavení (src/nastaveni.js) a ze stejného důvodu -
// majitelka nemá v administraci vidět klíč `titulka.hero.nadpis`, ale pole
// "Hlavní nadpis" s nápovědou, a přidání textu nemá znamenat migraci.
//
// Co do registru NEPATŘÍ:
//   * popisky formulářů, tlačítek a chybové hlášky ("Odesílám…", "Vyplň
//     prosím jméno") - to jsou slova aplikace, ne obsah webu. V administraci
//     by jen zavalily to podstatné.
//   * kontaktní údaje, sezóna a časy startů - ty jsou v Nastavení (skupiny
//     `spolek` a `provoz`), aby existovaly jednou a propsaly se i do e-mailů.
//   * SEO titulek a popis stránky - ty má tabulka `stranky`, kde patří
//     ke stránce i s OG obrázkem.
//
// `vychozi` je dnešní text z webu. Dokud ho někdo nepřepíše, vypadá web
// stejně jako předtím, než se obsah přestěhoval do databáze.

export const SKUPINY = [
  { klic: 'titulka', nazev: 'Úvodní stránka', popis: 'První, co návštěvník uvidí.' },
  { klic: 'tandem', nazev: 'Tandemový seskok', popis: 'Stránka tandemu.' },
  { klic: 'kalendar', nazev: 'Kalendář', popis: 'Přehled tandemových dnů.' },
  { klic: 'expedice', nazev: 'Expedice', popis: 'Expedice a helitour.' },
  { klic: 'galerie', nazev: 'Galerie', popis: 'Stránka s fotkami.' },
  { klic: 'onas', nazev: 'O nás', popis: 'Spolek a tým.' },
  { klic: 'faq', nazev: 'Časté dotazy', popis: 'Nadpis stránky; otázky se spravují zvlášť.' },
  { klic: 'kontakt', nazev: 'Kontakt', popis: 'Nadpisy; údaje jsou v Nastavení.' },
  { klic: 'poukaz', nazev: 'Dárkový poukaz', popis: 'Stránka poukazu.' },
  { klic: 'paticka', nazev: 'Patička', popis: 'Spodek každé stránky.' },
];

const text = (skupina, popisek, vychozi, napoveda = null, max = 200) => ({
  skupina, popisek, vychozi, napoveda, typ: 'text', max,
});

const odstavec = (skupina, popisek, vychozi, napoveda = null, max = 600) => ({
  skupina, popisek, vychozi, napoveda, typ: 'textarea', max,
});

export const REGISTR = {
  // ------------------------------------------------------------- titulka
  'titulka.hero.eyebrow': text(
    'titulka', 'Řádek nad nadpisem', 'Letiště Jihlava — Henčov · od roku 2009',
    'Drobný text nad hlavním nadpisem.', 120
  ),
  'titulka.hero.nadpis': text(
    'titulka', 'Hlavní nadpis', 'Skoč. Zbytek už je jen vzduch.',
    'První věta, kterou člověk uvidí. Krátká a konkrétní.', 120
  ),
  'titulka.hero.text': odstavec(
    'titulka', 'Text pod nadpisem',
    'Tandemové seskoky, kurzy pro vlastní licenci, expedice a helitour. Jeden den, pár minut volného pádu a vzpomínka na roky.',
    'Dvě až tři věty, co u vás člověk zažije.', 400
  ),
  'titulka.hero.cta1': text('titulka', 'Hlavní tlačítko', 'Vybrat termín', 'Vede do kalendáře.', 40),
  'titulka.hero.cta2': text('titulka', 'Vedlejší tlačítko', 'Jak tandem probíhá', 'Vede na stránku tandemu.', 40),

  'titulka.statistika1.hodnota': text('titulka', 'První číslo', '4 000 m', 'Například výška seskoku.', 30),
  'titulka.statistika1.popisek': text('titulka', 'První číslo — popisek', 'Výsková výška', null, 60),
  'titulka.statistika2.hodnota': text('titulka', 'Druhé číslo', '50 s', null, 30),
  'titulka.statistika2.popisek': text('titulka', 'Druhé číslo — popisek', 'Volný pád', null, 60),
  'titulka.statistika3.hodnota': text('titulka', 'Třetí číslo', '17 let', null, 30),
  'titulka.statistika3.popisek': text('titulka', 'Třetí číslo — popisek', 'Provozu bez nehody', null, 60),

  'titulka.produkty.nadpis': text('titulka', 'Nadpis nabídky', 'Co u nás můžeš skočit', null, 120),
  'titulka.terminy.nadpis': text('titulka', 'Nadpis nejbližších termínů', 'Nejbližší termíny', null, 120),
  'titulka.terminy.prazdno.nadpis': text(
    'titulka', 'Když nejsou termíny — nadpis', 'Termíny na další sezónu chystáme',
    'Ukáže se mimo sezónu, kdy není co nabídnout.', 120
  ),
  'titulka.terminy.prazdno.text': odstavec(
    'titulka', 'Když nejsou termíny — text',
    'Napiš nám a ozveme se, jakmile bude jasno.', null, 300
  ),

  'titulka.expedice.kicker': text('titulka', 'Expedice — štítek', 'Expedice', null, 60),
  'titulka.expedice.nadpis': text('titulka', 'Expedice — nadpis', 'Skákat jinde než doma', null, 120),
  'titulka.expedice.text': odstavec(
    'titulka', 'Expedice — text',
    'Slovinsko, Alpy, jižní Evropa. Týden mezi lidmi, kteří mluví stejnou řečí.', null, 400
  ),

  'titulka.tym.kicker': text('titulka', 'Tým — štítek', 'Náš tým', null, 60),
  'titulka.tym.nadpis': text('titulka', 'Tým — nadpis', 'Lidé, kterým věříš život', null, 120),
  'titulka.tym.text': odstavec(
    'titulka', 'Tým — text',
    'Instruktoři s kategorií D, tisíce seskoků a klid, který se přenáší.', null, 400
  ),

  'titulka.aktuality.nadpis': text('titulka', 'Nadpis aktualit', 'Aktuálně z letiště', null, 120),

  'titulka.banner.nadpis': text('titulka', 'Pruh s poukazem — nadpis', 'Dárek, který si nikdo nezapomene', null, 120),
  'titulka.banner.text': odstavec(
    'titulka', 'Pruh s poukazem — text',
    'Poukaz na tandem s platností 12 měsíců. Termín si obdarovaný vybere sám.', null, 300
  ),
  'titulka.banner.cta': text('titulka', 'Pruh s poukazem — tlačítko', 'Koupit poukaz', null, 40),

  // -------------------------------------------------------------- tandem
  'tandem.hero.eyebrow': text('tandem', 'Řádek nad nadpisem', 'Pro každého od 15 let', null, 120),
  'tandem.hero.nadpis': text('tandem', 'Nadpis stránky', 'Tandemový seskok', null, 120),
  'tandem.uvod.perex': odstavec(
    'tandem', 'Úvodní odstavec',
    'Nejžádanější letecká aktivita v Čechách. Vyskočíš z 4 000 metrů připoutaný k instruktorovi.', null, 400
  ),
  'tandem.uvod.text': odstavec(
    'tandem', 'Další odstavec',
    'Na letišti jsi cca 2–3 hodiny: instruktáž, oblečení postroje, nástup do letadla, seskok a předání videa.', null, 600
  ),
  'tandem.kroky.nadpis': text(
    'tandem', 'Nadpis nad kroky', 'Jak to proběhne',
    'Samotné kroky se spravují u produktu v Kurzy a produkty.', 120
  ),
  'tandem.panel.nadpis': text('tandem', 'Nadpis ceníku', 'Varianty a ceny', null, 120),

  // ------------------------------------------------------------ kalendář
  'kalendar.eyebrow': text('kalendar', 'Řádek nad nadpisem', 'Volná místa v reálném čase', null, 120),
  'kalendar.nadpis': text('kalendar', 'Nadpis stránky', 'Kalendář termínů', null, 120),
  'kalendar.perex': odstavec(
    'kalendar', 'Text pod nadpisem',
    'Tandemové dny. Termíny kurzů najdeš u jednotlivých kurzů.', null, 300
  ),
  'kalendar.poznamka': odstavec(
    'kalendar', 'Poznámka pod tabulkou',
    'Provoz závisí na počasí. O startech informujeme den předem SMS.', null, 300
  ),

  // ------------------------------------------------------------ expedice
  'expedice.eyebrow': text('expedice', 'Řádek nad nadpisem', 'Mimo domácí letiště', null, 120),
  'expedice.nadpis': text('expedice', 'Nadpis stránky', 'Expedice & Helitour', null, 120),
  'expedice.lead': odstavec(
    'expedice', 'Text pod nadpisem',
    'Připravujeme kurzy, kulturní akce, expedice a setkání pro členy i veřejnost.', null, 400
  ),

  // ------------------------------------------------------------- galerie
  'galerie.nadpis': text('galerie', 'Nadpis stránky', 'Galerie', null, 120),

  // --------------------------------------------------------------- o nás
  'onas.eyebrow': text('onas', 'Řádek nad nadpisem', 'Spolek od roku 2009', null, 120),
  'onas.nadpis': text('onas', 'Nadpis stránky', 'Letecká společnost dobrodruhů', null, 120),
  'onas.text1': odstavec(
    'onas', 'První odstavec',
    'Jsme spolek zabývající se adrenalinovými sporty, zejména parašutismem.', null, 600
  ),
  'onas.text2': odstavec(
    'onas', 'Druhý odstavec',
    'Instruktoři jsou ve svém oboru profesionálové a vždy dbají na bezpečnost.', null, 600
  ),
  'onas.tym.nadpis': text('onas', 'Nadpis nad týmem', 'Naši lidé', 'Jednotlivé lidi se spravují v Obsah → Tým.', 120),
  'onas.tym.perex': odstavec(
    'onas', 'Text nad týmem',
    'Jsme tým. Každý den se na sebe musíme spolehnout. Zodpovědnost je u nás na prvním místě.', null, 400
  ),

  // ----------------------------------------------------------------- FAQ
  'faq.nadpis': text('faq', 'Nadpis stránky', 'Časté otázky', 'Otázky se spravují v Obsah → FAQ.', 120),

  // ------------------------------------------------------------- kontakt
  'kontakt.nadpis': text(
    'kontakt', 'Nadpis stránky', 'Kontakt',
    'Telefon, e-mail a adresa jsou v Nastavení → Spolek a Provoz.', 120
  ),
  'kontakt.formular.nadpis': text('kontakt', 'Nadpis formuláře', 'Napiš nám', null, 120),

  // -------------------------------------------------------------- poukaz
  'poukaz.eyebrow': text('poukaz', 'Řádek nad nadpisem', 'Platnost 12 měsíců', null, 120),
  'poukaz.nadpis': text('poukaz', 'Nadpis stránky', 'Dárkový poukaz', null, 120),
  'poukaz.lead': odstavec(
    'poukaz', 'Text pod nadpisem',
    'Poukaz vystavíme do pěti minut a pošleme e-mailem v PDF — nebo tištěný poštou.', null, 400
  ),

  // ------------------------------------------------------------- patička
  'paticka.copyright': text(
    'paticka', 'Spodní řádek', '© 2012—2026 Letecká Společnost Dobrodruhů',
    'Rok se nedoplňuje sám, aby ho nikdo nepřepsal omylem.', 200
  ),
};

export const KLICE = Object.keys(REGISTR);

export function popisBloku(klic) {
  return REGISTR[klic] ?? null;
}

// Výchozí hodnoty pro web, který v databázi ještě nic uloženého nemá.
export function vychoziHodnoty() {
  return Object.fromEntries(KLICE.map((klic) => [klic, REGISTR[klic].vychozi ?? '']));
}
