// src/web/kurzy.js
//
// Stránky kurzů vykreslené na serveru: /kurzy a /kurz/:slug (SSR pilot,
// etapa E4 v docs/plan-kurzy.md).
//
// Proč zrovna kurzy: je to obsah, který má být k nalezení. Vyhledávače
// dnes JavaScript spustí, ale AI crawlery většinou ne - a kurz za pět tisíc
// si člověk vygooglí dřív, než přijde na letiště. Zbytek webu zůstává
// jednostránkovou aplikací na # adresách; tyhle dvě stránky mají normální
// adresu, obsah v HTML a strukturovaná data.
//
// Žádná doména natvrdo: obrázky jdou přes /media/<kod>, absolutní adresy
// (kanonická, JSON-LD) skládá config.url() z APP_URL.

import express from 'express';
import { asyncHandler } from '../chyby.js';
import { nactiVerejneKurzy, nactiVerejnyKurzSId } from '../kurzy.js';
import { dnesniSlug } from '../adresy-kurzu.js';
import { STRANKY } from '../stranky/registr.js';
import { klicKurzu } from '../stranky/katalog.js';
import { nactiZverejneny } from '../stranky/uloziste.js';
import { nactiPrihlaskuPodleKodu, platbaPrihlasky, popisCeny } from '../prihlasky.js';
import { popisTerminu } from '../prihlasky.js';
import config from '../config.js';
import { koruny } from '../castka.js';
import { stranka, escHtml } from './layout.js';
import { nactiProdavajiciho, prodavajiciZaznamu } from '../prodavajici.js';
import { blokPlatby } from './formular.js';
import { vykresliPrehled, vykresliKurz } from './sekce-kurzu.js';

const router = express.Router();

/** Přehled kurzů složený v administraci. Náhled konceptu jde stejnou cestou. */
export async function strankaPrehledu(obsah, { bezKurzu = false } = {}) {
  const kurzy = bezKurzu ? [] : await nactiVerejneKurzy();
  const { html, nadpis, obrazek } = await vykresliPrehled(obsah, kurzy);
  const sdileni = obrazek ?? kurzy.find((k) => k.foto)?.foto.url;
  return stranka({
    stranka: 'kurzy',
    cesta: STRANKY.kurzy.adresa,
    titulek: obsah.titulek,
    popis: obsah.popis,
    obrazek: sdileni ? config.url(sdileni) : null,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: nadpis,
      itemListElement: kurzy.map((k, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: k.nazev,
        url: config.url(`/kurz/${k.slug}`),
      })),
    },
    obsah: html,
  });
}

// GET /kurzy
router.get(
  STRANKY.kurzy.adresa,
  asyncHandler(async (req, res) => {
    res.type('html').send(await strankaPrehledu(await nactiZverejneny('kurzy')));
  })
);

// Stránka pro kurz, který na webu není. Posílá se s kódem 404, ne 200 -
// jinak by si ji vyhledávač zaindexoval jako plnohodnotnou stránku.
async function strankaNenalezeno() {
  return stranka({
    stranka: 'kurz-nenalezen',
    cesta: '/kurzy',
    titulek: 'Kurz nenalezen — LSD',
    popis: 'Takový kurz na webu není.',
    obsah: `
      <div class="container section--first" style="text-align:center">
        <p class="eyebrow">404</p>
        <h1 class="display" style="margin-bottom:18px">Takový kurz tu není</h1>
        <p class="lead" style="margin-bottom:30px">
          Možná se přejmenoval, nebo se zrovna nenabízí. Mrkni na ostatní kurzy.
        </p>
        <a class="btn btn--primary" href="/kurzy">Všechny kurzy</a>
      </div>`,
  });
}

// Odkaz na přihlášku má vlastní stránku. Dřív tu padalo "Takový kurz tu není"
// se seznamem kurzů, což člověku, kterému se cestou zkrátil odkaz z e-mailu,
// neřeklo vůbec nic. Pořád se ale nesmí prozradit, jestli takové číslo
// přihlášky existuje - proto stejná odpověď na špatný token i na výmysl.
async function strankaPrihlaskaNenalezena() {
  return stranka({
    stranka: 'prihlaska-nenalezena',
    cesta: '/kurzy',
    titulek: 'Přihlášku se nepovedlo otevřít — LSD',
    popis: 'Odkaz na přihlášku neplatí.',
    obsah: `
      <div class="container container--narrow section--first" style="text-align:center">
        <p class="eyebrow">404</p>
        <h1 class="display" style="margin-bottom:18px">Tenhle odkaz přihlášku neotevře</h1>
        <p class="lead" style="margin-bottom:18px">
          Odkaz z potvrzovacího e-mailu je dlouhý a patří k němu i část za
          otazníkem. Když se cestou zkrátil nebo zalomil, přihlášku už neotevře.
        </p>
        <p class="prose" style="margin-bottom:30px">
          Zkuste na něj klepnout znovu přímo v e-mailu. Kdyby to nepomohlo,
          ozvěte se nám s číslem přihlášky a najdeme ji.
        </p>
        <a class="btn btn--primary" href="/kontakt">Napsat nám</a>
      </div>`,
  });
}

// ---------------------------------------------------------------- detail

/** Stránka kurzu složená v administraci. Náhled konceptu jde stejnou cestou. */
export async function strankaKurzu(obsah, kurz, spolecne) {
  const { html, obrazek } = await vykresliKurz(obsah, kurz, spolecne);
  return stranka({
    stranka: 'kurz',
    cesta: `/kurz/${kurz.slug}`,
    titulek: obsah.titulek || `${kurz.nazev} — LSD`,
    popis: obsah.popis || kurz.perex || kurz.nazev,
    obrazek: obrazek ? config.url(obrazek) : null,
    jsonLd: dataProVyhledavace(kurz, obsah, obrazek),
    obsah: html,
  });
}

function dataProVyhledavace(kurz, obsah, obrazek) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: kurz.nazev,
    description: kurz.perex || obsah.popis || kurz.nazev,
    url: config.url(`/kurz/${kurz.slug}`),
    provider: { '@type': 'Organization', name: 'Letecká společnost dobrodruhů z.s.' },
    ...(obrazek ? { image: config.url(obrazek) } : {}),
    ...(kurz.cena_hal != null
      ? {
          offers: {
            '@type': 'Offer',
            price: (kurz.cena_hal / 100).toFixed(0),
            priceCurrency: 'CZK',
            ...(kurz.akce ? { priceValidUntil: kurz.akce.plati_do } : {}),
            availability: kurz.terminy.some((t) => !t.plno)
              ? 'https://schema.org/InStock'
              : 'https://schema.org/PreOrder',
          },
        }
      : {}),
    ...(kurz.terminy.length
      ? {
          hasCourseInstance: kurz.terminy.slice(0, 10).map((t) => ({
            '@type': 'CourseInstance',
            courseMode: 'onsite',
            startDate: t.datum,
            ...(t.misto ? { location: { '@type': 'Place', name: t.misto } } : {}),
          })),
        }
      : {}),
  };
}

// GET /kurz/:slug
router.get(
  '/kurz/:slug',
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug);
    const nalezeny = await nactiVerejnyKurzSId(slug);
    if (nalezeny) {
      const { id, kurz } = nalezeny;
      return res.type('html').send(await strankaKurzu(await nactiZverejneny(klicKurzu(id), kurz), kurz));
    }

    const novy = await dnesniSlug(slug);
    if (novy) {
      // Bez uložení v prohlížeči. Kdyby se kurz vrátil na původní adresu,
      // zapamatované přesměrování by návštěvníka točilo v kruhu.
      res.setHeader('Cache-Control', 'no-cache');
      return res.redirect(301, `/kurz/${novy}${new URL(req.originalUrl, config.url('/')).search}`);
    }
    // Nezveřejněný, smazaný ani neexistující kurz se nesmí ukázat ani přes
    // přímou adresu - a odpověď je u všech tří stejná, aby z ní nešlo poznat,
    // že takový kurz existuje a jen není vidět.
    return res.status(404).type('html').send(await strankaNenalezeno());
  })
);

// ---------------------------------------------- přihláška pro účastníka

// GET /prihlaska/:kod?t=token
//
// Odkaz z potvrzovacího e-mailu. Bez tokenu 404 - z odpovědi nemá jít
// poznat, jestli takové číslo přihlášky existuje.
router.get(
  '/prihlaska/:kod',
  asyncHandler(async (req, res) => {
    const p = await nactiPrihlaskuPodleKodu(String(req.params.kod));
    if (!p || p.verejny_token !== String(req.query.t ?? '')) {
      return res.status(404).type('html').send(await strankaPrihlaskaNenalezena());
    }
    const prodavajici = await nactiProdavajiciho(prodavajiciZaznamu(p));

    const radek = (popisek, hodnota) =>
      `<div class="variant"><div class="variant__row">
         <span class="variant__title">${escHtml(popisek)}</span>
         <span class="variant__price">${escHtml(hodnota)}</span>
       </div></div>`;

    const obsah = `
      <div class="container container--narrow section--first">
        <p class="eyebrow">Přihláška ${escHtml(p.kod)}</p>
        <h1 class="display" style="margin-bottom:18px">${escHtml(p.produkt_nazev)}</h1>
        ${p.stav === 'storno'
          ? `<p class="lead">Tahle přihláška je stornovaná.${
              p.storno_duvod ? ` Důvod: ${escHtml(p.storno_duvod)}` : ''
            }</p>`
          : p.termin_stav === 'zruseno'
            // Zrušený termín přebíjí stav přihlášky. Jinak by tu stálo
            // "Těšíme se na vás" u termínu, který se nekoná - a zákazník by
            // četl pravý opak toho, co mu přišlo e-mailem.
            ? `<p class="lead">Tenhle termín jsme museli zrušit.${
                p.termin_zruseno_duvod ? ` Důvod: ${escHtml(p.termin_zruseno_duvod)}` : ''
              }</p>
               <p class="prose">
                 Vaše přihláška platí dál — ozveme se vám s náhradním termínem.
               </p>`
            : `<p class="lead">${
                p.stav === 'nova'
                  ? 'Přihlášku máme. Ozveme se vám s potvrzením.'
                  : 'Přihláška je potvrzená. Těšíme se na vás.'
              }</p>`}

        <div class="panel" style="margin-top:28px">
          ${radek('Termín', popisTerminu(p) + (p.termin_stav === 'zruseno' ? ' — zrušeno' : ''))}
          ${p.misto_nazev ? radek('Místo', p.misto_nazev) : ''}
          ${radek('Počet osob', String(p.pocet_osob))}
          ${radek('Cena', popisCeny(p))}
          ${Number(p.priplatek_hal) ? radek('Z toho příplatek za hmotnost', koruny(Number(p.priplatek_hal))) : ''}
          ${radek('Prodávající', prodavajici.nazev)}
          ${radek('Stav', STAV_PRIHLASKY[p.stav] ?? p.stav)}
        </div>

        ${blokPlatby(await platbaPrihlasky(p), p.splatnost)}

        <h2 class="subhead">Účastníci</h2>
        <div class="termlist">
          ${p.ucastnici
            .map(
              (u) => `<div class="termrow">
                <span class="termrow__date">${escHtml(u.jmeno)}</span>
                <span><span class="termrow__type">${
                  [u.vek != null ? `${u.vek} let` : '', u.vaha_kg ? `${u.vaha_kg} kg` : '']
                    .filter(Boolean).map(escHtml).join(' · ')
                }</span></span>
                <span class="termrow__spots">${
                  u.varovani.length ? escHtml(u.varovani.join('; ')) : ''
                }</span>
                <span class="termrow__cta"></span>
              </div>`
            )
            .join('')}
        </div>

        <p class="prose" style="margin-top:26px">
          Potřebujete něco změnit? Napište nám a uveďte číslo přihlášky ${escHtml(p.kod)}.
        </p>
        <a class="btn btn--outline" href="${
          p.produkt_typ === 'tandem' ? '/tandem' : `/kurz/${escHtml(p.produkt_slug)}`
        }">Zpátky na web</a>
      </div>`;

    res.type('html').send(
      await stranka({
        stranka: 'prihlaska',
        cesta: `/prihlaska/${p.kod}`,
        titulek: `Přihláška ${p.kod} — LSD`,
        popis: 'Stav vaší přihlášky.',
        obsah,
      })
    );
  })
);

const STAV_PRIHLASKY = {
  nova: 'přijatá, čeká na potvrzení',
  potvrzena: 'potvrzená',
  zaplacena: 'zaplacená',
  probehla: 'proběhla',
  storno: 'stornovaná',
  presunuta: 'přesunutá na jiný termín',
  no_show: 'nedorazil',
};

export default router;
