// src/vouchery-csv.js
//
// Čtení souboru s kódy od prodejce. Slevomat posílá jeden kód na řádek,
// v uvozovkách a bez hlavičky. Soubor s víc sloupci se odmítne: hádat, ve
// kterém je kód, by znamenalo založit vouchery, které neexistují.

import { chybaSpatnyVstup } from './chyby.js';
import { prectiKod } from './poukazy.js';

export const MAX_KODU = 10000;
const TVAR_KODU = /^[A-Z0-9][A-Z0-9 -]{4,38}[A-Z0-9]$/;
const VYPSANYCH_RADKU = 5;

function chybaSouboru(zprava) {
  return chybaSpatnyVstup(zprava, { soubor: zprava });
}

/** Buňky jednoho řádku. Oddělovač je středník, čárka nebo tabulátor. */
function bunky(radek) {
  const nalezene = [];
  let bunka = '';
  let vUvozovkach = false;
  for (let i = 0; i < radek.length; i += 1) {
    const znak = radek[i];
    if (vUvozovkach) {
      if (znak !== '"') bunka += znak;
      else if (radek[i + 1] === '"') { bunka += '"'; i += 1; }
      else vUvozovkach = false;
    } else if (znak === '"') vUvozovkach = true;
    else if (/[;,\t]/.test(znak)) { nalezene.push(bunka.trim()); bunka = ''; }
    else bunka += znak;
  }
  nalezene.push(bunka.trim());
  while (nalezene.length > 1 && nalezene.at(-1) === '') nalezene.pop();
  return nalezene;
}

/**
 * @returns {{ kody: string[], opakovane: number, ruznaDelka: boolean }}
 *   kódy bez opakování, v pořadí ze souboru
 */
export function prectiKody(obsah) {
  const kody = new Set();
  const vadne = [];
  let radku = 0;

  for (const [index, radek] of obsah.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).entries()) {
    const hodnoty = bunky(radek);
    if (hodnoty.length === 1 && hodnoty[0] === '') continue;
    if (hodnoty.length > 1) {
      throw chybaSouboru(`Soubor má na řádku ${index + 1} víc sloupců. Zatím umíme jen soubor, ` +
        'kde je na každém řádku jeden kód. Pošli ho správci, ať import doplní.');
    }
    radku += 1;
    if (radku > MAX_KODU) throw chybaSouboru(`V jednom souboru může být nejvýš ${MAX_KODU} kódů. Rozděl ho.`);
    const text = hodnoty[0].toUpperCase();
    if (TVAR_KODU.test(text)) kody.add(prectiKod(text));
    else vadne.push(index + 1);
  }

  if (vadne.length) {
    const vypis = vadne.slice(0, VYPSANYCH_RADKU).join(', ') + (vadne.length > VYPSANYCH_RADKU ? ' a další' : '');
    throw chybaSouboru(`Na těchto řádcích není kód voucheru: ${vypis}. Oprav soubor a nahraj ho znovu, nic se nezaložilo.`);
  }
  if (!kody.size) throw chybaSouboru('V souboru není žádný kód.');

  const seznam = [...kody];
  return {
    kody: seznam,
    opakovane: radku - seznam.length,
    ruznaDelka: new Set(seznam.map((k) => k.length)).size > 1,
  };
}
