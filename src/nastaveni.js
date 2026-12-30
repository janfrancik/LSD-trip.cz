// src/nastaveni.js
//
// Nastavení aplikace: popis klíčů (typ, popisek, nápověda, výchozí hodnota) je
// v kódu, hodnoty v databázi. Administrace z registru vygeneruje formulář, takže
// majitelka nevidí klíč "rezervace.drzeni_hodin", ale pole "Jak dlouho držíme
// místo, než je platba zaplacená" s nápovědou.
//
// Tajemství (API klíče, hesla) v nastavení NEJSOU - patří do .env. V administraci
// se z nich ukazuje jen stav "nastaveno / nenastaveno".

import pool from './db.js';

export const SKUPINY = [
  { klic: 'spolek', nazev: 'Údaje spolku', popis: 'Prodává kurzy a poukazy na ně. Platby za ně chodí na tenhle účet.' },
  { klic: 'helitour', nazev: 'Údaje Helitour s.r.o.', popis: 'Prodává tandemy a poukazy na ně. Platby za ně chodí na tenhle účet.' },
  { klic: 'provoz', nazev: 'Provoz', popis: 'Sezóna, časy startů a kontaktní údaje.' },
  { klic: 'rezervace', nazev: 'Rezervace a platby', popis: 'Lhůty, držení místa a storno podmínky.' },
  { klic: 'tandem', nazev: 'Příplatky k tandemu', popis: 'Příplatek podle hmotnosti. Platí pro všechny varianty tandemu a dárkový poukaz ho nekryje.' },
  { klic: 'poukazy', nazev: 'Dárkové poukazy', popis: 'Platnost a texty poukazů.' },
  { klic: 'emaily', nazev: 'E-maily', popis: 'Kdy se rozesílají připomínky a jaké jsou výchozí texty.' },
  { klic: 'web', nazev: 'Texty na webu', popis: 'Nadpisy a úvodní odstavce stránek, které nejsou obsahem kurzu.' },
  {
    klic: 'souhlasy', nazev: 'Souhlasy v přihlášce',
    popis: 'Texty, které člověk zaškrtává při přihlášení. Ukládají se k přihlášce v tom znění, jaké tam bylo v ten den.',
  },
];

// typ: text | textarea | cislo | bool | datum | email | telefon
export const REGISTR = {
  'spolek.nazev': {
    skupina: 'spolek', typ: 'text', popisek: 'Název spolku',
    vychozi: 'Letecká společnost dobrodruhů z.s.', povinne: true, max: 160,
  },
  'spolek.ico': {
    skupina: 'spolek', typ: 'text', popisek: 'IČO', vychozi: '', max: 20,
    napoveda: 'Osm číslic bez mezer.',
  },
  'spolek.dic': {
    skupina: 'spolek', typ: 'text', popisek: 'DIČ', vychozi: '', max: 20,
    napoveda: 'Například CZ12345678. Nechte prázdné, pokud spolek není plátce DPH.',
  },
  'spolek.platce_dph': {
    skupina: 'spolek', typ: 'bool', popisek: 'Spolek je plátce DPH', vychozi: 'true',
    napoveda: 'Ovlivní podobu nově vystavených dokladů. Už vystavené doklady se nemění.',
  },
  'spolek.ulice': { skupina: 'spolek', typ: 'text', popisek: 'Ulice a číslo', vychozi: 'Holečkova 789/49', max: 160 },
  'spolek.mesto': { skupina: 'spolek', typ: 'text', popisek: 'Město', vychozi: 'Praha 5', max: 100 },
  'spolek.psc': { skupina: 'spolek', typ: 'text', popisek: 'PSČ', vychozi: '150 00', max: 20 },
  'spolek.zapis': {
    skupina: 'spolek', typ: 'text', popisek: 'Zápis ve spolkovém registru', vychozi: '', max: 200,
    napoveda: 'Text, který má být na faktuře, například „Spolek zapsaný u Městského soudu v Praze, sp. zn. L 1234“.',
  },
  'spolek.bankovni_ucet': {
    skupina: 'spolek', typ: 'text', popisek: 'Bankovní účet', vychozi: '', max: 40,
    napoveda: 'Ve formátu 123456789/0800. Používá se pro QR platbu.',
  },
  'spolek.iban': {
    skupina: 'spolek', typ: 'text', popisek: 'IBAN', vychozi: '', max: 40,
    napoveda: 'Potřebný pro QR platbu. Například CZ6508000000192000145399.',
  },

  'helitour.nazev': {
    skupina: 'helitour', typ: 'text', popisek: 'Název firmy',
    vychozi: 'Helitour s.r.o.', povinne: true, max: 160,
  },
  'helitour.ico': {
    skupina: 'helitour', typ: 'text', popisek: 'IČO', vychozi: '', max: 20,
    napoveda: 'Osm číslic bez mezer.',
  },
  'helitour.dic': {
    skupina: 'helitour', typ: 'text', popisek: 'DIČ', vychozi: '', max: 20,
    napoveda: 'Například CZ12345678. Nechte prázdné, pokud firma není plátce DPH.',
  },
  'helitour.platce_dph': {
    skupina: 'helitour', typ: 'bool', popisek: 'Firma je plátce DPH', vychozi: 'true',
    napoveda: 'Ovlivní podobu nově vystavených dokladů. Už vystavené doklady se nemění.',
  },
  'helitour.ulice': { skupina: 'helitour', typ: 'text', popisek: 'Ulice a číslo', vychozi: 'Holečkova 789/49', max: 160 },
  'helitour.mesto': { skupina: 'helitour', typ: 'text', popisek: 'Město', vychozi: 'Praha 5', max: 100 },
  'helitour.psc': { skupina: 'helitour', typ: 'text', popisek: 'PSČ', vychozi: '150 00', max: 20 },
  'helitour.zapis': {
    skupina: 'helitour', typ: 'text', popisek: 'Zápis v obchodním rejstříku', vychozi: '', max: 200,
    napoveda: 'Text, který má být na faktuře, například „Společnost zapsaná u Městského soudu v Praze, sp. zn. C 1234“.',
  },
  'helitour.bankovni_ucet': {
    skupina: 'helitour', typ: 'text', popisek: 'Bankovní účet', vychozi: '', max: 40,
    napoveda: 'Ve formátu 123456789/0800. Používá se pro QR platbu.',
  },
  'helitour.iban': {
    skupina: 'helitour', typ: 'text', popisek: 'IBAN', vychozi: '', max: 40,
    napoveda: 'Potřebný pro QR platbu. Například CZ6508000000192000145399.',
  },

  'provoz.telefon': { skupina: 'provoz', typ: 'telefon', popisek: 'Telefon pro rezervace', vychozi: '+420 777 310 959' },
  'provoz.email': {
    skupina: 'provoz', typ: 'email', popisek: 'Kontaktní e-mail', vychozi: '',
    napoveda: 'Adresa, která se ukazuje na webu a v e-mailech. Doplň v nastavení — v kódu záměrně žádná doména není.',
  },
  'provoz.letiste': { skupina: 'provoz', typ: 'text', popisek: 'Letiště', vychozi: 'Letiště Jihlava — Henčov', max: 160 },
  'provoz.sezona_od': {
    skupina: 'provoz', typ: 'text', popisek: 'Začátek sezóny', vychozi: 'duben', max: 40,
    napoveda: 'Zobrazuje se na webu, například „duben“.',
  },
  'provoz.sezona_do': { skupina: 'provoz', typ: 'text', popisek: 'Konec sezóny', vychozi: 'říjen', max: 40 },
  'provoz.casy_startu': {
    skupina: 'provoz', typ: 'text', popisek: 'Časy startů', vychozi: 'Starty dle počasí od 8:30', max: 160,
  },

  'rezervace.drzeni_hodin': {
    skupina: 'rezervace', typ: 'cislo', popisek: 'Jak dlouho držíme místo bez zaplacení (hodin)',
    vychozi: '48', min: 1, max: 720,
    napoveda: 'Po vypršení se rezervace nezruší sama — objeví se na dashboardu v sekci „K prošetření“.',
  },
  'rezervace.splatnost_dni': {
    skupina: 'rezervace', typ: 'cislo', popisek: 'Lhůta splatnosti (dní)', vychozi: '7', min: 1, max: 90,
  },
  'rezervace.storno_podminky': {
    skupina: 'rezervace', typ: 'textarea', popisek: 'Storno podmínky', vychozi: '',
    napoveda: 'Text se ukazuje v rezervačním toku a připojuje k potvrzovacímu e-mailu.',
  },

  'poukazy.platnost_mesicu': {
    skupina: 'poukazy', typ: 'cislo', popisek: 'Platnost poukazu (měsíců)', vychozi: '12', min: 1, max: 60,
  },
  'poukazy.text_na_poukazu': {
    skupina: 'poukazy', typ: 'textarea', popisek: 'Text na poukazu', vychozi: '',
  },

  'emaily.pripominka_dni_predem': {
    skupina: 'emaily', typ: 'cislo', popisek: 'Připomínka termínu kolik dní předem', vychozi: '3', min: 1, max: 30,
  },
  'tandem.priplatek_od_kg': {
    skupina: 'tandem', typ: 'cislo', cele: true, popisek: 'Nižší příplatek od (kg včetně)', vychozi: '90', min: 20, max: 300,
  },
  'tandem.priplatek_od_kc': {
    skupina: 'tandem', typ: 'cislo', cele: true, popisek: 'Nižší příplatek (Kč)', vychozi: '500', min: 0, max: 100000,
    napoveda: 'Nula příplatek vypne.',
  },
  'tandem.priplatek_nad_kg': {
    skupina: 'tandem', typ: 'cislo', cele: true, popisek: 'Vyšší příplatek nad (kg)', vychozi: '100', min: 20, max: 300,
    napoveda: 'Přesně tahle hmotnost ještě platí nižší příplatek.',
  },
  'tandem.priplatek_nad_kc': {
    skupina: 'tandem', typ: 'cislo', cele: true, popisek: 'Vyšší příplatek (Kč)', vychozi: '1000', min: 0, max: 100000,
  },
  // Souhlasy u přihlášky. Text se ke každé přihlášce uloží tak, jak zněl
  // v ten den - podmínky se mění a platí ty, které měl člověk před očima.
  // Proto tady, ne v kódu: jinak by se po změně nedalo doložit, s čím kdo
  // souhlasil.
  'souhlasy.vop_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Souhlas s provozními podmínkami',
    vychozi: 'Souhlasím s provozními podmínkami spolku a beru na vědomí storno podmínky.',
    povinne: true,
  },
  'souhlasy.vop_odkaz': {
    skupina: 'souhlasy', typ: 'text', popisek: 'Odkaz na plné znění podmínek', vychozi: '', max: 255,
    napoveda: 'Nepovinné. Celá adresa včetně https://. U zaškrtnutí se pak ukáže odkaz „přečíst“.',
  },
  'souhlasy.helitour_vop_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Tandem: souhlas s podmínkami Helitour',
    vychozi: 'Souhlasím s obchodními podmínkami Helitour s.r.o. včetně podmínek storna.',
    povinne: true,
  },
  'souhlasy.helitour_poukaz_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Tandem: souhlas u nákupu poukazu',
    vychozi:
      'Souhlasím s obchodními podmínkami Helitour s.r.o. a se zpracováním osobních údajů ' +
      'pro vyřízení objednávky poukazu.',
    povinne: true,
  },
  'souhlasy.helitour_vop_odkaz': {
    skupina: 'souhlasy', typ: 'text', popisek: 'Tandem: odkaz na podmínky Helitour', max: 255,
    vychozi: '/assets/dokumenty/obchodni-podminky-helitour-2015-01.pdf',
    napoveda: 'Když se podmínky změní, vlož sem adresu nového dokumentu.',
  },
  'souhlasy.gdpr_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Souhlas se zpracováním osobních údajů',
    vychozi:
      'Souhlasím se zpracováním osobních údajů pro vyřízení přihlášky. ' +
      'Údaje nepředáváme nikomu dalšímu a na požádání je smažeme.',
    povinne: true,
  },
  'souhlasy.gdpr_poukaz_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Souhlas u nákupu poukazu',
    vychozi:
      'Souhlasím s podmínkami prodeje a se zpracováním osobních údajů pro vyřízení ' +
      'objednávky poukazu.',
    povinne: true,
  },
  'souhlasy.zdravi_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Zdravotní prohlášení',
    vychozi:
      'Prohlašuji, že jsem zdravotně způsobilý k parašutistickému výcviku a nejsem si ' +
      'vědom překážky, která by mi ve skoku bránila. Lékařskou prohlídku doložím na místě.',
    povinne: true,
  },

  'souhlasy.zdravi_tandem_text': {
    skupina: 'souhlasy', typ: 'textarea', popisek: 'Tandem: zdravotní prohlášení',
    vychozi:
      'Prohlašuji, že jsem zdravotně způsobilý k tandemovému seskoku. S epilepsií, nemocí ' +
      'srdce nebo cukrovkou se před seskokem poradím se svým lékařem.',
    povinne: true,
  },

  // Stránka /kurzy se renderuje na serveru. Nadpis ani úvodní text proto
  // nejsou v kódu - majitelka je mění tady, bez nasazení.
  'web.kurzy_nadpis': {
    skupina: 'web', typ: 'text', popisek: 'Nadpis stránky Kurzy', vychozi: 'Kurzy a výcvik',
    max: 120, povinne: true,
    napoveda: 'Velký nadpis nad výpisem kurzů na adrese /kurzy.',
  },
  'web.kurzy_uvod': {
    skupina: 'web', typ: 'textarea', popisek: 'Úvodní odstavec stránky Kurzy',
    vychozi:
      'Základní kurz trvá 48 hodin a obsahuje zákonem požadovanou výuku podle osnov ' +
      'Úřadu pro civilní letectví (V-PARA 1 a V-PARA 2) — u nás rozšířenou o praxi, ' +
      'kterou předpis nevyžaduje.',
    napoveda: 'Text pod nadpisem. Ukazuje se i jako popis stránky ve vyhledávačích.',
  },

  'web.poukaz_uvod': {
    skupina: 'web', typ: 'textarea', popisek: 'Úvodní odstavec stránky Dárkový poukaz',
    vychozi:
      'Vyber zážitek, napiš, pro koho je, a objednej. Po zaplacení ti pošleme odkaz ' +
      'na poukaz k vytištění. Termín si obdarovaný vybere sám.',
  },
  'web.tandem_uvod': {
    skupina: 'web', typ: 'textarea', popisek: 'Úvodní odstavec rezervace tandemu',
    vychozi: 'Vyber den a variantu, vyplň účastníky a máš hotovo. Místo ti hned podržíme.',
  },

  'web.email': {
    skupina: 'web', typ: 'email', popisek: 'E-mail na stránce Kontakt', vychozi: '',
    napoveda: 'Vidí ho návštěvníci webu. Kam chodí upozornění na nové poptávky, se nastavuje zvlášť v části Provoz.',
  },
  'web.dotaz_vyzva': {
    skupina: 'web', typ: 'text', popisek: 'Bublina s dotazem', vychozi: 'Napište nám dotaz',
    max: 40, povinne: true,
    napoveda: 'Tlačítko vpravo dole na každé stránce webu, po kliknutí se otevře krátký formulář.',
  },
  'web.odpoved_do_hodin': {
    skupina: 'web', typ: 'cislo', cele: true, popisek: 'Do kolika hodin odpovídáme na dotazy', vychozi: '24',
    min: 1, max: 720,
    napoveda: 'Ukazuje se v bublině s dotazem a po odeslání zprávy.',
  },

  'emaily.podpis': {
    skupina: 'emaily', typ: 'textarea', popisek: 'Podpis pod e-maily',
    vychozi: 'Letecká společnost dobrodruhů z.s.',
  },
};

// Krátká cache, aby se nastavení nečetlo při každém požadavku.
let cache = null;
let cacheDo = 0;
const CACHE_MS = 30 * 1000;

export function zapomenCache() {
  cache = null;
  cacheDo = 0;
}

function prevedTyp(klic, hodnota) {
  const popis = REGISTR[klic];
  if (!popis) return hodnota;
  if (hodnota == null) hodnota = popis.vychozi;
  switch (popis.typ) {
    case 'cislo': {
      const c = Number(hodnota);
      return Number.isFinite(c) ? c : Number(popis.vychozi);
    }
    case 'bool':
      return hodnota === true || hodnota === 'true' || hodnota === '1';
    default:
      return hodnota ?? '';
  }
}

// Všechna nastavení jako objekt s typovanými hodnotami. Klíče, které v databázi
// nejsou, se doplní z výchozích hodnot registru.
export async function nactiNastaveni() {
  if (cache && Date.now() < cacheDo) return cache;

  const [rows] = await pool.query('SELECT klic, hodnota FROM nastaveni');
  const zDb = Object.fromEntries(rows.map((r) => [r.klic, r.hodnota]));

  const vysledek = {};
  for (const klic of Object.keys(REGISTR)) {
    vysledek[klic] = prevedTyp(klic, zDb[klic] ?? null);
  }

  cache = vysledek;
  cacheDo = Date.now() + CACHE_MS;
  return vysledek;
}

export async function hodnota(klic) {
  const vse = await nactiNastaveni();
  return vse[klic];
}

// Uloží jen známé klíče. Neznámý klíč je chyba v kódu, ne v datech - zahazujeme
// ho tiše, aby se do databáze nedostal balast z podvrženého požadavku.
export async function ulozNastaveni(zmeny, uzivatelId = null) {
  const ulozene = {};
  for (const [klic, hodnotaVstup] of Object.entries(zmeny)) {
    if (!REGISTR[klic]) continue;
    const text =
      REGISTR[klic].typ === 'bool'
        ? hodnotaVstup === true || hodnotaVstup === 'true' || hodnotaVstup === '1'
          ? 'true'
          : 'false'
        : hodnotaVstup == null
          ? null
          : String(hodnotaVstup);

    await pool.query(
      `INSERT INTO nastaveni (klic, hodnota, upravil_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE hodnota = VALUES(hodnota), upravil_id = VALUES(upravil_id)`,
      [klic, text, uzivatelId]
    );
    ulozene[klic] = text;
  }
  zapomenCache();
  return ulozene;
}

// Popis registru pro administraci: skupiny, popisky, nápovědy a aktuální hodnoty.
export async function registrProKlienta() {
  const hodnoty = await nactiNastaveni();
  return {
    skupiny: SKUPINY,
    polozky: Object.entries(REGISTR).map(([klic, popis]) => ({
      klic,
      ...popis,
      hodnota: hodnoty[klic],
    })),
  };
}

/** „do 24 hodin“ - lhůta odpovědi slíbená v bublině i po odeslání zprávy. */
export async function lhutaOdpovedi() {
  const hodin = await hodnota('web.odpoved_do_hodin');
  return `do ${hodin} ${hodin === 1 ? 'hodiny' : 'hodin'}`;
}
