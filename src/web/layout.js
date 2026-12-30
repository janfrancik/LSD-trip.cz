// src/web/layout.js
//
// Společná podoba všech stránek webu: hlavička, menu, patička a bublina
// s dotazem. Vzhled je v sablony/skorapka.html, tady se doplňuje obsah
// a údaje z nastavení.

import config from '../config.js';
import { nactiNastaveni, lhutaOdpovedi } from '../nastaveni.js';
import { sablona } from './sablony.js';

const OBRAZEK_SDILENI = '/assets/img/nahled-sdileni.jpg';

const MENU = [
  ['/tandemovy-seskok', 'Tandem'],
  ['/kurzy', 'Kurzy'],
  ['/darkovy-poukaz', 'Poukazy'],
  ['/kontakt', 'Kontakt'],
];
const MENU_PATICKY = [
  ...MENU.slice(0, 3),
  ['/kalendar', 'Kalendář'],
  ['/galerie', 'Fotogalerie'],
  ['/o-nas', 'O nás'],
  ['/caste-dotazy', 'Časté dotazy'],
  ['/kontakt', 'Kontakt'],
];

export function escHtml(hodnota) {
  return String(hodnota ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Text z administrace na odstavce. Majitelka odděluje odstavce prázdným
// řádkem (tak to říká nápověda u pole), žádné HTML se nevkládá - cokoli
// z databáze jde přes escHtml.
export function odstavce(text, trida = 'prose') {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => `<p class="${trida}">${escHtml(o).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

export function odkazTelefonu(telefon) {
  return `<a href="tel:${escHtml(String(telefon).replace(/[^\d+]/g, ''))}">${escHtml(telefon)}</a>`;
}

/** Krátký dotaz bez vazby na kurz. Odesílá ho public/assets/js/kurz.js. */
export function formularDotazu() {
  return `<form class="formular-dotazu" data-poptavka data-dotaz novalidate>
      <div class="field-grid">
        <input class="field" type="text" name="jmeno" autocomplete="name" maxlength="160"
               placeholder="Jméno" aria-label="Jméno" required />
        <input class="field" type="email" name="email" autocomplete="email" maxlength="255"
               placeholder="E-mail" aria-label="E-mail" required />
        <input class="field" type="tel" name="telefon" autocomplete="tel" maxlength="40"
               placeholder="Telefon (nepovinný)" aria-label="Telefon, nepovinný" />
      </div>
      <textarea class="field" name="zprava" maxlength="5000"
                placeholder="Na co se chcete zeptat?" aria-label="Dotaz" required></textarea>
      <input class="past" type="text" name="web" tabindex="-1" autocomplete="off" aria-hidden="true" />
      <button class="tl tl--plne" type="submit" data-odeslat>Odeslat dotaz</button>
      <p class="poptavka__stav" data-stav role="status"></p>
    </form>`;
}

function odkazyMenu(polozky, cesta) {
  return polozky
    .map(([adresa, nazev]) => `<a href="${adresa}"${adresa === cesta ? ' aria-current="page"' : ''}>${nazev}</a>`)
    .join('');
}

function htmlBubliny(vyzva, lhuta) {
  return `<a class="bublina" href="/kontakt">
  <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
    <circle cx="22" cy="22" r="22" fill="#fff" />
    <path d="M22 11c-7.2 0-12.5 4.5-12.5 10.2 0 3.3 1.8 6.2 4.7 8.1l-1.2 5 5.4-2.9c1.1.2 2.3.3 3.6.3 7.2 0 12.5-4.7 12.5-10.5S29.2 11 22 11z" fill="none" stroke="#0b2a4a" stroke-width="2.4" stroke-linejoin="round" />
    <g fill="#0b2a4a"><circle cx="16.5" cy="21.3" r="1.7" /><circle cx="22" cy="21.3" r="1.7" /><circle cx="27.5" cy="21.3" r="1.7" /></g>
  </svg>
  <span><strong>${escHtml(vyzva)}</strong><span>Odpovíme ${escHtml(lhuta)}</span></span>
</a>
<dialog class="dotaz" aria-labelledby="dotaz-nadpis">
  <h2 id="dotaz-nadpis">${escHtml(vyzva)}</h2>
  <p>Odpovíme ${escHtml(lhuta)}.</p>
  ${formularDotazu()}
  <form method="dialog"><button class="dotaz__zavrit" aria-label="Zavřít dotaz">×</button></form>
</dialog>
`;
}

/**
 * Celá stránka k odeslání prohlížeči.
 *
 * @param {object} p
 * @param {string} p.stranka  značka stránky (data-stranka)
 * @param {string} p.cesta    vlastní cesta stránky, kvůli kanonické adrese a menu
 * @param {string} p.titulek  <title>
 * @param {string} p.popis    meta description i og:description
 * @param {string} [p.obrazek] absolutní adresa obrázku pro náhled při sdílení
 * @param {object} [p.jsonLd] strukturovaná data pro vyhledávače a AI
 * @param {string} p.obsah    HTML do <main>
 */
export async function stranka({ stranka: znacka, cesta, titulek, popis, obrazek, jsonLd, obsah }) {
  const [nastaveni, lhuta] = await Promise.all([nactiNastaveni(), lhutaOdpovedi()]);
  const jeUvod = znacka === 'uvod';

  // Kanonická adresa se skládá z APP_URL - žádná doména v kódu (CLAUDE.md).
  const kanonicka = escHtml(config.url(cesta));
  const hlava = [
    `<link rel="stylesheet" href="/assets/css/${jeUvod ? 'uvod' : 'podstranky'}.css" />`,
    jeUvod ? '<script src="/assets/js/uvod.js" type="module"></script>' : '',
    `<link rel="canonical" href="${kanonicka}" />`,
    `<meta property="og:url" content="${kanonicka}" />`,
    // </ uvnitř JSON by předčasně ukončilo <script>. Jiné escapování
    // JSON-LD nepotřebuje, hodnoty jdou z JSON.stringify.
    jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : '',
  ];

  const provoz = [
    escHtml(nastaveni['provoz.letiste']),
    `Sezóna ${escHtml(nastaveni['provoz.sezona_od'])} až ${escHtml(nastaveni['provoz.sezona_do'])}`,
    escHtml(nastaveni['provoz.casy_startu']),
    odkazTelefonu(nastaveni['provoz.telefon']),
    escHtml(nastaveni['spolek.nazev']),
  ];

  return sablona('skorapka', {
    stranka: escHtml(znacka),
    titulek: escHtml(titulek),
    popis: escHtml(popis),
    typ: jeUvod ? 'website' : 'article',
    obrazek: escHtml(obrazek || config.url(OBRAZEK_SDILENI)),
    hlava: hlava.filter(Boolean).join('\n'),
    menu: odkazyMenu(MENU, cesta),
    menu_paticky: odkazyMenu(MENU_PATICKY, cesta),
    provoz: provoz.map((cast) => `<span>${cast}</span>`).join(''),
    // Na stránce Kontakt je tentýž formulář rovnou v obsahu.
    bublina: cesta === '/kontakt' ? '' : htmlBubliny(nastaveni['web.dotaz_vyzva'], lhuta),
    obsah,
  });
}
