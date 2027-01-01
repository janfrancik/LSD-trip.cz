// src/web/cena.js
//
// Jak se na webu píše cena, když na položku zrovna platí akce.

import { datum as formatujDatum } from '../cas.js';
import { koruny } from '../castka.js';
import { escHtml } from './layout.js';

/** Cena jako HTML, při akci s přeškrtnutou běžnou cenou. */
export function cenaHtml(polozka, naDotaz = 'na dotaz') {
  if (polozka.cena_na_dotaz || polozka.cena_hal == null) return escHtml(naDotaz);
  const bezna = polozka.akce?.bezna_hal;
  return `${bezna ? `<s class="cena-bezna" title="Běžná cena">${escHtml(koruny(bezna))}</s> ` : ''}${
    escHtml(koruny(polozka.cena_hal))}`;
}

/** „od 4 900 Kč“, nebo prázdný text, když cenu nemá nic. */
export function nejnizsiCena(polozky) {
  const ceny = polozky.filter((p) => !p.cena_na_dotaz && p.cena_hal != null).map((p) => p.cena_hal);
  return ceny.length ? `od ${koruny(Math.min(...ceny))}` : '';
}

/** Jen když se v posledních 30 dnech prodávalo levněji, než kolik je přeškrtnuté. */
export function vetaNejnizsi(akce) {
  return akce.nejnizsi_hal
    ? `Nejnižší cena za posledních 30 dní před akcí: ${koruny(akce.nejnizsi_hal)}.`
    : '';
}

/** Věta pod cenu: do kdy akce platí a co je navíc. */
export function vetaAkce(akce) {
  if (!akce) return '';
  return [
    `${akce.nazev} do ${formatujDatum(akce.plati_do)}.`,
    akce.darek && `K nákupu navíc ${akce.darek}.`,
    vetaNejnizsi(akce),
  ].filter(Boolean).join(' ');
}

export function poznamkaAkce(akce) {
  return akce ? `<span class="cena-akce">${escHtml(vetaAkce(akce))}</span>` : '';
}
