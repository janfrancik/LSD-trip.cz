// src/stranky/vychozi.js
//
// Podoba stránek, dokud je nikdo neupravil: přesně to, co na webu bylo, než
// šly texty měnit v administraci. V historii je to „Původní podoba“.

import { hodnota } from '../nastaveni.js';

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
};

export function vychoziObsah(klic) {
  return VYCHOZI[klic]();
}
