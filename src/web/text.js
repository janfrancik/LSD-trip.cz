// src/web/text.js
//
// Text z editoru stránek na HTML. Umí jen **tučně**, [odkaz](adresa), odrážky
// „- “ a odstavce oddělené prázdným řádkem, všechno ostatní se vypíše tak,
// jak to správce napsal.

import { ZNACKA_ODKAZU, povolenaAdresa } from '../stranky/odkazy.js';
import { escHtml } from './layout.js';

const ZNACKY = new RegExp(`\\*\\*([^*\\n]+)\\*\\*|${ZNACKA_ODKAZU.source}`, 'g');
const ODRAZKA = /^[-•]\s+/;

/** Jeden úsek textu bez odstavců, konce řádků zůstanou. */
export function radekHtml(text) {
  const zdroj = String(text ?? '');
  let html = '';
  let konec = 0;
  for (const nalez of zdroj.matchAll(ZNACKY)) {
    const [cele, tucne, napis, adresa] = nalez;
    html += escHtml(zdroj.slice(konec, nalez.index));
    if (tucne !== undefined) html += `<strong>${radekHtml(tucne)}</strong>`;
    else if (povolenaAdresa(adresa)) html += `<a href="${escHtml(adresa)}">${escHtml(napis)}</a>`;
    else html += escHtml(napis);
    konec = nalez.index + cele.length;
  }
  return (html + escHtml(zdroj.slice(konec))).replace(/\n/g, '<br />');
}

/** Řádky rozdělené na souvislé odstavce a seznamy. */
function bloky(text) {
  const vysledek = [];
  let posledni = null;
  for (const surovy of String(text ?? '').split('\n')) {
    const radek = surovy.trim();
    if (!radek) { posledni = null; continue; }
    const jeSeznam = ODRAZKA.test(radek);
    if (posledni?.jeSeznam !== jeSeznam) {
      posledni = { jeSeznam, radky: [] };
      vysledek.push(posledni);
    }
    posledni.radky.push(jeSeznam ? radek.replace(ODRAZKA, '') : radek);
  }
  return vysledek;
}

export function textHtml(text, trida = '') {
  const atribut = trida ? ` class="${trida}"` : '';
  return bloky(text).map(({ jeSeznam, radky }) => (jeSeznam
    ? `<ul class="odrazky">${radky.map((r) => `<li>${radekHtml(r)}</li>`).join('')}</ul>`
    : `<p${atribut}>${radekHtml(radky.join('\n'))}</p>`)).join('');
}
