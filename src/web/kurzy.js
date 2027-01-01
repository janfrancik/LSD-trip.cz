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
import { nactiVerejneKurzy, nactiVerejnyKurz } from '../kurzy.js';
import { nactiPrihlaskuPodleKodu, platbaPrihlasky, popisCeny } from '../prihlasky.js';
import { nactiNabidkuPoukazu } from '../poukazy.js';
import { hodnota } from '../nastaveni.js';
import { popisTerminu } from '../prihlasky.js';
import config from '../config.js';
import { datum as formatujDatum } from '../cas.js';
import { koruny } from '../castka.js';
import { stranka, escHtml, odstavce } from './layout.js';
import { cenaHtml, poznamkaAkce } from './cena.js';
import { vetaOProdavajicim, nactiProdavajiciho, prodavajiciZaznamu } from '../prodavajici.js';
import { nactiTextySouhlasu, formularPrihlasky, radekTerminu, blokPlatby } from './formular.js';

const router = express.Router();

function cenaPopis(kurz) {
  return cenaHtml(kurz, 'Cena na dotaz');
}

// --------------------------------------------------------------- přehled

function kartaKurzu(kurz) {
  const obrazek = kurz.foto
    ? `<div class="card__media card__media--3-2" style="background-image:url(${escHtml(kurz.foto.url)})"` +
      ` role="img" aria-label="${escHtml(kurz.foto.alt || kurz.nazev)}"></div>`
    // Kurz bez fotky nemá nechat díru v mřížce - plocha zůstane, jen prázdná.
    : '<div class="card__media card__media--3-2 card__media--prazdna"></div>';

  const meta = [kurz.delka_text, kurz.uroven_text].filter(Boolean);
  const termin = kurz.nejblizsi_termin;

  return `<a class="card card--link" href="/kurz/${escHtml(kurz.slug)}">
      ${obrazek}
      <div class="card__body">
        ${kurz.stitek ? `<div class="card__kicker">${escHtml(kurz.stitek)}</div>` : ''}
        <h2 class="card__title">${escHtml(kurz.nazev)}</h2>
        ${kurz.perex ? `<p class="card__text">${escHtml(kurz.perex)}</p>` : ''}
        ${meta.length ? `<div class="card__meta">${meta.map((m) => `<span>${escHtml(m)}</span>`).join('')}</div>` : ''}
        <div class="card__foot card__foot--plain">
          <span class="card__price card__price--lg">${cenaPopis(kurz)}</span>
          <span class="card__cta">Detail →</span>
        </div>
        <div class="card__termin">${
          termin
            ? `Nejbližší termín ${escHtml(formatujDatum(termin.datum))}` +
              (termin.volno ? ` · volno ${termin.volno}` : termin.plno ? ' · plno' : '')
            : 'Termín domluvíme podle tebe'
        }</div>
      </div>
    </a>`;
}

// GET /kurzy
router.get(
  '/kurzy',
  asyncHandler(async (req, res) => {
    const kurzy = await nactiVerejneKurzy();
    // Nadpis a úvodní text spravuje majitelka v nastavení, ne programátor.
    const [nadpis, uvod] = await Promise.all([
      hodnota('web.kurzy_nadpis'),
      hodnota('web.kurzy_uvod'),
    ]);

    const obsah = `
      <div class="container section--first">
        <p class="eyebrow">Vlastní licence</p>
        <h1 class="display">${escHtml(nadpis)}</h1>
        ${uvod ? `<p class="lead" style="margin-bottom:44px">${escHtml(uvod)}</p>` : ''}
        ${
          kurzy.length
            ? `<div class="cards">${kurzy.map(kartaKurzu).join('')}</div>`
            : `<div class="box" style="text-align:center">
                 <h2 class="subhead" style="margin-bottom:10px">Kurzy právě chystáme</h2>
                 <p class="prose" style="margin-bottom:22px">
                   Napiš nám a ozveme se, jakmile budou vypsané.
                 </p>
                 <a class="btn btn--primary" href="/kontakt">Napsat nám</a>
               </div>`
        }
      </div>`;

    res.type('html').send(
      await stranka({
        stranka: 'kurzy',
        cesta: '/kurzy',
        titulek: `${nadpis} — LSD`,
        popis: uvod || nadpis,
        obrazek: kurzy.find((k) => k.foto)?.foto
          ? config.url(kurzy.find((k) => k.foto).foto.url)
          : null,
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
        obsah,
      })
    );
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

function pozadavkyVety(p) {
  const vety = [];
  if (p.min_vek && p.max_vek) vety.push(`Věk ${p.min_vek}–${p.max_vek} let.`);
  else if (p.min_vek) vety.push(`Od ${p.min_vek} let.`);
  else if (p.max_vek) vety.push(`Do ${p.max_vek} let.`);
  if (p.max_vaha_kg) vety.push(`Hmotnost do ${p.max_vaha_kg} kg.`);
  if (p.souhlas_zastupce_do_let) {
    vety.push(`Do ${p.souhlas_zastupce_do_let} let písemný souhlas obou rodičů nebo zákonných zástupců.`);
  }
  if (p.lekarska_prohlidka) vety.push('Lékařská prohlídka o způsobilosti.');
  if (p.zdravotni_prohlaseni) vety.push('Zdravotní prohlášení podepsané na místě.');
  return vety;
}

// GET /kurz/:slug
router.get(
  '/kurz/:slug',
  asyncHandler(async (req, res, next) => {
    const kurz = await nactiVerejnyKurz(String(req.params.slug));
    // Nezveřejněný, smazaný ani neexistující kurz se nesmí ukázat ani přes
    // přímou adresu - a odpověď je u všech tří stejná, aby z ní nešlo poznat,
    // že takový kurz existuje a jen není vidět.
    if (!kurz) return res.status(404).type('html').send(await strankaNenalezeno());

    const pozadavky = pozadavkyVety(kurz.pozadavky);
    const volne = kurz.terminy.filter((t) => !t.plno);
    // Texty souhlasů spravuje majitelka v nastavení. Ke každé přihlášce se
    // pak uloží v tom znění, jaké měl člověk před očima.
    const souhlasy = volne.length ? await nactiTextySouhlasu() : null;
    const meta = [kurz.delka_text, kurz.uroven_text].filter(Boolean);
    const lzeKoupit = (await nactiNabidkuPoukazu()).some((n) => n.slug === kurz.slug);
    const prihlaska = { href: '#prihlaska', text: 'Přihlásit se' };
    const koupe = { href: `/darkovy-poukaz?na=${escHtml(kurz.slug)}`, text: 'Koupit kurz' };
    const [hlavni, vedlejsi] = lzeKoupit
      ? [koupe, volne.length ? prihlaska : { href: '#poptavka', text: 'Nejdřív se zeptat' }]
      : [volne.length ? prihlaska : { href: '#poptavka', text: 'Mám zájem' }, { href: '/kurzy', text: 'Všechny kurzy' }];

    const obsah = `
      <section class="hero hero--sub">
        ${
          kurz.foto
            ? `<img class="hero__media" src="${escHtml(kurz.foto.url)}"
                 alt="${escHtml(kurz.foto.alt || kurz.nazev)}" fetchpriority="high" />`
            : ''
        }
        <div class="hero__scrim"></div>
        <div class="container hero__content">
          ${kurz.stitek ? `<p class="hero__eyebrow">${escHtml(kurz.stitek)}</p>` : ''}
          <h1 class="hero__title">${escHtml(kurz.nazev)}</h1>
          ${kurz.podtitul ? `<p class="hero__text">${escHtml(kurz.podtitul)}</p>` : ''}
        </div>
      </section>

      <div class="container section--first split">
        <div>
          ${kurz.perex ? `<p class="prose-lg">${escHtml(kurz.perex)}</p>` : ''}
          ${odstavce(kurz.popis)}

          ${
            kurz.co_je_v_cene
              ? `<h2 class="subhead">Co je v ceně</h2>${odstavce(kurz.co_je_v_cene)}`
              : ''
          }

          ${
            kurz.kroky.length
              ? `<h2 class="subhead">Jak kurz probíhá</h2>
                 <div class="steps">${kurz.kroky
                   .map(
                     (k, i) => `<div class="step">
                       <div class="step__n">${escHtml(k.cislo || String(i + 1).padStart(2, '0'))}</div>
                       <div>
                         <div class="step__title">${escHtml(k.nadpis)}</div>
                         ${k.text ? `<div class="step__text">${escHtml(k.text)}</div>` : ''}
                       </div>
                     </div>`
                   )
                   .join('')}</div>`
              : ''
          }

          ${
            pozadavky.length || kurz.checklist.length
              ? `<h2 class="subhead">Co potřebuješ</h2>
                 ${pozadavky.length ? `<p class="prose">${escHtml(pozadavky.join(' '))}</p>` : ''}
                 ${
                   kurz.checklist.length
                     ? `<div class="box" style="margin-top:22px"><div class="checklist">${kurz.checklist
                         .map((i) => `<div>${escHtml(i)}</div>`)
                         .join('')}</div></div>`
                     : ''
                 }`
              : ''
          }

          ${
            kurz.terminy.length
              ? `<h2 class="subhead" id="terminy">Nejbližší termíny</h2>
                 <div class="termlist">${kurz.terminy.slice(0, 8).map(radekTerminu).join('')}</div>
                 <p class="prose" style="margin-top:16px">
                   Po odeslání přihlášky ti místo hned podržíme.
                 </p>`
              : `<h2 class="subhead" id="terminy">Termíny</h2>
                 <p class="prose">Termín zatím vypsaný není. Napiš nám a domluvíme ho podle tebe.</p>`
          }

          ${
            kurz.fotky.length > 1
              ? `<h2 class="subhead">Fotky z kurzu</h2>
                 <div class="gallery">${kurz.fotky
                   .map(
                     (f) => `<div class="gallery__item gallery__item--staticky">
                       <div class="gallery__img" style="background-image:url(${escHtml(f.url)})"
                            role="img" aria-label="${escHtml(f.alt || kurz.nazev)}"></div>
                     </div>`
                   )
                   .join('')}</div>`
              : ''
          }
        </div>

        <aside class="panel panel--sticky">
          <div class="panel__label">Cena a přihlášení</div>
          <div class="variant">
            <div class="variant__row">
              <span class="variant__title">${escHtml(kurz.nazev)}</span>
              <span class="variant__price">${cenaPopis(kurz)}</span>
            </div>
            ${meta.length ? `<div class="variant__note">${escHtml(meta.join(' · '))}</div>` : ''}
          </div>
          <div class="variant">
            <div class="variant__row">
              <span class="variant__title">Volná místa</span>
              <span class="variant__price">${
                volne.length ? escHtml(String(volne.reduce((a, t) => a + (t.volno ?? 0), 0) || '—')) : '—'
              }</span>
            </div>
            <div class="variant__note">${
              volne.length
                ? `v ${volne.length} ${volne.length === 1 ? 'termínu' : 'termínech'}`
                : 'zatím bez vypsaného termínu'
            }</div>
          </div>
          <div style="margin-top:22px">
            <a class="btn btn--primary btn--block" href="${hlavni.href}">${hlavni.text}</a>
          </div>
          <div style="margin-top:10px">
            <a class="btn btn--outline btn--block" href="${vedlejsi.href}">${vedlejsi.text}</a>
          </div>
          ${lzeKoupit ? '<p class="fineprint">Kurz koupíš pro sebe i jako dárek. Dostaneš poukaz a termín si vybereš později.</p>' : ''}
        </aside>
      </div>

      <div class="container" style="padding-bottom:40px">
        ${volne.length ? formularPrihlasky(kurz, volne, souhlasy, {
          prodavajici: await vetaOProdavajicim(kurz.prodavajici),
        }) : ''}
        <section class="box" id="poptavka"${volne.length ? ' style="margin-top:22px"' : ''}>
          <h2 class="subhead" style="margin-bottom:10px">${
            volne.length ? 'Nebo se jen zeptej' : 'Mám zájem o kurz'
          }</h2>
          <p class="prose" style="margin-bottom:24px">
            Poptávka je nezávazná. Ozveme se ti s volnými místy, potvrzením termínu i cenou.
          </p>
          <form class="poptavka" data-poptavka data-kurz="${escHtml(kurz.nazev)}" novalidate>
            <div class="field-grid">
              <input class="field" type="text" name="jmeno" autocomplete="name"
                     placeholder="Jméno a příjmení" aria-label="Jméno a příjmení" required />
              <input class="field" type="email" name="email" autocomplete="email"
                     placeholder="E-mail" aria-label="E-mail" required />
              <input class="field" type="tel" name="telefon" autocomplete="tel"
                     placeholder="Telefon" aria-label="Telefon" />
              <select class="field" name="termin" aria-label="Termín">
                <option value="">Termín zatím nevím</option>
                ${kurz.terminy
                  .map(
                    (t) =>
                      `<option value="${escHtml(formatujDatum(t.datum))}${t.plno ? ' (obsazeno)' : ''}">${escHtml(
                        formatujDatum(t.datum)
                      )}${t.misto ? ` · ${escHtml(t.misto)}` : ''}${t.plno ? ' — obsazeno' : ''}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <textarea class="field" name="zprava" style="margin-top:14px;min-height:110px"
                      placeholder="Na co se chceš zeptat?" aria-label="Zpráva"></textarea>
            <!-- Past na roboty: člověk pole nevidí, robot ho vyplní. -->
            <input class="past" type="text" name="web" tabindex="-1" autocomplete="off" aria-hidden="true" />
            <div style="margin-top:18px">
              <button class="btn btn--primary" type="submit" data-odeslat>Odeslat poptávku</button>
            </div>
            <p class="poptavka__stav" data-stav role="status"></p>
          </form>
        </section>
      </div>`;

    res.type('html').send(
      await stranka({
        stranka: 'kurz',
        cesta: `/kurz/${kurz.slug}`,
        titulek: kurz.seo_title || `${kurz.nazev} — LSD`,
        popis: kurz.seo_description || kurz.perex || kurz.nazev,
        obrazek: kurz.foto ? config.url(kurz.foto.url) : null,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Course',
          name: kurz.nazev,
          description: kurz.perex || kurz.seo_description || kurz.nazev,
          url: config.url(`/kurz/${kurz.slug}`),
          provider: { '@type': 'Organization', name: 'Letecká společnost dobrodruhů z.s.' },
          ...(kurz.foto ? { image: config.url(kurz.foto.url) } : {}),
          ...(kurz.cena_hal != null
            ? {
                offers: {
                  '@type': 'Offer',
                  price: (kurz.cena_hal / 100).toFixed(0),
                  priceCurrency: 'CZK',
                  ...(kurz.akce ? { priceValidUntil: kurz.akce.plati_do } : {}),
                  availability: volne.length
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
                  ...(t.misto
                    ? { location: { '@type': 'Place', name: t.misto } }
                    : {}),
                })),
              }
            : {}),
        },
        obsah,
      })
    );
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
