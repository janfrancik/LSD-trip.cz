// src/web/formular.js
//
// Kousky stránek společné pro kurzy (src/web/kurzy.js) a nákup tandemu
// a poukazu (src/web/nakup.js). Chování přidává public/assets/js/kurz.js.

import { datum as formatujDatum } from '../cas.js';
import { koruny } from '../castka.js';
import { nactiNastaveni } from '../nastaveni.js';
import { PRODAVAJICI, podminkyProdavajiciho } from '../prodavajici.js';
import { vetaOPriplatku } from '../priplatky.js';
import { escHtml } from './layout.js';

const DNY = ['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'];

export function denVTydnu(iso) {
  const den = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).getUTCDay();
  return DNY[den === 0 ? 6 : den - 1];
}

// Čas na letišti se nikam nepřevádí - "08:00:00" je 8:00 (viz migraci 011).
function hodiny(cas) {
  if (!cas) return '';
  const [h, m] = String(cas).split(':');
  return `${Number(h)}:${m}`;
}

export function casTerminu(t) {
  if (t.popis_casu) return t.popis_casu;
  if (!t.cas_od) return '';
  return t.cas_do ? `${hodiny(t.cas_od)}–${hodiny(t.cas_do)}` : `od ${hodiny(t.cas_od)}`;
}

export function radekTerminu(t) {
  const plno = t.plno;
  const volno = t.volno === null ? 'bez omezení' : plno ? 'obsazeno' : `volno ${t.volno}`;
  return `<div class="termrow${plno ? ' termrow--full' : ''}">
      <span class="termrow__date">${escHtml(formatujDatum(t.datum))}</span>
      <span>
        <span class="termrow__type">${escHtml(denVTydnu(t.datum))}${casTerminu(t) ? ` · ${escHtml(casTerminu(t))}` : ''}</span>
        <span class="termrow__place">${escHtml(t.misto ?? '')}</span>
      </span>
      <span class="termrow__spots">${escHtml(volno)}</span>
      <span class="termrow__cta${plno ? ' termrow__cta--off' : ''}">${
        plno ? 'Obsazeno' : `${escHtml(t.cena_na_dotaz ? 'na dotaz' : koruny(t.cena_hal ?? 0))}`
      }</span>
    </div>`;
}

export async function nactiTextySouhlasu({ tandem = false } = {}) {
  const nastaveni = await nactiNastaveni();
  return {
    podminky: Object.fromEntries(
      Object.keys(PRODAVAJICI).map((firma) => [firma, podminkyProdavajiciho(nastaveni, firma)])
    ),
    gdpr: nastaveni['souhlasy.gdpr_text'],
    zdravi: nastaveni[tandem ? 'souhlasy.zdravi_tandem_text' : 'souhlasy.zdravi_text'],
  };
}

/**
 * Souhlas s podmínkami za každou firmu zvlášť, vidět je jen ten vybrané
 * položky. Zaškrtnutí u jedné firmy tak neplatí pro druhou.
 *
 * @param {'prihlaska'|'poukaz'} ucel  který z textů podmínek se použije
 */
export function souhlasSPodminkami(klic, ucel, podminky, firmy, aktivni) {
  return [...new Set(firmy)].map((firma) => `<div data-souhlas-firmy="${firma}"${firma === aktivni ? '' : ' hidden'}>
      ${souhlas(klic, podminky[firma][ucel], podminky[firma].odkaz)}
    </div>`).join('');
}

export function souhlas(klic, text, odkaz) {
  return `<label class="souhlas">
      <input type="checkbox" name="souhlas_${klic}" />
      <span>${escHtml(text)}${
        odkaz ? ` <a href="${escHtml(odkaz)}" target="_blank" rel="noopener">přečíst</a>` : ''
      }</span>
    </label>`;
}

// Řádek účastníka. Zaškrtnutí o prohlídce a souhlasu zástupce se ukazují
// jen tam, kde je kurz vyžaduje - jinak by to byl formulář plný otázek,
// které se daného kurzu netýkají.
function ucastnik(kurz, poradi, vetaPriplatku) {
  const p = kurz.pozadavky;
  return `<fieldset class="ucastnik" data-ucastnik>
      <legend class="ucastnik__legenda">Účastník <span data-cislo>${poradi}</span></legend>
      <div class="field-grid field-grid--tri">
        <input class="field" type="text" data-pole="jmeno" autocomplete="name"
               placeholder="Jméno a příjmení" aria-label="Jméno a příjmení účastníka" />
        <input class="field" type="date" data-pole="datum_narozeni"
               aria-label="Datum narození účastníka" title="Datum narození" />
        <input class="field" type="number" data-pole="vaha_kg" inputmode="numeric" min="20" max="300"
               placeholder="Hmotnost (kg)" aria-label="Hmotnost účastníka v kilogramech" />
      </div>
      <p class="ucastnik__napoveda">
        Datum narození potřebujeme kvůli věkovému limitu${
          p.souhlas_zastupce_do_let ? ' a souhlasu zákonného zástupce' : ''
        }, hmotnost kvůli vybavení${vetaPriplatku ? ' a příplatku' : ''}. ${escHtml(vetaPriplatku || 'Nic dalšího z nich nepočítáme.')}
      </p>
      ${p.lekarska_prohlidka
        ? `<label class="souhlas souhlas--maly">
             <input type="checkbox" data-pole="doklada_prohlidku" />
             <span>Lékařskou prohlídku doložím na místě.</span>
           </label>`
        : ''}
      ${p.souhlas_zastupce_do_let
        ? `<label class="souhlas souhlas--maly">
             <input type="checkbox" data-pole="zajisti_souhlas_zastupce" />
             <span>Je mi méně než ${p.souhlas_zastupce_do_let} let — zajistím písemný souhlas obou rodičů nebo zákonných zástupců.</span>
           </label>`
        : ''}
      <div class="ucastnik__akce">
        <button type="button" class="btn btn--outline btn--sm" data-odebrat hidden>Odebrat účastníka</button>
      </div>
    </fieldset>`;
}

function vyberVarianty(varianty, vybrana) {
  if (varianty.length < 2) return '';
  return `<fieldset class="volby" aria-label="Varianta">
      <legend class="pole-popisek">Varianta</legend>
      <div class="voucher-opts">
        ${varianty.map((v, i) => volba({
          jmeno: 'varianta', hodnota: v.slug, nazev: v.nazev, poznamka: v.perex,
          cena: v.cena_na_dotaz || v.cena_hal == null ? null : v.cena_hal,
          vybrano: vybrana ? v.slug === vybrana : i === 0, prodavajici: v.prodavajiciVeta, firma: v.prodavajici,
        })).join('')}
      </div>
    </fieldset>`;
}

/** Velká klikací volba s cenou: varianta tandemu, zážitek na poukaz. */
export function volba({ jmeno, hodnota: klic, nazev, poznamka, cena, vybrano, prodavajici = '', firma = '' }) {
  return `<label class="voucher-opt">
      <input type="radio" name="${jmeno}" value="${escHtml(klic)}" data-cena="${cena ?? ''}"
             data-nazev="${escHtml(nazev)}" data-prodavajici="${escHtml(prodavajici)}" data-firma="${escHtml(firma)}"${vybrano ? ' checked' : ''} />
      <span>
        <span class="voucher-opt__title">${escHtml(nazev)}</span>
        ${poznamka ? `<span class="voucher-opt__note">${escHtml(poznamka)}</span>` : ''}
      </span>
      <span class="voucher-opt__price">${cena == null ? 'na dotaz' : escHtml(koruny(cena))}</span>
    </label>`;
}

/**
 * Přihláška na termín, společná pro kurz i tandem.
 *
 * @param {object} kurz     produkt, jehož limity se ve formuláři připomínají
 * @param {Array}  volne    termíny s volným místem
 * @param {object} souhlasy
 * @param {object} [volby]
 * @param {Array}  [volby.varianty]   víc než jedna = člověk si vybírá variantu
 * @param {number} [volby.terminId]   předvybraný termín
 * @param {string} [volby.varianta]   předvybraná varianta
 * @param {string} [volby.prodavajici] věta o tom, kdo prodává
 * @param {object} [volby.priplatky]   sazby příplatku podle hmotnosti, jen u tandemu
 */
export function formularPrihlasky(kurz, volne, souhlasy, volby = {}) {
  const {
    varianty = [], terminId = null, varianta = null, nadpis = 'Přihláška na kurz',
    prodavajici = '', priplatky = null,
  } = volby;
  const vetaPriplatku = priplatky ? vetaOPriplatku(priplatky) : '';
  const firma = (varianty.find((v) => v.slug === varianta) ?? varianty[0] ?? kurz).prodavajici;
  return `<section class="box" id="prihlaska">
      <h2 class="subhead" style="margin-bottom:10px">${escHtml(nadpis)}</h2>
      <p class="prose" style="margin-bottom:24px">
        Místo ti hned podržíme a ozveme se s potvrzením.
      </p>

      <form class="poptavka" data-prihlaska data-kurz="${escHtml(kurz.nazev)}"${
        priplatky ? ` data-priplatky="${escHtml(JSON.stringify(priplatky))}"` : ''} novalidate>
        <label class="pole-popisek" for="prihlaska-termin">Termín</label>
        <select class="field" id="prihlaska-termin" name="termin_id" aria-label="Termín">
          ${volne
            .map(
              (t) =>
                `<option value="${t.id}" data-produkt="${escHtml(t.kurz_slug)}" data-cena="${
                  t.cena_na_dotaz ? '' : t.cena_hal ?? ''
                }"${t.id === terminId ? ' selected' : ''}>${escHtml(denVTydnu(t.datum))} ${escHtml(formatujDatum(t.datum))}${
                  casTerminu(t) ? ` · ${escHtml(casTerminu(t))}` : ''
                }${
                  t.misto ? ` · ${escHtml(t.misto)}` : ''
                }${t.volno !== null ? ` — volno ${t.volno}` : ''}</option>`
            )
            .join('')}
        </select>
        ${vyberVarianty(varianty, varianta)}

        <h3 class="pole-popisek">Kdo skáče</h3>
        <div data-ucastnici>${ucastnik(kurz, 1, vetaPriplatku)}</div>
        <button type="button" class="btn btn--outline btn--sm" data-pridat-ucastnika
                style="margin-bottom:22px">+ Další účastník</button>

        <h3 class="pole-popisek">Kontakt na tebe</h3>
        <div class="field-grid">
          <input class="field" type="text" name="jmeno" autocomplete="name"
                 placeholder="Jméno a příjmení" aria-label="Vaše jméno a příjmení" required />
          <input class="field" type="email" name="email" autocomplete="email"
                 placeholder="E-mail" aria-label="Váš e-mail" required />
          <input class="field" type="tel" name="telefon" autocomplete="tel"
                 placeholder="Telefon" aria-label="Váš telefon" />
          <input class="field" type="text" name="mesto" autocomplete="address-level2"
                 placeholder="Město" aria-label="Město" />
        </div>
        <textarea class="field" name="zprava" style="margin-top:14px;min-height:90px"
                  placeholder="Poznámka (cokoliv, co máme vědět)" aria-label="Poznámka"></textarea>

        <label class="pole-popisek" for="prihlaska-poukaz" style="margin-top:22px">Máš dárkový poukaz?</label>
        <input class="field" type="text" id="prihlaska-poukaz" name="poukaz_kod" maxlength="20"
               autocomplete="off" autocapitalize="characters" spellcheck="false"
               placeholder="Kód z poukazu, třeba ABCD-2345 (nepovinné)" />

        <div class="souhlasy">
          ${souhlasSPodminkami('vop', 'prihlaska', souhlasy.podminky, [firma, ...varianty.map((v) => v.prodavajici)], firma)}
          ${souhlas('gdpr', souhlasy.gdpr, null)}
          ${souhlas('zdravi', souhlasy.zdravi, null)}
        </div>

        <!-- Past na roboty: člověk pole nevidí, robot ho vyplní. -->
        <input class="past" type="text" name="web" tabindex="-1" autocomplete="off" aria-hidden="true" />

        <div class="sumline" style="margin-top:22px" data-souhrn hidden>
          <span data-souhrn-popis></span>
          <span class="sumline__total" data-souhrn-cena></span>
        </div>

        <div style="margin-top:20px">
          <button class="btn btn--primary" type="submit" data-odeslat>Odeslat přihlášku</button>
        </div>
        <p class="poptavka__stav" data-stav role="status"></p>
        ${prodavajici ? `<p class="fineprint" data-souhrn-prodavajici>${escHtml(prodavajici)}</p>` : ''}
      </form>
    </section>`;
}

/** Kam a kolik poslat. Bez vyplněného účtu v nastavení se blok nevykreslí. */
export function blokPlatby(platba, splatnost = null) {
  if (!platba) return '';
  const radek = (popisek, text) => `<div class="summary__row"><span>${popisek}</span><span>${escHtml(text)}</span></div>`;
  return `<section class="box platba">
      <h2 class="subhead" style="margin:0 0 14px">Platba převodem</h2>
      <div class="platba__obsah">
        <div>
          ${radek('Příjemce', platba.prijemce)}
          ${platba.ucet ? radek('Účet', platba.ucet) : ''}
          ${platba.iban ? radek('IBAN', platba.iban.replace(/(.{4})(?=.)/g, '$1 ')) : ''}
          ${radek('Variabilní symbol', platba.vs)}
          ${radek('Částka', koruny(platba.castka_hal))}
          ${splatnost ? radek('Zaplať do', formatujDatum(splatnost)) : ''}
        </div>
        ${platba.qr_svg
          ? `<div class="platba__qr">${platba.qr_svg}<span>Naskenuj v bankovní aplikaci</span></div>`
          : ''}
      </div>
    </section>`;
}
