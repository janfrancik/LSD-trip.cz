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
import { dnesniSlug } from '../adresy-kurzu.js';
import { hodnota } from '../nastaveni.js';
import { lzePlatitPrevodem } from '../platba-prevodem.js';
import { nactiSazbyPriplatku, vetaOPriplatku } from '../priplatky.js';
import {
  PRODAVAJICI_WEBU, vetaOProdavajicim, nactiProdavajiciho, prodavajiciZaznamu,
} from '../prodavajici.js';
import {
  nactiNabidkuPoukazu, nactiPoukazProKupujiciho, platbaPoukazu, popisPoukazu, formatujKod, jeProsly, MAX_OSOB,
} from '../poukazy.js';
import { STRANKY } from '../stranky/registr.js';
import { nactiZverejneny } from '../stranky/uloziste.js';
import { nactiUdaje, doplnUdaje } from '../stranky/udaje.js';
import { stranka, escHtml, odstavce } from './layout.js';
import { textHtml } from './text.js';
import {
  nactiTextySouhlasu, formularPrihlasky, souhlas, volba, blokPlatby,
} from './formular.js';

const router = express.Router();

// ------------------------------------------------------------------ tandem

function poptavkaTandemu(texty, maVoucher) {
  return `<section class="box" id="poptavka">
      <h2 class="subhead" style="margin-bottom:10px">${escHtml(texty.nadpis)}</h2>
      <div style="margin-bottom:24px">${textHtml(maVoucher ? texty.text_voucher : texty.text, 'prose')}</div>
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
                  placeholder="${maVoucher ? 'Kód voucheru a kdy by se ti to hodilo' : 'Kdy by se ti to hodilo a kolik vás bude?'}" aria-label="Zpráva"></textarea>
        <input class="past" type="text" name="web" tabindex="-1" autocomplete="off" aria-hidden="true" />
        <div style="margin-top:18px">
          <button class="btn btn--primary" type="submit" data-odeslat>${escHtml(texty.tlacitko)}</button>
        </div>
        <p class="poptavka__stav" data-stav role="status"></p>
      </form>
    </section>`;
}

/**
 * Stránka rezervace. Rozvržení je pevné, texty se mění v administraci
 * (sekce Stránky); náhled konceptu jde stejnou cestou.
 */
export async function strankaRezervace(obsah, { maVoucher = false, bezTerminu = false, terminId = null, varianta = null } = {}) {
  const [varianty, terminy] = await Promise.all([nactiVerejneKurzy('tandem'), nactiVerejneTerminy('tandem')]);
  const udaje = await nactiUdaje(varianty, { tandem: true });
  const texty = (typ) => Object.fromEntries(
    Object.entries(obsah.sekce.find((s) => s.typ === typ).data).map(([pole, text]) => [pole, doplnUdaje(text, udaje)])
  );
  const uvod = texty('rezervace_uvod');
  const volne = terminy.filter((t) => !t.plno);
  const lzeRezervovat = !bezTerminu && varianty.length > 0 && volne.length > 0;
  const produkt = lzeRezervovat ? await nactiVerejnyKurz(volne[0].kurz_slug, 'tandem') : null;

  return stranka({
    stranka: 'tandem',
    cesta: STRANKY['tandem-rezervace'].adresa,
    titulek: obsah.titulek,
    popis: obsah.popis,
    obsah: `
      <div class="container container--narrow section--first">
        <p class="eyebrow">Tandemový seskok</p>
        <h1 class="display" style="margin-bottom:18px">${escHtml(maVoucher ? uvod.nadpis_voucher : uvod.nadpis)}</h1>
        ${lzeRezervovat && uvod.text ? `<div style="margin-bottom:30px">${textHtml(uvod.text, 'lead')}</div>` : ''}
        ${produkt
          ? formularPrihlasky(produkt, volne, await nactiTextySouhlasu({ tandem: true }), {
              priplatky: await nactiSazbyPriplatku(),
              varianty,
              prodavajici: await vetaOProdavajicim(PRODAVAJICI_WEBU),
              terminId,
              varianta: varianty.find((v) => v.slug === varianta)?.slug ?? null,
              nadpis: 'Rezervace tandemu',
              maVoucher,
            })
          : poptavkaTandemu(texty('rezervace_bez_terminu'), maVoucher)}
        <div style="margin-top:26px">${textHtml(texty('rezervace_dole').text, 'prose')}</div>
      </div>`,
  });
}

// GET /tandem?termin=ID&varianta=slug&poukaz=1
// S poukaz=1 přichází z úvodu člověk, který už zaplaceno má: kód zadává jako první.
router.get(
  STRANKY['tandem-rezervace'].adresa,
  asyncHandler(async (req, res) => {
    res.type('html').send(await strankaRezervace(await nactiZverejneny('tandem-rezervace'), {
      maVoucher: req.query.poukaz === '1',
      terminId: Number(req.query.termin) || null,
      varianta: req.query.varianta,
    }));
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

/** Stránka s objednávkou poukazu. Texty se mění v administraci, náhled konceptu jde stejnou cestou. */
export async function strankaPoukazu(obsah, { na = '', bezNabidky = false } = {}) {
  const [nabidka, platnost, souhlasy, sazby, prodavajici, prevodem] = await Promise.all([
    bezNabidky ? [] : nactiNabidkuPoukazu(),
    hodnota('poukazy.platnost_mesicu'),
    nactiTextySouhlasu(),
    nactiSazbyPriplatku(),
    vetaOProdavajicim(PRODAVAJICI_WEBU),
    lzePlatitPrevodem(PRODAVAJICI_WEBU),
  ]);
  const podleSlugu = (slug) => slug && nabidka.find((p) => p.slug === slug);
  const texty = (typ) => obsah.sekce.find((s) => s.typ === typ).data;
  const uvod = texty('poukaz_uvod');
  const bez = texty('poukaz_bez_nabidky');
  const vybrany = podleSlugu(na) || podleSlugu(na && await dnesniSlug(na)) || nabidka[0];
  const vetaPriplatku = (p) => (p.typ === 'tandem' ? vetaOPriplatku(sazby) : '');

  const formular = vybrany && `
    <form class="split split--tight" data-poukaz novalidate>
      <div>
        <h2 class="pole-popisek">1. Vyber zážitek</h2>
        <div class="voucher-opts">
          ${nabidka.map((p) => volba({
            jmeno: 'slug', hodnota: p.slug, nazev: p.nazev, poznamka: p.perex,
            cena: p.cena_hal, akce: p.akce, vybrano: p === vybrany, dodatek: vetaPriplatku(p),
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
          ${souhlas('poukaz', souhlasy.poukaz, souhlasy.vopOdkaz)}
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
        <p class="fineprint"><span data-souhrn-dodatek>${escHtml(vetaPriplatku(vybrany))}</span>
          ${escHtml(prodavajici)} ${prevodem
            ? 'Zaplatíš v dalším kroku převodem.'
            : 'Teď nic neplatíš, platební údaje ti pošleme.'} Poukaz platí ${escHtml(platnost)} měsíců od zaplacení.</p>
      </aside>
    </form>`;

  return stranka({
    stranka: 'poukaz',
    cesta: STRANKY.poukaz.adresa,
    titulek: obsah.titulek,
    popis: obsah.popis,
    obsah: `
        <div class="container section--first">
          <h1 class="display" style="margin-bottom:18px">${escHtml(uvod.nadpis)}</h1>
          ${uvod.text ? `<div style="margin-bottom:34px">${textHtml(uvod.text, 'lead')}</div>` : ''}
          ${formular ?? `<div class="box"><div style="margin-bottom:22px">${textHtml(bez.text, 'prose')}</div>
            <a class="btn btn--primary" href="/kontakt">${escHtml(bez.tlacitko)}</a></div>`}
        </div>`,
  });
}

// GET /darkovy-poukaz?na=slug
router.get(
  STRANKY.poukaz.adresa,
  asyncHandler(async (req, res) => {
    res.type('html').send(await strankaPoukazu(await nactiZverejneny('poukaz'), { na: String(req.query.na ?? '') }));
  })
);

function telo(poukaz, { platba, pravidla, prodavajici }) {
  const nadpis = (eyebrow, text) =>
    `<p class="eyebrow">${eyebrow} ${escHtml(poukaz.cislo)}</p>
     <h1 class="display" style="margin-bottom:18px">${text}</h1>`;

  if (poukaz.stav === 'objednany') {
    return `${nadpis('Objednávka', 'Poukaz máš objednaný')}
      <p class="lead">${escHtml(popisPoukazu(poukaz))} za ${escHtml(koruny(poukaz.cena_hal))}.${
        poukaz.promo_akce_text ? ` ${escHtml(poukaz.promo_akce_text)}.` : ''}</p>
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
            prodavajici.odkazPodminek ? ` <a href="${escHtml(prodavajici.odkazPodminek)}" target="_blank" rel="noopener">Obchodní podmínky</a>` : ''}</p>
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

    const [platba, pravidla, prodavajici] = await Promise.all([
      platbaPoukazu(poukaz),
      hodnota('poukazy.text_na_poukazu'),
      nactiProdavajiciho(prodavajiciZaznamu(poukaz)),
    ]);
    res.type('html').send(await stranka({
      stranka: 'poukaz-detail',
      cesta: `/poukaz/${poukaz.cislo}`,
      titulek: `Poukaz ${poukaz.cislo} — LSD`,
      popis: 'Dárkový poukaz.',
      obsah: `<div class="container container--narrow section--first">${telo(poukaz, { platba, pravidla, prodavajici })}</div>`,
    }));
  })
);

export default router;
