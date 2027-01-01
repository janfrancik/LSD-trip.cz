// src/stranky/registr.js
//
// Z čeho se dají skládat stránky upravované v administraci. Popis polí je
// jediný: podle něj se kreslí formulář (administrace ho dostane přes API),
// kontroluje vstup (kontrola.js) a vykresluje stránka (src/web/sekce.js).
//
// Typy polí:
//   radek  jeden řádek textu
//   text   delší text: **tučně**, [odkaz](adresa), odrážky „- “, prázdný řádek
//   odkaz  adresa na webu nebo mimo něj
//   fotka  { soubor_id | vestavena, alt }
//   vyber  jedna z moznosti
//   seznam opakovaná skupina polí
//
// `spolecne: true` znamená, že prázdné pole ukáže text společný všem kurzům.
// `udaje: true` dovoluje v textu údaje z Nabídky, třeba {nejnižší věk}.

const RADEK = 120;
const ODSTAVEC = 600;
const TEXT = 10000;

const nadpis = (dalsi = {}) => ({ typ: 'radek', popisek: 'Nadpis', max: RADEK, ...dalsi });
const text = (dalsi = {}) => ({ typ: 'text', popisek: 'Text', max: TEXT, udaje: true, ...dalsi });
const odrazka = { typ: 'radek', popisek: 'Text', max: 500, povinne: true, udaje: true };
const tlacitko = (popisek, dalsi = {}) => ({ typ: 'radek', popisek, max: 40, povinne: true, ...dalsi });

/** Texty stejné u všech kurzů. Kurz si kterýkoli z nich může přepsat. */
const TEXTY_KURZU = {
  pozadavky: { nadpis: nadpis({ povinne: true }) },
  terminy: {
    nadpis: nadpis({ povinne: true }),
    text: text({ popisek: 'Text pod termíny', max: ODSTAVEC }),
    bez_nadpis: nadpis({ popisek: 'Nadpis, když žádný termín není', povinne: true }),
    bez_text: text({ popisek: 'Text, když žádný termín není', max: ODSTAVEC, povinne: true }),
  },
  fotky: { nadpis: nadpis({ povinne: true }) },
  prihlaseni: {
    nadpis: nadpis({ popisek: 'Nadpis rámečku s cenou', povinne: true }),
    tlacitko_koupit: tlacitko('Tlačítko na nákup', { napoveda: 'Ukáže se u kurzu, který se prodává i jako poukaz.' }),
    text_koupit: text({ popisek: 'Vysvětlení pod tlačítkem na nákup', max: 300 }),
    tlacitko_prihlaska: tlacitko('Tlačítko na přihlášku', { napoveda: 'Ukáže se, když je vypsaný volný termín.' }),
    tlacitko_zajem: tlacitko('Tlačítko bez volného termínu'),
    tlacitko_dotaz: tlacitko('Druhé tlačítko, když kurz jde koupit, ale nemá volný termín'),
    dotaz_nadpis: nadpis({ popisek: 'Nadpis dotazu pod přihláškou', povinne: true }),
    dotaz_nadpis_bez: nadpis({ popisek: 'Nadpis dotazu, když není volný termín', povinne: true }),
    dotaz_text: text({ popisek: 'Text nad dotazem', max: ODSTAVEC }),
  },
};

const vlastniZneni = (pole) => Object.fromEntries(
  Object.entries(pole).map(([jmeno, p]) => [jmeno, { ...p, povinne: false, spolecne: true }])
);

export const SEKCE = {
  uvod: {
    nazev: 'Úvodní fotka s nadpisem',
    popis: 'Velká fotka přes celou šířku a hlavní nadpis stránky.',
    // Bez hlavního nadpisu by stránka neměla název, proto nejde smazat ani skrýt.
    povinna: true,
    jednou: true,
    pole: {
      fotka: { typ: 'fotka', popisek: 'Fotka', napoveda: 'Nejlépe na šířku. Ukáže se i při sdílení stránky.' },
      nadtitulek: { typ: 'radek', popisek: 'Malý text nad nadpisem', max: 80, udaje: true },
      nadpis: nadpis({ popisek: 'Hlavní nadpis', povinne: true }),
      podtitul: { typ: 'radek', popisek: 'Text pod nadpisem', max: 200, udaje: true },
    },
  },
  text: {
    nazev: 'Text',
    popis: 'Odstavce, případně s nadpisem a odrážkami.',
    pole: {
      nadpis: nadpis(),
      text: text({ povinne: true }),
      velikost: {
        typ: 'vyber', popisek: 'Velikost písma', vychozi: 'bezna',
        moznosti: { bezna: 'Běžná', velka: 'Větší, pro úvodní odstavec' },
      },
    },
  },
  text_fotka: {
    nazev: 'Text s fotkou',
    popis: 'Text a vedle něj fotka.',
    pole: {
      nadpis: nadpis(),
      text: text({ povinne: true }),
      fotka: { typ: 'fotka', popisek: 'Fotka', povinne: true },
      strana: {
        typ: 'vyber', popisek: 'Kde je fotka', vychozi: 'vpravo',
        moznosti: { vpravo: 'Vpravo od textu', vlevo: 'Vlevo od textu' },
      },
    },
  },
  kroky: {
    nazev: 'Postup v krocích',
    popis: 'Očíslované kroky. Čísla se doplní sama.',
    pole: {
      nadpis: nadpis(),
      kroky: {
        typ: 'seznam', popisek: 'Kroky', jedna: 'Krok', pridat: 'Přidat krok', min: 1, max: 20,
        pole: {
          nadpis: nadpis({ popisek: 'Název kroku', max: 160, povinne: true }),
          text: text({ popisek: 'Popis', max: 2000 }),
        },
      },
    },
  },
  seznam: {
    nazev: 'Seznam s odrážkami',
    popis: 'Krátké body v rámečku, třeba co si vzít s sebou.',
    pole: {
      nadpis: nadpis(),
      polozky: {
        typ: 'seznam', popisek: 'Odrážky', jedna: 'Odrážka', pridat: 'Přidat odrážku', min: 1, max: 30,
        pole: { text: odrazka },
      },
    },
  },
  fotky: {
    nazev: 'Fotky',
    popis: 'Mřížka fotek, kliknutím se zvětší.',
    pole: {
      nadpis: nadpis(),
      fotky: {
        typ: 'seznam', popisek: 'Fotky', jedna: 'Fotka', pridat: 'Přidat fotku', min: 1, max: 24,
        pole: { fotka: { typ: 'fotka', popisek: 'Fotka', povinne: true } },
      },
    },
  },
  otazky: {
    nazev: 'Otázky a odpovědi',
    popis: 'Otázky, které se kliknutím rozbalí.',
    pole: {
      nadpis: nadpis(),
      otazky: {
        typ: 'seznam', popisek: 'Otázky', jedna: 'Otázka', pridat: 'Přidat otázku', min: 1, max: 30,
        pole: {
          otazka: { typ: 'radek', popisek: 'Otázka', max: 200, povinne: true },
          odpoved: text({ popisek: 'Odpověď', max: 2000, povinne: true }),
        },
      },
    },
  },
  upozorneni: {
    nazev: 'Upozornění',
    popis: 'Zvýrazněný rámeček na důležitou věc.',
    pole: { nadpis: nadpis(), text: text({ max: 1000, povinne: true }) },
  },
  vyzva: {
    nazev: 'Výzva s tlačítkem',
    popis: 'Krátký text a velké tlačítko.',
    pole: {
      nadpis: nadpis({ povinne: true }),
      text: text({ max: ODSTAVEC }),
      tlacitko: { typ: 'radek', popisek: 'Nápis na tlačítku', max: 40, povinne: true },
      odkaz: { typ: 'odkaz', popisek: 'Kam tlačítko vede', max: 500, povinne: true },
    },
  },
  cenik: {
    nazev: 'Varianty a ceny',
    popis: 'Ceny se berou z Nabídky. Na počítači je rámeček vpravo, na mobilu pod textem.',
    jednou: true,
    automaticka: true,
    pole: {
      nadpis: nadpis({ povinne: true }),
      dalsi: {
        typ: 'seznam', popisek: 'Další řádky pod cenami', jedna: 'Řádek', pridat: 'Přidat řádek', max: 6,
        napoveda: 'Třeba sleva pro skupiny. Ceny variant sem nepatří, ty se mění v Nabídce.',
        pole: {
          nazev: { typ: 'radek', popisek: 'Název', max: 60, povinne: true },
          hodnota: { typ: 'radek', popisek: 'Cena nebo sleva', max: 20 },
          poznamka: text({ popisek: 'Poznámka', max: 300 }),
        },
      },
      tlacitko_termin: {
        typ: 'radek', popisek: 'Tlačítko na rezervaci', max: 30,
        napoveda: 'Prázdné pole tlačítko schová.',
      },
      tlacitko_darek: {
        typ: 'radek', popisek: 'Tlačítko na dárkový poukaz', max: 30,
        napoveda: 'Prázdné pole tlačítko schová.',
      },
    },
  },
  terminy: {
    nazev: 'Nejbližší termíny',
    popis: 'Dny s volným místem z kalendáře. Když žádný není, sekce se neukáže.',
    jednou: true,
    automaticka: true,
    pole: {
      nadpis: nadpis({ povinne: true }),
      pocet: {
        typ: 'vyber', popisek: 'Kolik jich ukázat', vychozi: '3',
        moznosti: { 3: 'Tři', 5: 'Pět', 10: 'Deset' },
      },
    },
  },

  kurzy_uvod: {
    nazev: 'Nadpis a úvod',
    popis: 'Hlavní nadpis stránky, úvodní odstavec a případně velká fotka.',
    povinna: true,
    jednou: true,
    pole: {
      fotka: { typ: 'fotka', popisek: 'Fotka', napoveda: 'Nejlépe na šířku. Bez fotky začíná stránka rovnou nadpisem.' },
      nadtitulek: { typ: 'radek', popisek: 'Malý text nad nadpisem', max: 80 },
      nadpis: nadpis({ popisek: 'Hlavní nadpis', povinne: true }),
      text: text({ popisek: 'Úvodní odstavec', max: 2000 }),
    },
  },
  kurzy_karty: {
    nazev: 'Karty kurzů',
    popis: 'Zveřejněné kurzy z Nabídky, ve stejném pořadí. Název, krátký popis, cenu a fotku karty změníš tam.',
    jednou: true,
    automaticka: true,
    pole: {
      nadpis: nadpis(),
      bez_nadpis: nadpis({ popisek: 'Nadpis, když žádný kurz není zveřejněný', povinne: true }),
      bez_text: text({ popisek: 'Text, když žádný kurz není zveřejněný', max: ODSTAVEC }),
      bez_tlacitko: tlacitko('Nápis na tlačítku do kontaktů', { povinne: false, napoveda: 'Prázdné pole tlačítko schová.' }),
    },
  },

  kurz_uvod: {
    nazev: 'Úvodní fotka s nadpisem',
    popis: 'Prázdná pole se doplní z Nabídky: název, štítek a titulní fotka kurzu.',
    povinna: true,
    jednou: true,
    pole: {
      fotka: { typ: 'fotka', popisek: 'Jiná fotka než titulní', napoveda: 'Nejlépe na šířku. Ukáže se i při sdílení stránky.' },
      nadtitulek: { typ: 'radek', popisek: 'Malý text nad nadpisem', max: 80, napoveda: 'Prázdné pole ukáže štítek z Nabídky.' },
      nadpis: nadpis({ popisek: 'Hlavní nadpis', max: 200, napoveda: 'Prázdné pole ukáže název kurzu z Nabídky.' }),
      podtitul: { typ: 'radek', popisek: 'Text pod nadpisem', max: 255, udaje: true },
    },
  },
  kurz_pozadavky: {
    nazev: 'Co potřebuješ',
    popis: 'Věk, hmotnost, souhlas rodičů a lékař se doplní z Nabídky. Odrážky si napiš vlastní.',
    jednou: true,
    automaticka: true,
    pole: {
      ...vlastniZneni(TEXTY_KURZU.pozadavky),
      polozky: {
        typ: 'seznam', popisek: 'Odrážky', jedna: 'Odrážka', pridat: 'Přidat odrážku', max: 30,
        pole: { text: odrazka },
      },
    },
  },
  kurz_terminy: {
    nazev: 'Termíny kurzu',
    popis: 'Vypsané termíny se berou z Termínů.',
    jednou: true,
    automaticka: true,
    pole: {
      ...vlastniZneni(TEXTY_KURZU.terminy),
      pocet: {
        typ: 'vyber', popisek: 'Kolik termínů ukázat', vychozi: '8',
        moznosti: { 3: 'Tři', 5: 'Pět', 8: 'Osm', 20: 'Dvacet' },
      },
    },
  },
  kurz_fotky: {
    nazev: 'Fotky z Nabídky',
    popis: 'Fotky z karty kurzu v Nabídce. Ukážou se, když má kurz aspoň dvě.',
    jednou: true,
    automaticka: true,
    pole: vlastniZneni(TEXTY_KURZU.fotky),
  },
  kurz_prihlaseni: {
    nazev: 'Cena, přihláška a dotaz',
    popis: 'Rámeček s cenou a formuláře dole na stránce. Cena a volná místa se berou z Nabídky a Termínů.',
    povinna: true,
    na_konci: true,
    jednou: true,
    automaticka: true,
    pole: vlastniZneni(TEXTY_KURZU.prihlaseni),
  },

  spolecne_pozadavky: { nazev: 'Co potřebuješ', pole: TEXTY_KURZU.pozadavky },
  spolecne_terminy: { nazev: 'Termíny kurzu', pole: TEXTY_KURZU.terminy },
  spolecne_fotky: { nazev: 'Fotky z Nabídky', pole: TEXTY_KURZU.fotky },
  spolecne_prihlaseni: { nazev: 'Cena, přihláška a dotaz', pole: TEXTY_KURZU.prihlaseni },

  // Texty stránek, jejichž rozvržení je pevné (formuláře rezervace a poukazu).
  rezervace_uvod: {
    nazev: 'Nadpis a úvod',
    pole: {
      nadpis: nadpis({ povinne: true }),
      nadpis_voucher: nadpis({
        popisek: 'Nadpis pro držitele voucheru', povinne: true,
        napoveda: 'Ukáže se tomu, kdo z úvodní stránky klikne na „Rezervuj si termín“.',
      }),
      text: text({ popisek: 'Úvodní text', max: ODSTAVEC, napoveda: 'Ukazuje se, když jsou vypsané termíny.' }),
    },
  },
  rezervace_bez_terminu: {
    nazev: 'Když nejsou vypsané termíny',
    pole: {
      nadpis: nadpis({ povinne: true }),
      text: text({ max: ODSTAVEC, povinne: true }),
      text_voucher: text({ popisek: 'Text pro držitele voucheru', max: ODSTAVEC, povinne: true }),
      tlacitko: { typ: 'radek', popisek: 'Nápis na tlačítku', max: 40, povinne: true },
    },
  },
  rezervace_dole: {
    nazev: 'Text pod formulářem',
    pole: { text: text({ max: ODSTAVEC }) },
  },
  poukaz_uvod: {
    nazev: 'Nadpis a úvod',
    pole: {
      nadpis: nadpis({ povinne: true }),
      text: text({ popisek: 'Úvodní text', max: 2000, udaje: false }),
    },
  },
  poukaz_bez_nabidky: {
    nazev: 'Když se poukazy neprodávají',
    popis: 'Ukáže se místo formuláře, když v Nabídce není nic, co jde koupit jako poukaz.',
    pole: {
      text: text({ max: ODSTAVEC, udaje: false, povinne: true }),
      tlacitko: tlacitko('Nápis na tlačítku do kontaktů'),
    },
  },
};

/** Která sekce se společnými texty patří ke které sekci kurzu. */
export const SPOLECNE_SEKCE = {
  kurz_pozadavky: 'spolecne_pozadavky',
  kurz_terminy: 'spolecne_terminy',
  kurz_fotky: 'spolecne_fotky',
  kurz_prihlaseni: 'spolecne_prihlaseni',
};

export const MAX_SEKCI = 40;

/** Text, který stránka ukazuje ve vyhledávači a při sdílení. */
export const POLE_STRANKY = {
  titulek: {
    typ: 'radek', popisek: 'Titulek pro vyhledávače', max: 120, povinne: true,
    napoveda: 'Název záložky v prohlížeči a modrý nadpis na Googlu.',
  },
  popis: {
    typ: 'radek', popisek: 'Popis pro vyhledávače', max: 300, povinne: true,
    napoveda: 'Jedna až dvě věty pod nadpisem na Googlu.',
  },
};

const VOLNE_SEKCE = ['text', 'text_fotka', 'kroky', 'seznam', 'fotky', 'otazky', 'upozorneni', 'vyzva'];

export const SPOLECNE_TEXTY = 'kurzy-spolecne';

/**
 * Upravitelné stránky. `pevna` znamená, že se mění jen texty: sekce se
 * nepřidávají, neskrývají ani nepřesouvají. `limity` říká, čí limity se
 * vkládají do textu jako údaje z Nabídky. Bez `adresy` nemá stránka vlastní
 * místo na webu.
 */
export const STRANKY = {
  tandem: {
    nazev: 'Tandem',
    adresa: '/tandemovy-seskok',
    popis: 'Jak tandem probíhá, pro koho je a kolik stojí.',
    limity: 'tandem',
    sekce: ['uvod', ...VOLNE_SEKCE, 'cenik', 'terminy'],
    nahledy: { '': 'Stránka' },
  },
  'tandem-rezervace': {
    nazev: 'Rezervace tandemu',
    adresa: '/tandem',
    popis: 'Texty kolem rezervačního formuláře.',
    limity: 'tandem',
    pevna: true,
    sekce: ['rezervace_uvod', 'rezervace_bez_terminu', 'rezervace_dole'],
    nahledy: { '': 'Běžně', voucher: 'S voucherem', 'bez-terminu': 'Bez termínů' },
  },
  kurzy: {
    nazev: 'Přehled kurzů',
    adresa: '/kurzy',
    popis: 'Úvod a karty všech zveřejněných kurzů.',
    limity: 'kurzy',
    sekce: ['kurzy_uvod', ...VOLNE_SEKCE, 'kurzy_karty'],
    nahledy: { '': 'Běžně', 'bez-kurzu': 'Bez zveřejněných kurzů' },
  },
  poukaz: {
    nazev: 'Dárkový poukaz',
    adresa: '/darkovy-poukaz',
    popis: 'Texty kolem objednávky poukazu.',
    pevna: true,
    sekce: ['poukaz_uvod', 'poukaz_bez_nabidky'],
    nahledy: { '': 'Běžně', 'bez-nabidky': 'Když se poukazy neprodávají' },
  },
  [SPOLECNE_TEXTY]: {
    nazev: 'Společné texty kurzů',
    popis: 'Nadpisy, tlačítka a texty formulářů, které se opakují na stránce každého kurzu.',
    limity: 'kazdy-kurz',
    pevna: true,
    sekce: Object.values(SPOLECNE_SEKCE),
    nahledy: { '': 'Jak je teď', 'bez-terminu': 'Bez termínů' },
    pole_stranky: {},
  },
};

/** Společný popis stránky jednoho kurzu, klíč má podle id (katalog.js). */
export const STRANKA_KURZU = {
  limity: 'kurz',
  sekce: ['kurz_uvod', ...VOLNE_SEKCE, 'kurz_pozadavky', 'kurz_terminy', 'kurz_fotky', 'kurz_prihlaseni'],
  nahledy: { '': 'Jak je teď', 'bez-terminu': 'Bez termínů' },
  pole_stranky: {
    titulek: {
      ...POLE_STRANKY.titulek, max: 200, povinne: false,
      napoveda: 'Název záložky v prohlížeči a modrý nadpis na Googlu. Prázdné pole ukáže název kurzu.',
    },
    popis: {
      ...POLE_STRANKY.popis, max: 400, povinne: false,
      napoveda: 'Jedna až dvě věty pod nadpisem na Googlu. Prázdné pole ukáže krátký popis z Nabídky.',
    },
  },
};

/** Fotky, se kterými web přišel. Nahrané jsou v tabulce `soubory`. */
export const VESTAVENE_FOTKY = {
  'tandem-v-oblacich': { url: '/assets/img/tandem-v-oblacich.webp', sirka: 1600, vyska: 640 },
};

/** Nabídka adres v administraci, ať se nemusí opisovat z prohlížeče. */
export const ODKAZY = {
  '/tandem': 'Rezervace tandemu',
  '/tandemovy-seskok': 'Tandem',
  '/kurzy': 'Kurzy',
  '/darkovy-poukaz': 'Dárkový poukaz',
  '/kalendar': 'Kalendář termínů',
  '/galerie': 'Fotogalerie',
  '/o-nas': 'O nás',
  '/caste-dotazy': 'Časté dotazy',
  '/kontakt': 'Kontakt',
};
