// src/prodavajici.js
//
// Kdo co prodává. Všechno na webu spolek. Helitour s.r.o. prodává jen přes
// Slevomat a zůstává u objednávek, které pod ním na webu vznikly dřív. Každý má
// vlastní údaje a účet v nastavení (klíče `<prodávající>.ico` atd.).

import { nactiNastaveni } from './nastaveni.js';

export const PRODAVAJICI = {
  spolek: { odkazPodminek: 'souhlasy.vop_odkaz' },
  helitour: { odkazPodminek: 'helitour.vop_odkaz' },
};

export const PRODAVAJICI_WEBU = 'spolek';

/** Prodávající uložený u přihlášky, poukazu nebo položky nabídky. */
export function prodavajiciZaznamu({ prodavajici }) {
  return prodavajici ?? PRODAVAJICI_WEBU;
}

export async function nactiProdavajiciho(klic) {
  if (!Object.hasOwn(PRODAVAJICI, klic)) throw new Error(`Neznámý prodávající: ${klic}`);
  const nastaveni = await nactiNastaveni();
  const udaj = (nazev) => String(nastaveni[`${klic}.${nazev}`] ?? '').trim();
  return {
    klic,
    nazev: udaj('nazev'),
    ico: udaj('ico'),
    sidlo: [udaj('ulice'), [udaj('psc'), udaj('mesto')].filter(Boolean).join(' ')]
      .filter(Boolean).join(', '),
    ucet: udaj('bankovni_ucet') || null,
    iban: udaj('iban').replace(/\s/g, '').toUpperCase() || null,
    odkazPodminek: String(nastaveni[PRODAVAJICI[klic].odkazPodminek] ?? '').trim(),
  };
}

/** Znění souhlasu do záznamu: i s odkazem, aby bylo doložitelné, s čím člověk souhlasil. */
export function souhlasKUlozeni(text, odkaz) {
  return odkaz ? `${text} (${odkaz})` : text;
}

/** „Prodává Letecká společnost dobrodruhů z.s., IČO 26561506, Holečkova 789/49, 150 00 Praha 5.“ */
export async function vetaOProdavajicim(klic) {
  const p = await nactiProdavajiciho(klic);
  return `Prodává ${[p.nazev, p.ico && `IČO ${p.ico}`, p.sidlo].filter(Boolean).join(', ')}.`;
}
