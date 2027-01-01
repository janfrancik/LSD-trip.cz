// src/web/sekce.js
//
// Vykreslení stránky složené v administraci ze sekcí (src/stranky/registr.js).
// Sekce kurzů kreslí sekce-kurzu.js.

import pool from '../db.js';
import { nactiVerejneKurzy, nactiVerejneTerminy } from '../kurzy.js';
import { verzeProWeb } from '../soubory.js';
import { VESTAVENE_FOTKY } from '../stranky/registr.js';
import { fotkyObsahu } from '../stranky/kontrola.js';
import { nactiUdaje, doplnUdaje } from '../stranky/udaje.js';
import { radekTerminu } from './formular.js';
import { escHtml } from './layout.js';
import { cenaHtml, nejnizsiCena, poznamkaAkce } from './cena.js';
import { mrizkaFotek } from './fotky.js';
import { radekHtml, textHtml } from './text.js';

/** Adresy a rozměry nahraných fotek podle id. Smazané ve výsledku nejsou. */
export async function nactiAdresyFotek(ids) {
  if (!ids.length) return new Map();
  const [rows] = await pool.query('SELECT * FROM soubory WHERE id IN (?) AND smazano_at IS NULL', [ids]);
  return new Map(rows.map((s) => {
    const { sirka, vyska } = verzeProWeb(s);
    return [s.id, { url: `/media/${s.kod}`, nahled: `/media/${s.kod}/nahled`, sirka, vyska }];
  }));
}

/** Fotka k vykreslení, nebo null. Smazaný soubor stránku nerozbije, jen chybí. */
export function fotka(hodnota, { fotky }) {
  if (!hodnota) return null;
  const zdroj = hodnota.vestavena ? VESTAVENE_FOTKY[hodnota.vestavena] : fotky.get(hodnota.soubor_id);
  return zdroj ? { nahled: zdroj.url, ...zdroj, alt: hodnota.alt } : null;
}

const obrazek = (f, atributy) =>
  `<img ${atributy.trida ? `class="${atributy.trida}" ` : ''}src="${escHtml(f.url)}"${
    f.sirka ? ` width="${f.sirka}" height="${f.vyska}"` : ''} alt="${escHtml(f.alt)}" ${atributy.nacitani} />`;
export const podnadpis = (text) => (text ? `<h2 class="subhead">${escHtml(text)}</h2>` : '');
export const tlacitko = (napis, adresa, trida, styl = '') =>
  (napis ? `<a class="btn ${trida}"${styl ? ` style="${styl}"` : ''} href="${escHtml(adresa)}">${escHtml(napis)}</a>` : '');

// Úvod a ceník mají na stránce vlastní místo, ostatní jdou pod sebou.
const VYKRESLENI = {
  text: (d, k) => podnadpis(d.nadpis) + textHtml(k.udaje(d.text), d.velikost === 'velka' ? 'prose-lg' : 'prose'),

  text_fotka(d, k) {
    const f = fotka(d.fotka, k);
    return `<div class="blok text-fotka${d.strana === 'vlevo' ? ' text-fotka--vlevo' : ''}">
      <div>${podnadpis(d.nadpis)}${textHtml(k.udaje(d.text), 'prose')}</div>
      ${f ? obrazek(f, { nacitani: 'loading="lazy"' }) : ''}
    </div>`;
  },

  kroky: (d, k) => `${podnadpis(d.nadpis)}
    <div class="steps">${d.kroky.map((krok, i) => `
      <div class="step"><div class="step__n">${String(i + 1).padStart(2, '0')}</div><div><h3 class="step__title">${escHtml(krok.nadpis)}</h3>${
        textHtml(k.udaje(krok.text), 'step__text')}</div></div>`).join('')}
    </div>`,

  seznam: (d, k) => `${podnadpis(d.nadpis)}
    <div class="box blok"><div class="checklist">${
      d.polozky.map((p) => `<div>${radekHtml(k.udaje(p.text))}</div>`).join('')}</div></div>`,

  fotky(d, k) {
    const fotky = d.fotky.map((p) => fotka(p.fotka, k)).filter(Boolean);
    return fotky.length
      ? `${podnadpis(d.nadpis)}<div class="blok blok--fotky">${mrizkaFotek(fotky.map((f) => ({ ...f, popis: f.alt })))}</div>`
      : '';
  },

  otazky: (d, k) => `${podnadpis(d.nadpis)}
    <div class="faq blok">${d.otazky.map((o) => `
      <details><summary>${escHtml(o.otazka)}</summary>${textHtml(k.udaje(o.odpoved))}</details>`).join('')}
    </div>`,

  upozorneni: (d, k) =>
    `<div class="box blok upozorneni">${podnadpis(d.nadpis)}${textHtml(k.udaje(d.text), 'prose')}</div>`,

  vyzva: (d, k) =>
    `<div class="box blok">${podnadpis(d.nadpis)}${textHtml(k.udaje(d.text), 'prose')}${
      tlacitko(d.tlacitko, d.odkaz, 'btn--primary')}</div>`,

  async terminy(d) {
    const volne = (await nactiVerejneTerminy('tandem')).filter((t) => !t.plno).slice(0, Number(d.pocet));
    return volne.length
      ? `${podnadpis(d.nadpis)}<div class="termlist">${volne.map(radekTerminu).join('')}</div>
         <p class="prose blok__pod"><a href="/kalendar">Všechny termíny</a></p>`
      : '';
  },
};

/** Úvodní pruh přes celou šířku. `f` je fotka { url, alt }, nebo null. */
export function pruhSNadpisem(f, { nadtitulek, nadpis, podtitul }) {
  return `<section class="hero">
  ${f ? obrazek(f, { trida: 'hero__media', nacitani: 'fetchpriority="high"' }) : ''}
  <div class="container hero__content">
    ${nadtitulek ? `<p class="hero__eyebrow">${escHtml(nadtitulek)}</p>` : ''}
    <h1 class="hero__title">${escHtml(nadpis)}</h1>
    ${podtitul ? `<p class="hero__text">${escHtml(podtitul)}</p>` : ''}
  </div>
</section>`;
}

function rychlyNakup(d, { varianty }) {
  const tlacitka = tlacitko(d.tlacitko_termin, '/tandem', 'btn--primary')
    + tlacitko(d.tlacitko_darek, '/darkovy-poukaz', 'btn--outline');
  return `<div class="rychly-nakup">
      <p class="rychly-nakup__cena">${escHtml(nejnizsiCena(varianty))}</p>
      <div class="tlacitka">${tlacitka}</div>
    </div>`;
}

const radekCeniku = (nazev, cena, poznamka, akce = '') => `<div class="variant">
      <div class="variant__row"><span class="variant__title">${escHtml(nazev)}</span><span class="variant__price">${cena}</span></div>
      ${poznamka ? `<div class="variant__note">${poznamka}</div>` : ''}
      ${akce}
    </div>`;

function cenik(d, k) {
  return `<aside class="panel panel--sticky">
    <h2 class="panel__label">${escHtml(d.nadpis)}</h2>
    ${k.varianty.map((t) => radekCeniku(t.nazev, cenaHtml(t), escHtml(t.perex ?? ''), poznamkaAkce(t.akce))).join('')}
    ${d.dalsi.map((r) => radekCeniku(r.nazev, escHtml(r.hodnota), radekHtml(k.udaje(r.poznamka)))).join('')}
    ${tlacitko(d.tlacitko_termin, '/tandem', 'btn--primary btn--block', 'margin-top:20px')}
    ${tlacitko(d.tlacitko_darek, '/darkovy-poukaz', 'btn--outline btn--block', 'margin-top:10px')}
  </aside>`;
}

/** Podklady společné všem sekcím: nahrané fotky a údaje z Nabídky. */
export async function pripravPodklady(obsah, produkty, volby) {
  const [fotky, hodnoty] = await Promise.all([
    nactiAdresyFotek([...fotkyObsahu(obsah).keys()]), nactiUdaje(produkty, volby),
  ]);
  return { fotky, udaje: (text) => doplnUdaje(text, hodnoty) };
}

export const viditelne = (obsah) => obsah.sekce.filter((s) => !s.skryta);

/** Sekce pod sebou. Ty, které mají na stránce vlastní místo, se vynechají. */
export async function vykresliPodSebou(sekce, k, vlastni = {}) {
  const kresleni = { ...VYKRESLENI, ...vlastni };
  const html = await Promise.all(sekce
    .filter((s) => Object.hasOwn(kresleni, s.typ))
    .map((s) => kresleni[s.typ](s.data, k)));
  return html.join('\n    ');
}

/** Obsah stránky Tandem do <main> a adresa fotky pro sdílení (nebo null). */
export async function vykresliSekce(obsah) {
  const varianty = await nactiVerejneKurzy('tandem');
  const k = { varianty, ...(await pripravPodklady(obsah, varianty, { tandem: true })) };

  const videt = viditelne(obsah);
  const najdi = (typ) => videt.find((s) => s.typ === typ)?.data;
  const ceny = najdi('cenik');
  const hlavni = najdi('uvod');
  const uvodniFotka = fotka(hlavni?.fotka, k);
  const telo = await vykresliPodSebou(videt, k);

  return {
    html: `${hlavni ? pruhSNadpisem(uvodniFotka, {
      nadtitulek: k.udaje(hlavni.nadtitulek), nadpis: hlavni.nadpis, podtitul: k.udaje(hlavni.podtitul),
    }) : ''}

<div class="container section--first${ceny ? ' split' : ''}">
  <div>
    ${ceny ? rychlyNakup(ceny, k) : ''}
    ${telo}
  </div>
  ${ceny ? cenik(ceny, k) : ''}
</div>`,
    obrazek: uvodniFotka?.url ?? null,
  };
}
