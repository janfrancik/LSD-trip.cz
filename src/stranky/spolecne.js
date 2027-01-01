// src/stranky/spolecne.js
//
// Texty společné stránkám všech kurzů. Kurz má pole prázdné, dokud pro něj
// správce nenapíše vlastní znění.

import { SEKCE, SPOLECNE_SEKCE, SPOLECNE_TEXTY } from './registr.js';
import { nactiZverejneny } from './uloziste.js';

/** Společné texty podle typu sekce kurzu: { kurz_terminy: { nadpis, … } }. */
export function podleSekceKurzu(obsah) {
  return Object.fromEntries(Object.entries(SPOLECNE_SEKCE).map(([typKurzu, typ]) => [
    typKurzu, obsah.sekce.find((s) => s.typ === typ).data,
  ]));
}

export const nactiSpolecne = async () => podleSekceKurzu(await nactiZverejneny(SPOLECNE_TEXTY));

const spolecnaPole = (typ) => Object.entries(SEKCE[typ].pole).filter(([, pole]) => pole.spolecne).map(([jmeno]) => jmeno);

/** Data sekce kurzu, kde prázdná pole doplní společné texty. */
export function doplnSpolecne({ typ, data }, spolecne) {
  const doplnene = spolecnaPole(typ).map((jmeno) => [jmeno, data[jmeno] || spolecne[typ][jmeno]]);
  return { ...data, ...Object.fromEntries(doplnene) };
}

/** Popis typu sekce pro editor: u společných polí je vidět, co se ukáže místo prázdného. */
export function seSpolecnymiTexty(typ, spolecne) {
  const pole = Object.fromEntries(Object.entries(SEKCE[typ].pole).map(([jmeno, p]) => [
    jmeno, p.spolecne ? { ...p, zastupny: spolecne[typ][jmeno] } : p,
  ]));
  return { ...SEKCE[typ], pole };
}
