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
// `udaje: true` dovoluje v textu údaje z Nabídky, třeba {nejnižší věk}.

const RADEK = 120;
const ODSTAVEC = 600;
const TEXT = 4000;

const nadpis = (dalsi = {}) => ({ typ: 'radek', popisek: 'Nadpis', max: RADEK, ...dalsi });
const text = (dalsi = {}) => ({ typ: 'text', popisek: 'Text', max: TEXT, udaje: true, ...dalsi });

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
          nadpis: nadpis({ popisek: 'Název kroku', povinne: true }),
          text: text({ popisek: 'Popis', max: ODSTAVEC }),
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
        pole: { text: { typ: 'radek', popisek: 'Text', max: 300, povinne: true, udaje: true } },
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

  // Texty stránky, jejíž rozvržení je pevné (formulář rezervace).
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

/**
 * Upravitelné stránky. `pevna` znamená, že se mění jen texty: sekce se
 * nepřidávají, neskrývají ani nepřesouvají.
 */
export const STRANKY = {
  tandem: {
    nazev: 'Tandem',
    adresa: '/tandemovy-seskok',
    popis: 'Jak tandem probíhá, pro koho je a kolik stojí.',
    sekce: ['uvod', 'text', 'text_fotka', 'kroky', 'seznam', 'fotky', 'otazky', 'upozorneni', 'vyzva', 'cenik', 'terminy'],
    nahledy: { '': 'Stránka' },
  },
  'tandem-rezervace': {
    nazev: 'Rezervace tandemu',
    adresa: '/tandem',
    popis: 'Texty kolem rezervačního formuláře.',
    pevna: true,
    sekce: ['rezervace_uvod', 'rezervace_bez_terminu', 'rezervace_dole'],
    nahledy: { '': 'Běžně', voucher: 'S voucherem', 'bez-terminu': 'Bez termínů' },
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
