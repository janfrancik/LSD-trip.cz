// src/stranky/udaje.js
//
// Údaje z Nabídky a Nastavení v textech stránek. V textu je {nejnižší věk},
// na webu číslo. Limit se tak mění na jednom místě a stránka ho neopakuje.

import { nactiVerejneKurzy, nactiKurzProEditor } from '../kurzy.js';
import { nactiNastaveni } from '../nastaveni.js';

export const UDAJE = {
  'nejnižší věk': { popisek: 'Nejnižší věk (roky)' },
  'nejvyšší hmotnost': { popisek: 'Nejvyšší hmotnost (kg)' },
  'souhlas rodičů do': { popisek: 'Do kolika let je potřeba souhlas rodičů' },
  'příplatek od': { popisek: 'Od kolika kg se připlácí', jenTandem: true },
};

const ZNACKA = /\{([^{}\n]{1,40})\}/g;

/** Limity se liší podle varianty, na stránce platí ten nejmírnější. */
function zeVsech(varianty, klic, vyber) {
  const hodnoty = varianty.map((v) => v.pozadavky[klic]);
  return hodnoty.length && hodnoty.every(Boolean) ? vyber(...hodnoty) : null;
}

/** Hodnoty údajů podle produktů, o kterých stránka je. */
export async function nactiUdaje(produkty, { tandem = false } = {}) {
  const nastaveni = tandem ? await nactiNastaveni() : null;
  return {
    'nejnižší věk': zeVsech(produkty, 'min_vek', Math.min),
    'nejvyšší hmotnost': zeVsech(produkty, 'max_vaha_kg', Math.max),
    'souhlas rodičů do': zeVsech(produkty, 'souhlas_zastupce_do_let', Math.max),
    'příplatek od': nastaveni?.['tandem.priplatek_od_kc'] > 0 ? nastaveni['tandem.priplatek_od_kg'] : null,
  };
}

const PRODUKTY_STRANKY = {
  tandem: () => nactiVerejneKurzy('tandem'),
  kurzy: () => nactiVerejneKurzy('kurz'),
  kurz: async ({ kurz }) => [await nactiKurzProEditor(kurz.id)],
};

/** Údaje, které se dají na stránce vložit do textu, i s dnešní hodnotou. */
export async function nabidkaUdaju(stranka) {
  if (!stranka.limity) return [];
  const tandem = stranka.limity === 'tandem';
  const hodnoty = stranka.limity === 'kazdy-kurz'
    ? Object.fromEntries(Object.keys(UDAJE).map((jmeno) => [jmeno, 'podle kurzu']))
    : await nactiUdaje(await PRODUKTY_STRANKY[stranka.limity](stranka), { tandem });
  return Object.entries(UDAJE)
    .filter(([, u]) => tandem || !u.jenTandem)
    .map(([jmeno, u]) => ({ jmeno, popisek: u.popisek, hodnota: hodnoty[jmeno] }));
}

export function neznameUdaje(text) {
  return [...String(text).matchAll(ZNACKA)].map((m) => m[1]).filter((jmeno) => !Object.hasOwn(UDAJE, jmeno));
}

/**
 * Doplní údaje do textu. Věta s údajem, který v Nabídce chybí, se vynechá:
 * „Skákat můžeš od let“ by bylo horší než nic.
 */
export function doplnUdaje(text, udaje) {
  return String(text ?? '')
    .split('\n')
    .map((radek) => radek
      .split(/(?<=[.!?])\s+/)
      .filter((veta) => [...veta.matchAll(ZNACKA)].every((m) => udaje[m[1]] != null))
      .map((veta) => veta.replace(ZNACKA, (_, jmeno) => udaje[jmeno]))
      .join(' '))
    .join('\n');
}
