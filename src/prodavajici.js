// src/prodavajici.js
//
// Kdo co prodává. Kurzy spolek, tandemy Helitour s.r.o. Každý má vlastní údaje
// a účet v nastavení (klíče `<prodávající>.ico` atd.) a vlastní výchozí DPH.

import { nactiNastaveni } from './nastaveni.js';

export const PRODAVAJICI = {
  spolek: {
    dphKod: 'snizena12',
    podminky: {
      prihlaska: 'souhlasy.vop_text', poukaz: 'souhlasy.gdpr_poukaz_text', odkaz: 'souhlasy.vop_odkaz',
    },
  },
  helitour: {
    dphKod: 'zakladni21',
    podminky: {
      prihlaska: 'souhlasy.helitour_vop_text', poukaz: 'souhlasy.helitour_poukaz_text',
      odkaz: 'souhlasy.helitour_vop_odkaz',
    },
  },
};

export function vychoziProdavajici(typProduktu) {
  return typProduktu === 'tandem' ? 'helitour' : 'spolek';
}

/** Prodávající uložený u řádku, u záznamu bez něj podle typu produktu. */
export function prodavajiciZaznamu({ prodavajici, produkt_typ, typ }) {
  return prodavajici ?? vychoziProdavajici(produkt_typ ?? typ);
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
  };
}

/**
 * Podmínky, se kterými zákazník u prodávajícího souhlasí. `ulozit*` je znění
 * do záznamu: i s odkazem, aby bylo doložitelné, které podmínky to byly.
 */
export function podminkyProdavajiciho(nastaveni, klic) {
  const { podminky } = PRODAVAJICI[klic];
  const odkaz = String(nastaveni[podminky.odkaz] ?? '').trim();
  const sOdkazem = (text) => (odkaz ? `${text} (${odkaz})` : text);
  const prihlaska = nastaveni[podminky.prihlaska];
  const poukaz = nastaveni[podminky.poukaz];
  return {
    odkaz, prihlaska, poukaz,
    ulozitPrihlaska: sOdkazem(prihlaska), ulozitPoukaz: sOdkazem(poukaz),
  };
}

/** „Prodává Helitour s.r.o., IČO 03469981, Holečkova 789/49, 150 00 Praha 5.“ */
export async function vetaOProdavajicim(klic) {
  const p = await nactiProdavajiciho(klic);
  return `Prodává ${[p.nazev, p.ico && `IČO ${p.ico}`, p.sidlo].filter(Boolean).join(', ')}.`;
}
