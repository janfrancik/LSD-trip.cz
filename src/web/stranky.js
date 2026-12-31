// src/web/stranky.js
//
// Úvodní stránka a informační stránky webu: tandem, kalendář, fotogalerie,
// o nás, časté dotazy a kontakt. Texty jsou v sablony/, data z databáze.

import express from 'express';
import { asyncHandler } from '../chyby.js';
import config from '../config.js';
import { datum as formatujDatum } from '../cas.js';
import { koruny } from '../castka.js';
import { nactiGalerii, FOTEK_NA_UVODU } from '../galerie.js';
import { nactiVerejneKurzy, nactiVerejneTerminy } from '../kurzy.js';
import { nactiAkceNaUvod } from '../promo-akce.js';
import { nactiNastaveni, lhutaOdpovedi } from '../nastaveni.js';
import { casTerminu, denVTydnu } from './formular.js';
import { stranka, escHtml, formularDotazu, odkazTelefonu } from './layout.js';
import { sablona } from './sablony.js';
import { cenaHtml, poznamkaAkce, vetaNejnizsi } from './cena.js';

const router = express.Router();

const STRANKY_V_MAPE = [
  '/', '/tandemovy-seskok', '/tandem', '/kurzy', '/darkovy-poukaz', '/kalendar',
  '/galerie', '/o-nas', '/caste-dotazy', '/kontakt',
];

// Zbytek z úvodní osmice schová na úzké obrazovce uvod.css.
const FOTEK_NA_MOBILU = 4;
const TERMINU_NA_UVODU = 3;

async function posli(res, udaje) {
  res.type('html').send(await stranka(udaje));
}

function nejnizsiCena(polozky) {
  const ceny = polozky.filter((p) => !p.cena_na_dotaz && p.cena_hal != null).map((p) => p.cena_hal);
  return ceny.length ? `od ${koruny(Math.min(...ceny))}` : '';
}

function cenaNaKarte(polozky) {
  const text = nejnizsiCena(polozky);
  if (!text) return '';
  // Limity se liší podle varianty, na kartě platí ten nejmírnější.
  const veky = polozky.map((p) => p.pozadavky.min_vek);
  const vek = veky.length && veky.every(Boolean) ? ` · od ${Math.min(...veky)} let` : '';
  return `<p class="karta__cena">${escHtml(text + vek)}</p>`;
}

function mrizkaFotek(fotky) {
  return `<div class="galerie__fotky">${fotky.map((f, i) => `
    <a href="${escHtml(f.url)}"><img loading="lazy" src="${escHtml(f.nahled)}" width="520" height="520" alt="${
      escHtml(f.popis || `Fotografie ${i + 1}`)}" /></a>`).join('')}
  </div>`;
}

// ------------------------------------------------------------------- úvod

/** Nejbližší dny s volným místem. Když žádné nejsou, blok se neukáže. */
function nejblizsiTerminy(terminy) {
  const volne = terminy.filter((t) => !t.plno).slice(0, TERMINU_NA_UVODU);
  if (!volne.length) return '';
  return `<section class="obal terminy" aria-labelledby="n-terminy">
  <h2 id="n-terminy">Nejbližší volné dny</h2>
  <div class="terminy__dny">${volne.map((t) => `
    <a href="/tandem?termin=${t.id}">
      <span>${escHtml(denVTydnu(t.datum))}</span>
      <strong>${escHtml(formatujDatum(t.datum))}</strong>
      <span>${escHtml([casTerminu(t), t.volno === null ? 'volno' : `volno ${t.volno}`].filter(Boolean).join(' · '))}</span>
    </a>`).join('')}
  </div>
  <p><a class="terminy__vic" href="/kalendar">Všechny termíny</a></p>
</section>`;
}

/** Pruh s běžící akcí. Vede rovnou na nákup toho, co je v akci. */
function pruhAkce(akce) {
  return `<section class="obal pruh-akce" aria-label="Akce">
  <div class="pruh-akce__text">
    <h2>${escHtml(akce.nazev)}</h2>
    ${akce.text_web ? `<p>${escHtml(akce.text_web)}</p>` : ''}
    ${akce.polozky.map((p) => `<p class="pruh-akce__cena">${escHtml(p.nazev)} <strong>${cenaHtml(p)}</strong>${
      vetaNejnizsi(p.akce) && ` <small>${escHtml(vetaNejnizsi(p.akce))}</small>`}</p>`).join('')}
    <p class="pruh-akce__podminky">Platí do ${escHtml(formatujDatum(akce.polozky[0].akce.plati_do))}.${
      akce.polozky[0].akce.darek ? ` K nákupu navíc ${escHtml(akce.polozky[0].akce.darek)}.` : ''}</p>
  </div>
  <a class="tl tl--plne" href="${escHtml(akce.odkaz)}">Koupit</a>
</section>`;
}

router.get('/', asyncHandler(async (req, res) => {
  const [fotky, tandemy, kurzy, akce, terminy] = await Promise.all([
    nactiGalerii(), nactiVerejneKurzy('tandem'), nactiVerejneKurzy('kurz'), nactiAkceNaUvod(),
    nactiVerejneTerminy('tandem'),
  ]);
  const galerie = fotky.length
    ? `<section class="obal galerie" aria-labelledby="n-galerie">
  <h2 id="n-galerie">Fotogalerie</h2>
  ${mrizkaFotek(fotky.slice(0, FOTEK_NA_UVODU))}${
    fotky.length > FOTEK_NA_MOBILU
      ? `\n  <p class="galerie__vic${fotky.length > FOTEK_NA_UVODU ? '' : ' galerie__vic--mobil'}"><a class="tl tl--obrys" href="/galerie">Všechny fotky</a></p>`
      : ''}
</section>`
    : '';
  await posli(res, {
    stranka: 'uvod',
    cesta: '/',
    titulek: 'LSD — Letecká společnost dobrodruhů | Tandemové seskoky Jihlava',
    popis: 'Tandemové seskoky z 4 000 metrů, parašutistické kurzy pro vlastní licenci a dárkové poukazy. Letiště Jihlava — Henčov.',
    obsah: await sablona('uvod', {
      akce: akce.map(pruhAkce).join('\n'), galerie, cena_tandemu: cenaNaKarte(tandemy), cena_kurzu: cenaNaKarte(kurzy),
      terminy: nejblizsiTerminy(terminy),
    }),
  });
}));

router.get('/index.html', (req, res) => res.redirect(301, '/'));

// ---------------------------------------------------------------- tandem

router.get('/tandemovy-seskok', asyncHandler(async (req, res) => {
  const tandemy = await nactiVerejneKurzy('tandem');
  const varianty = tandemy.map((t) => `<div class="variant">
      <div class="variant__row"><span class="variant__title">${escHtml(t.nazev)}</span><span class="variant__price">${cenaHtml(t)}</span></div>
      ${t.perex ? `<div class="variant__note">${escHtml(t.perex)}</div>` : ''}
      ${poznamkaAkce(t.akce)}
    </div>`).join('');
  await posli(res, {
    stranka: 'tandem-info',
    cesta: '/tandemovy-seskok',
    titulek: 'Tandemový seskok — LSD',
    popis: 'Jak probíhá tandemový seskok z 4 000 metrů, kdo může skákat a kolik stojí. Letiště Jihlava — Henčov.',
    obrazek: config.url('/assets/img/tandem-v-oblacich.webp'),
    obsah: await sablona('tandem', { varianty, cena_od: escHtml(nejnizsiCena(tandemy)) }),
  });
}));

// -------------------------------------------------------------- kalendář

function radekKalendare(t) {
  const znacka = t.plno ? 'div' : 'a';
  const misto = [t.misto, casTerminu(t)].filter(Boolean).join(' · ');
  const volno = t.volno === null ? 'volno' : t.plno ? 'obsazeno' : `volno ${t.volno} z ${t.kapacita}`;
  return `<${znacka} class="table__row"${t.plno ? '' : ` href="/tandem?termin=${t.id}"`}>
      <span><span class="cell__date">${escHtml(formatujDatum(t.datum))}</span><span class="cell__day">${escHtml(denVTydnu(t.datum))}</span></span>
      <span><span class="cell__type">${escHtml(t.nazev)}</span><span class="cell__sub">${escHtml(misto)}</span></span>
      <span class="cell__spots">${escHtml(volno)}</span>
      <span class="cell__price">${cenaHtml(t)}</span>
      <span class="cell__cta${t.plno ? ' cell__cta--off' : ''}">${t.plno ? 'Obsazeno' : 'Rezervovat →'}</span>
    </${znacka}>`;
}

function prazdnyKalendar(jeFiltr) {
  return `<div class="box">
      <h2 class="subhead">${jeFiltr ? 'Všechny termíny jsou teď obsazené' : 'Termíny na další sezónu chystáme'}</h2>
      <p class="prose">Nech nám kontakt a ozveme se, jakmile budou vypsané další. Nebo kup poukaz a termín si vybereš později.</p>
      <div class="tlacitka"><a class="btn btn--primary" href="/tandem">Chci vědět o termínech</a><a class="btn" href="/darkovy-poukaz">Koupit poukaz</a></div>
    </div>`;
}

router.get('/kalendar', asyncHandler(async (req, res) => {
  const vsechny = await nactiVerejneTerminy('tandem');
  const jenVolne = req.query.volne === '1';
  const terminy = jenVolne ? vsechny.filter((t) => !t.plno) : vsechny;
  const filtr = (adresa, nazev, vybrany) =>
    `<a class="filter" href="${adresa}"${vybrany ? ' aria-current="true"' : ''}>${nazev}</a>`;

  await posli(res, {
    stranka: 'kalendar',
    cesta: '/kalendar',
    titulek: 'Kalendář termínů — LSD',
    popis: 'Vypsané termíny tandemových seskoků a volná místa. Letiště Jihlava — Henčov.',
    obsah: `<div class="container section--first">
  <h1 class="display">Kalendář termínů</h1>
  <p class="prose">Tandemové dny. Termíny kurzů najdeš u <a href="/kurzy">jednotlivých kurzů</a>.</p>
  ${vsechny.length ? `<nav class="filters" aria-label="Filtr termínů">${
    filtr('/kalendar', 'Vše', !jenVolne)}${filtr('/kalendar?volne=1', 'Volná místa', jenVolne)}</nav>` : ''}
  ${terminy.length ? `<div class="table">${terminy.map(radekKalendare).join('')}</div>` : prazdnyKalendar(vsechny.length > 0)}
  <p class="mono-note">Provoz závisí na počasí. O startech informujeme den předem SMS.</p>
</div>`,
  });
}));

// ------------------------------------------------------------ fotogalerie

router.get('/galerie', asyncHandler(async (req, res) => {
  const fotky = await nactiGalerii();
  await posli(res, {
    stranka: 'galerie',
    cesta: '/galerie',
    titulek: 'Fotogalerie — LSD',
    popis: 'Fotky z tandemových seskoků, kurzů a z letiště Jihlava — Henčov.',
    obsah: `<div class="container section--first">
  <h1 class="display">Fotogalerie</h1>
  ${fotky.length ? mrizkaFotek(fotky) : '<p class="prose">Nové fotky právě vybíráme.</p>'}
</div>`,
  });
}));

// ---------------------------------------------------------- texty a kontakt

router.get('/o-nas', asyncHandler(async (req, res) => posli(res, {
  stranka: 'o-nas',
  cesta: '/o-nas',
  titulek: 'O nás — LSD',
  popis: 'Letecká společnost dobrodruhů: spolek, který od roku 2009 učí lidi skákat padákem.',
  obsah: await sablona('o-nas'),
})));

router.get('/caste-dotazy', asyncHandler(async (req, res) => posli(res, {
  stranka: 'caste-dotazy',
  cesta: '/caste-dotazy',
  titulek: 'Časté dotazy — LSD',
  popis: 'Odpovědi na dotazy před seskokem: věk, hmotnost, počasí, doprovod, video a dárkový poukaz.',
  obsah: await sablona('caste-dotazy'),
})));

router.get('/kontakt', asyncHandler(async (req, res) => {
  const [n, lhuta] = await Promise.all([nactiNastaveni(), lhutaOdpovedi()]);
  const email = escHtml(n['web.email']);
  const sidlo = [n['spolek.nazev'], n['spolek.ulice'], [n['spolek.psc'], n['spolek.mesto']].filter(Boolean).join(' ')];
  await posli(res, {
    stranka: 'kontakt',
    cesta: '/kontakt',
    titulek: 'Kontakt — LSD',
    popis: `Telefon, e-mail a formulář pro dotazy. Odpovíme ${lhuta}.`,
    obsah: await sablona('kontakt', {
      telefon: odkazTelefonu(n['provoz.telefon']),
      email: email
        ? `<div><h2 class="contact__label">E-mail</h2><p class="contact__value"><a href="mailto:${email}">${email}</a></p></div>`
        : '',
      letiste: escHtml(n['provoz.letiste']),
      sidlo: sidlo.filter(Boolean).map(escHtml).join('<br />'),
      vyzva: escHtml(n['web.dotaz_vyzva']),
      lhuta: escHtml(lhuta),
      formular: formularDotazu(),
    }),
  });
}));

// ----------------------------------------------------------- mapa a 404

router.get('/sitemap.xml', asyncHandler(async (req, res) => {
  const kurzy = await nactiVerejneKurzy();
  const adresy = [...STRANKY_V_MAPE, ...kurzy.map((k) => `/kurz/${k.slug}`)];
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
      adresy.map((a) => `<url><loc>${escHtml(config.url(a))}</loc></url>`).join('\n')}\n</urlset>\n`
  );
}));

export const strankaNenalezena = asyncHandler(async (req, res) => {
  res.status(404);
  await posli(res, {
    stranka: 'nenalezeno',
    cesta: '/',
    titulek: 'Stránka nenalezena — LSD',
    popis: 'Taková stránka na webu není.',
    obsah: `<div class="container container--narrow section--first">
  <h1 class="display">Tahle stránka tu není</h1>
  <p class="lead" style="margin-bottom:26px">Možná se přestěhovala, nebo se v adrese ztratilo písmeno.</p>
  <a class="btn btn--primary" href="/">Na úvodní stránku</a>
</div>`,
  });
});

export default router;
