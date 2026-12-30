// src/web/nakup.js
//
// Nákup na webu: /tandem (rezervace termínu), /darkovy-poukaz (objednávka
// poukazu) a /poukaz/:cislo (stav objednávky, platba, poukaz k vytištění).

import express from 'express';
import { asyncHandler } from '../chyby.js';
import config from '../config.js';
import { datum as formatujDatum } from '../cas.js';
import { koruny } from '../castka.js';
import { nactiVerejneKurzy, nactiVerejnyKurz, nactiVerejneTerminy } from '../kurzy.js';
import { hodnota } from '../nastaveni.js';
import { lzePlatitPrevodem } from '../platba-prevodem.js';
import { nactiSazbyPriplatku, vetaOPriplatku } from '../priplatky.js';
import {
  PRODAVAJICI, vetaOProdavajicim, nactiProdavajiciho, prodavajiciZaznamu,
} from '../prodavajici.js';
import {
  nactiNabidkuPoukazu, nactiPoukazProKupujiciho, platbaPoukazu, popisPoukazu, formatujKod, jeProsly, MAX_OSOB,
} from '../poukazy.js';
import { stranka, escHtml, odstavce } from './layout.js';
import {
  nactiTextySouhlasu, formularPrihlasky, souhlasSPodminkami, volba, blokPlatby,
} from './formular.js';

const router = express.Router();

// ------------------------------------------------------------------ tandem

function poptavkaTandemu() {
  return `<section class="box" id="poptavka">
      <h2 class="subhead" style="margin-bottom:10px">Termíny právě chystáme</h2>
      <p class="prose" style="margin-bottom:24px">
        Nech nám kontakt a ozveme se, jakmile budou vypsané. Nebo rovnou
        <a href="/darkovy-poukaz">kup poukaz</a> a termín si vybereš později.
      </p>
      <form class="poptavka" data-poptavka data-predmet="Tandemový seskok" novalidate>
        <div class="field-grid">
          <input class="field" type="text" name="jmeno" autocomplete="name"
                 placeholder="Jméno a příjmení" aria-label="Jméno a příjmení" required />
          <input class="field" type="email" name="email" autocomplete="email"
                 placeholder="E-mail" aria-label="E-mail" required />
          <input class="field" type="tel" name="telefon" autocomplete="tel"
                 placeholder="Telefon" aria-label="Telefon" />
        </div>
        <textarea class="field" name="zprava" style="margin-top:14px;min-height:90px"
                  placeholder="Kdy by se ti to hodilo a kolik vás bude?" aria-label="Zpráva"></textarea>
        <input class="past" type="text" name="web" tabindex="-1" autocomplete="off" aria-hidden="true" />
        <div style="margin-top:18px">
          <button class="btn btn--primary" type="submit" data-odeslat>Dejte mi vědět</button>
        </div>
        <p class="poptavka__stav" data-stav role="status"></p>
      </form>
    </section>`;
}

// GET /tandem?termin=ID&varianta=slug
router.get(
  '/tandem',
  asyncHandler(async (req, res) => {
    const [varianty, terminy, uvod] = await Promise.all([
      nactiVerejneKurzy('tandem'),
      nactiVerejneTerminy('tandem'),
      hodnota('web.tandem_uvod'),
    ]);
    const volne = terminy.filter((t) => !t.plno);
    const lzeRezervovat = varianty.length > 0 && volne.length > 0;
    const produkt = lzeRezervovat ? await nactiVerejnyKurz(volne[0].kurz_slug, 'tandem') : null;

    const obsah = `
      <div class="container container--narrow section--first">
        <p class="eyebrow">Tandemový seskok</p>
        <h1 class="display" style="margin-bottom:18px">Vyber si termín</h1>
        ${lzeRezervovat && uvod ? `<p class="lead" style="margin-bottom:30px">${escHtml(uvod)}</p>` : ''}
        ${produkt
          ? formularPrihlasky(produkt, volne, await nactiTextySouhlasu({ tandem: true }), {
              priplatky: await nactiSazbyPriplatku(),
              varianty: await Promise.all(varianty.map(async (v) => ({
                ...v, prodavajiciVeta: await vetaOProdavajicim(v.prodavajici),
              }))),
              prodavajici: await vetaOProdavajicim(produkt.prodavajici),
              terminId: Number(req.query.termin) || null,
              varianta: varianty.find((v) => v.slug === req.query.varianta)?.slug ?? null,
              nadpis: 'Rezervace tandemu',
            })
          : poptavkaTandemu()}
        <p class="prose" style="margin-top:26px">
          Nevíš, co čekat? <a href="/tandemovy-seskok">Jak tandem probíhá</a>.
          Chceš ho věnovat? <a href="/darkovy-poukaz">Kup dárkový poukaz</a>.
        </p>
      </div>`;

    res.type('html').send(
      await stranka({
        stranka: 'tandem',
        cesta: '/tandem',
        titulek: 'Rezervace tandemového seskoku — LSD',
        popis: uvod || 'Rezervace tandemového seskoku.',
        obsah,
      })
    );
  })
);

// ------------------------------------------------------------------ poukaz

function nahledPoukazu(nazev, proKoho, { zivy = false } = {}) {
  return `<div class="voucher-preview voucher-preview--fotka">
      <div class="voucher-preview__scrim"></div>
      <div class="voucher-preview__body">
        <div class="voucher-preview__logo">LSD</div>
        <div>
          <div class="voucher-preview__title"${zivy ? ' data-nahled-nazev' : ''}>${escHtml(nazev)}</div>
          <div class="voucher-preview__for">PRO: <span${zivy ? ' data-nahled-pro' : ''}>${
            escHtml(proKoho || '————')}</span></div>
        </div>
      </div>
    </div>`;
}

// Kdo poukaz prodává a jestli se u něj hned ukáže platba. Na stránce se to
// přepíná s výběrem, proto je potřeba věta za každou firmu.
async function vetyKProdeji() {
  const vety = await Promise.all(Object.keys(PRODAVAJICI).map(async (klic) => [
    klic,
    `${await vetaOProdavajicim(klic)} ${await lzePlatitPrevodem(klic)
      ? 'Zaplatíš v dalším kroku převodem.'
      : 'Teď nic neplatíš, platební údaje ti pošleme.'}`,
  ]));
  return Object.fromEntries(vety);
}

// GET /darkovy-poukaz?na=slug
router.get(
  '/darkovy-poukaz',
  asyncHandler(async (req, res) => {
    const [nabidka, uvod, platnost, { podminky }, sazby, vetyFirem] = await Promise.all([
      nactiNabidkuPoukazu(),
      hodnota('web.poukaz_uvod'),
      hodnota('poukazy.platnost_mesicu'),
      nactiTextySouhlasu(),
      nactiSazbyPriplatku(),
      vetyKProdeji(),
    ]);
    const vybrany = nabidka.find((p) => p.slug === req.query.na) ?? nabidka[0];
    const vetaPodCenou = (p) => [
      p.typ === 'tandem' && vetaOPriplatku(sazby), vetyFirem[p.prodavajici],
    ].filter(Boolean).join(' ');

    const formular = vybrany && `
      <form class="split split--tight" data-poukaz novalidate>
        <div>
          <h2 class="pole-popisek">1. Vyber zážitek</h2>
          <div class="voucher-opts">
            ${nabidka.map((p) => volba({
              jmeno: 'slug', hodnota: p.slug, nazev: p.nazev, poznamka: p.perex,
              cena: p.cena_hal, vybrano: p === vybrany, prodavajici: vetaPodCenou(p), firma: p.prodavajici,
            })).join('')}
          </div>

          <h2 class="pole-popisek">2. Pro koho to je</h2>
          <div class="field-stack">
            <label>
              <span class="pole-popisek">Kolik lidí poletí</span>
              <select class="field" name="pocet_osob">
                ${Array.from({ length: MAX_OSOB }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}
              </select>
            </label>
            <input class="field" type="text" name="pro_koho" maxlength="120" autocomplete="off"
                   placeholder="Jméno na poukazu (nepovinné)" aria-label="Jméno na poukazu" />
            <textarea class="field" name="vzkaz" maxlength="300" style="min-height:80px"
                      placeholder="Vzkaz pro obdarovaného (nepovinné)" aria-label="Vzkaz pro obdarovaného"></textarea>
          </div>
        </div>

        <aside class="panel">
          ${nahledPoukazu(vybrany.nazev, '', { zivy: true })}
          <h2 class="pole-popisek" style="margin-top:24px">3. Kontakt na tebe</h2>
          <div class="field-stack">
            <input class="field" type="text" name="jmeno" autocomplete="name"
                   placeholder="Jméno a příjmení" aria-label="Tvoje jméno a příjmení" required />
            <input class="field" type="email" name="email" autocomplete="email"
                   placeholder="E-mail" aria-label="Tvůj e-mail" required />
            <input class="field" type="tel" name="telefon" autocomplete="tel"
                   placeholder="Telefon (nepovinné)" aria-label="Tvůj telefon" />
          </div>
          <div class="souhlasy">
            ${souhlasSPodminkami('poukaz', 'poukaz', podminky, nabidka.map((p) => p.prodavajici), vybrany.prodavajici)}
          </div>
          <input class="past" type="text" name="web" tabindex="-1" autocomplete="off" aria-hidden="true" />
          <div class="sumline" style="margin-top:22px">
            <span data-souhrn-popis></span>
            <span class="sumline__total" data-souhrn-cena>${escHtml(koruny(vybrany.cena_hal))}</span>
          </div>
          <div style="margin-top:18px">
            <button class="btn btn--primary btn--block" type="submit" data-odeslat>Objednat poukaz</button>
          </div>
          <p class="poptavka__stav" data-stav role="alert"></p>
          <p class="fineprint"><span data-souhrn-prodavajici>${escHtml(vetaPodCenou(vybrany))}</span> Poukaz platí ${escHtml(platnost)} měsíců od zaplacení.</p>
        </aside>
      </form>`;

    res.type('html').send(
      await stranka({
        stranka: 'poukaz',
        cesta: '/darkovy-poukaz',
        titulek: 'Dárkový poukaz — LSD',
        popis: uvod || 'Dárkový poukaz na tandemový seskok nebo kurz.',
        obsah: `
          <div class="container section--first">
            <h1 class="display" style="margin-bottom:18px">Dárkový poukaz</h1>
            ${uvod ? `<p class="lead" style="margin-bottom:34px">${escHtml(uvod)}</p>` : ''}
            ${formular ?? `<div class="box"><p class="prose" style="margin-bottom:22px">
                Poukazy teď přes web neprodáváme. Napiš nám a domluvíme se.
              </p><a class="btn btn--primary" href="/kontakt">Napsat nám</a></div>`}
          </div>`,
      })
    );
  })
);

function telo(poukaz, { platba, pravidla, prodavajici, odkazPodminek }) {
  const nadpis = (eyebrow, text) =>
    `<p class="eyebrow">${eyebrow} ${escHtml(poukaz.cislo)}</p>
     <h1 class="display" style="margin-bottom:18px">${text}</h1>`;

  if (poukaz.stav === 'objednany') {
    return `${nadpis('Objednávka', 'Poukaz máš objednaný')}
      <p class="lead">${escHtml(popisPoukazu(poukaz))} za ${escHtml(koruny(poukaz.cena_hal))}.</p>
      ${blokPlatby(platba, poukaz.splatnost) || `<div class="box"><p class="prose" style="margin:0">
          Platební údaje ti pošleme osobně, ozveme se ti co nejdřív.
        </p></div>`}
      <p class="prose" style="margin-top:22px">
        Jakmile platbu přijmeme, najdeš poukaz k vytištění na téhle stránce.
        ${config.muzeZakaznikovi ? 'Odkaz na ni máš i v e-mailu.' : 'Ulož si ji prosím do záložek.'}
      </p>`;
  }

  if (poukaz.stav === 'zaplaceny') {
    const naKurz = poukaz.produkt_typ === 'kurz';
    const cil = naKurz ? `/kurz/${poukaz.produkt_slug}` : '/tandem';
    const prosly = jeProsly(poukaz);
    return `<div class="netisknout">
        ${nadpis('Poukaz', prosly ? 'Platnost poukazu vypršela' : 'Tady je tvůj poukaz')}
        ${prosly ? '<p class="lead">Ozvi se nám, domluvíme se, co s ním.</p>' : ''}
      </div>
      <article class="poukaz-list">
        ${nahledPoukazu(popisPoukazu(poukaz), poukaz.pro_koho)}
        <div class="poukaz-list__telo">
          ${poukaz.vzkaz ? `<p class="poukaz-list__vzkaz">${escHtml(poukaz.vzkaz)}</p>` : ''}
          <div class="poukaz-list__kod">
            <span>Kód poukazu</span><strong>${escHtml(formatujKod(poukaz.kod))}</strong>
          </div>
          <p>Platí do <strong>${escHtml(formatujDatum(poukaz.platnost_do))}</strong>.
            ${poukaz.produkt_typ === 'poukaz'
              ? 'Termín si domluvíš s námi.'
              : `Termín si vybereš na ${escHtml(config.url(cil).replace(/^https?:\/\//, ''))}
                 a kód zadáš do přihlášky.`}</p>
          ${odstavce(pravidla)}
          <p>Poukaz vydala ${escHtml(prodavajici.nazev)}${prodavajici.ico ? `, IČO ${escHtml(prodavajici.ico)}` : ''}.${
            odkazPodminek ? ` <a href="${escHtml(odkazPodminek)}" target="_blank" rel="noopener">Obchodní podmínky</a>` : ''}</p>
        </div>
      </article>
      ${prosly ? '' : `<div class="netisknout" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:22px">
        <button type="button" class="btn btn--primary" data-tisk>Vytisknout nebo uložit PDF</button>
        ${poukaz.produkt_typ === 'poukaz' ? '' : `<a class="btn btn--outline" href="${escHtml(cil)}">Vybrat termín</a>`}
      </div>`}`;
  }

  return poukaz.stav === 'uplatneny'
    ? `${nadpis('Poukaz', 'Poukaz je uplatněný')}
       <p class="lead">${escHtml(popisPoukazu(poukaz))}. Užij si to!</p>`
    : `${nadpis('Poukaz', 'Objednávka je zrušená')}
       <p class="lead">Kdyby to byl omyl, ozvi se nám.</p>
       <a class="btn btn--primary" href="/darkovy-poukaz">Objednat znovu</a>`;
}

// GET /poukaz/:cislo?t=token
//
// Špatný token i vymyšlené číslo dostanou stejnou odpověď.
router.get(
  '/poukaz/:cislo',
  asyncHandler(async (req, res) => {
    const poukaz = await nactiPoukazProKupujiciho(String(req.params.cislo), String(req.query.t ?? ''));
    res.set('Cache-Control', 'private, no-store');

    if (!poukaz) {
      return res.status(404).type('html').send(await stranka({
        stranka: 'poukaz-nenalezen',
        cesta: '/darkovy-poukaz',
        titulek: 'Poukaz se nepovedlo otevřít — LSD',
        popis: 'Odkaz na poukaz neplatí.',
        obsah: `
          <div class="container container--narrow section--first" style="text-align:center">
            <p class="eyebrow">404</p>
            <h1 class="display" style="margin-bottom:18px">Tenhle odkaz poukaz neotevře</h1>
            <p class="lead" style="margin-bottom:30px">
              Odkaz je dlouhý a patří k němu i část za otazníkem. Když nepomůže
              otevřít ho znovu, ozvi se nám s číslem poukazu.
            </p>
            <a class="btn btn--primary" href="/kontakt">Napsat nám</a>
          </div>`,
      }));
    }

    const [platba, pravidla, prodavajici, { podminky }] = await Promise.all([
      platbaPoukazu(poukaz),
      hodnota('poukazy.text_na_poukazu'),
      nactiProdavajiciho(prodavajiciZaznamu(poukaz)),
      nactiTextySouhlasu(),
    ]);
    res.type('html').send(await stranka({
      stranka: 'poukaz-detail',
      cesta: `/poukaz/${poukaz.cislo}`,
      titulek: `Poukaz ${poukaz.cislo} — LSD`,
      popis: 'Dárkový poukaz.',
      obsah: `<div class="container container--narrow section--first">${telo(poukaz, {
            platba, pravidla, prodavajici, odkazPodminek: podminky[prodavajici.klic].odkaz,
          })}</div>`,
    }));
  })
);

export default router;
