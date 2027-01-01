// src/stranky/vychozi.js
//
// Podoba stránek, dokud je nikdo neupravil: přesně to, co na webu bylo, než
// šly texty měnit v administraci. V historii je to „Původní podoba“.

import { hodnota } from '../nastaveni.js';
import { nactiKurzProEditor } from '../kurzy.js';
import { idKurzu } from './katalog.js';
import { SEKCE, SPOLECNE_TEXTY } from './registr.js';

const sekce = (id, typ, data) => ({ id, typ, skryta: false, data });

const KROKY_TANDEMU = [
  {
    nadpis: 'Příjezd a papíry',
    text: 'Na letišti se ohlásíš u rezervací, podepíšeš prohlášení a dozvíš se čas svého startu.',
  },
  {
    nadpis: 'Instruktáž',
    text: 'Patnáct minut s instruktorem: poloha těla, výskok, otevření padáku, přistání.',
  },
  {
    nadpis: 'Postroj a nástup',
    text: 'Oblečeme ti postroj, zkontrolujeme upnutí a nasedáš do letadla. Výstup na 4 000 m trvá cca 15 minut.',
  },
  {
    nadpis: 'Volný pád',
    text: 'Padesát sekund, 200 km/h. Pak instruktor otevře padák a přijde ticho.',
  },
  {
    nadpis: 'Přistání a video',
    text: 'Pět minut plachtění nad Vysočinou, měkké přistání na nohy a předání videa.',
  },
];

const VYCHOZI = {
  tandem: async () => ({
    titulek: 'Tandemový seskok — LSD',
    popis: 'Jak probíhá tandemový seskok z 4 000 metrů, kdo může skákat a kolik stojí. Letiště Jihlava — Henčov.',
    sekce: [
      sekce('uvod', 'uvod', {
        fotka: {
          vestavena: 'tandem-v-oblacich',
          alt: 'Tandemová dvojice ve volném pádu nad mraky, instruktor má rozpažené ruce',
        },
        nadtitulek: 'Pro každého od {nejnižší věk} let',
        nadpis: 'Tandemový seskok',
        podtitul: '',
      }),
      sekce('uvodni-text', 'text', {
        nadpis: '',
        text: 'Nejžádanější letecká aktivita v Čechách. Vyskočíš z 4 000 metrů připoutaný k instruktorovi, padesát sekund volného pádu, pak pět minut ticha pod padákem. Žádná zkušenost, žádný trénink — jen podpis a odvaha.',
        velikost: 'velka',
      }),
      sekce('podminky', 'text', {
        nadpis: '',
        text: 'Na letišti jsi cca 2–3 hodiny: instruktáž, oblečení postroje, nástup do letadla, seskok a předání videa. Skákat můžeš od {nejnižší věk} let a do {nejvyšší hmotnost} kg, do {souhlas rodičů do} let s písemným souhlasem obou rodičů. Od {příplatek od} kg se připlácí.',
        velikost: 'bezna',
      }),
      sekce('prubeh', 'kroky', { nadpis: 'Jak to proběhne', kroky: KROKY_TANDEMU }),
      sekce('cenik', 'cenik', {
        nadpis: 'Varianty a ceny',
        dalsi: [{
          nazev: 'Skupina 5+ osob',
          hodnota: '−10 %',
          poznamka: 'Firemní akce a oslavy, vlastní blok na letišti. Slevu domluvíme telefonem.',
        }],
        tlacitko_termin: 'Vybrat termín',
        tlacitko_darek: 'Koupit jako dárek',
      }),
    ],
  }),

  'tandem-rezervace': async () => {
    // Úvodní text se dřív měnil v Nastavení, upravená věta se nesmí ztratit.
    const uvod = await hodnota('web.tandem_uvod');
    return {
      titulek: 'Rezervace tandemového seskoku — LSD',
      popis: uvod || 'Rezervace tandemového seskoku.',
      sekce: [
        sekce('uvod', 'rezervace_uvod', {
          nadpis: 'Vyber si termín', nadpis_voucher: 'Rezervuj si termín', text: uvod,
        }),
        sekce('bez-terminu', 'rezervace_bez_terminu', {
          nadpis: 'Termíny právě chystáme',
          text: 'Nech nám kontakt a ozveme se, jakmile budou vypsané. Nebo rovnou [kup poukaz](/darkovy-poukaz) a termín si vybereš později.',
          text_voucher: 'Nech nám kontakt a ozveme se, jakmile budou vypsané. Do zprávy napiš i kód svého voucheru.',
          tlacitko: 'Dejte mi vědět',
        }),
        sekce('dole', 'rezervace_dole', {
          text: 'Nevíš, co čekat? [Jak tandem probíhá](/tandemovy-seskok). Chceš ho věnovat? [Kup dárkový poukaz](/darkovy-poukaz).',
        }),
      ],
    };
  },

  kurzy: async () => {
    // Nadpis a úvod se dřív měnily v Nastavení, upravené texty se nesmí ztratit.
    const [nadpis, uvod] = await Promise.all([hodnota('web.kurzy_nadpis'), hodnota('web.kurzy_uvod')]);
    return {
      titulek: `${nadpis} — LSD`,
      popis: uvod || nadpis,
      sekce: [
        sekce('uvod', 'kurzy_uvod', { fotka: null, nadtitulek: 'Vlastní licence', nadpis, text: uvod }),
        sekce('karty', 'kurzy_karty', {
          nadpis: '',
          bez_nadpis: 'Kurzy právě chystáme',
          bez_text: 'Napiš nám a ozveme se, jakmile budou vypsané.',
          bez_tlacitko: 'Napsat nám',
        }),
      ],
    };
  },

  poukaz: async () => {
    // Úvod se dřív měnil v Nastavení, upravená věta se nesmí ztratit.
    const uvod = await hodnota('web.poukaz_uvod');
    return {
      titulek: 'Kup seskok pro sebe nebo jako dárek — LSD',
      popis: uvod || 'Dárkový poukaz na tandemový seskok nebo kurz.',
      sekce: [
        sekce('uvod', 'poukaz_uvod', { nadpis: 'Kup seskok pro sebe nebo jako dárek', text: uvod }),
        sekce('bez-nabidky', 'poukaz_bez_nabidky', {
          text: 'Poukazy teď přes web neprodáváme. Napiš nám a domluvíme se.',
          tlacitko: 'Napsat nám',
        }),
      ],
    };
  },

  [SPOLECNE_TEXTY]: async () => ({
    sekce: [
      sekce('pozadavky', 'spolecne_pozadavky', { nadpis: 'Co potřebuješ' }),
      sekce('terminy', 'spolecne_terminy', {
        nadpis: 'Nejbližší termíny',
        text: 'Po odeslání přihlášky ti místo hned podržíme.',
        bez_nadpis: 'Termíny',
        bez_text: 'Termín zatím vypsaný není. Napiš nám a domluvíme ho podle tebe.',
      }),
      sekce('fotky', 'spolecne_fotky', { nadpis: 'Fotky z kurzu' }),
      sekce('prihlaseni', 'spolecne_prihlaseni', {
        nadpis: 'Cena a přihlášení',
        tlacitko_koupit: 'Koupit kurz',
        text_koupit: 'Kurz koupíš pro sebe i jako dárek. Dostaneš poukaz a termín si vybereš později.',
        tlacitko_prihlaska: 'Přihlásit se',
        tlacitko_zajem: 'Mám zájem',
        tlacitko_dotaz: 'Nejdřív se zeptat',
        dotaz_nadpis: 'Nebo se jen zeptej',
        dotaz_nadpis_bez: 'Mám zájem o kurz',
        dotaz_text: 'Poptávka je nezávazná. Ozveme se ti s volnými místy, potvrzením termínu i cenou.',
      }),
    ],
  }),
};

/** Prázdné pole na stránce kurzu znamená text ze Společných textů. */
const prazdneTexty = (typ) => Object.fromEntries(
  Object.entries(SEKCE[typ].pole).filter(([, pole]) => pole.spolecne).map(([jmeno]) => [jmeno, ''])
);

/** Texty, které se dřív psaly na kartu kurzu v Nabídce. */
function vychoziKurz(kurz) {
  return {
    titulek: kurz.seo_title ?? '',
    popis: kurz.seo_description ?? '',
    sekce: [
      sekce('uvod', 'kurz_uvod', { fotka: null, nadtitulek: '', nadpis: '', podtitul: kurz.podtitul ?? '' }),
      kurz.perex && sekce('uvodni-text', 'text', { nadpis: '', text: kurz.perex, velikost: 'velka' }),
      kurz.popis && sekce('popis', 'text', { nadpis: '', text: kurz.popis, velikost: 'bezna' }),
      kurz.co_je_v_cene
        && sekce('v-cene', 'text', { nadpis: 'Co je v ceně', text: kurz.co_je_v_cene, velikost: 'bezna' }),
      kurz.kroky.length > 0 && sekce('prubeh', 'kroky', {
        nadpis: 'Jak kurz probíhá',
        kroky: kurz.kroky.map((k) => ({ nadpis: k.nadpis, text: k.text ?? '' })),
      }),
      sekce('pozadavky', 'kurz_pozadavky', {
        ...prazdneTexty('kurz_pozadavky'), polozky: kurz.checklist.map((text) => ({ text })),
      }),
      sekce('terminy', 'kurz_terminy', { ...prazdneTexty('kurz_terminy'), pocet: '8' }),
      sekce('fotky', 'kurz_fotky', prazdneTexty('kurz_fotky')),
      sekce('prihlaseni', 'kurz_prihlaseni', prazdneTexty('kurz_prihlaseni')),
    ].filter(Boolean),
  };
}

export async function vychoziObsah(klic, kurz) {
  const id = idKurzu(klic);
  return id ? vychoziKurz(kurz ?? await nactiKurzProEditor(id)) : VYCHOZI[klic]();
}
