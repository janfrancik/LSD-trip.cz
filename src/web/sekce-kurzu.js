// src/web/sekce-kurzu.js
//
// Přehled kurzů a stránka kurzu složené v administraci. Cena, termíny, limity
// a fotky karty jsou z Nabídky a Termínů, texty z editoru stránek.

import { datum as formatujDatum } from '../cas.js';
import { nactiSpolecne, doplnSpolecne } from '../stranky/spolecne.js';
import { nactiNabidkuPoukazu } from '../poukazy.js';
import { vetaOProdavajicim } from '../prodavajici.js';
import { escHtml } from './layout.js';
import { cenaHtml } from './cena.js';
import { nactiTextySouhlasu, formularPrihlasky, radekTerminu } from './formular.js';
import {
  fotka, podnadpis, tlacitko, pruhSNadpisem, pripravPodklady, viditelne, vykresliPodSebou,
} from './sekce.js';
import { radekHtml, textHtml } from './text.js';

const cenaPopis = (kurz) => cenaHtml(kurz, 'Cena na dotaz');
const podrobnosti = (kurz) => [kurz.delka_text, kurz.uroven_text].filter(Boolean);

// --------------------------------------------------------------- přehled

function kartaKurzu(kurz) {
  const obrazek = kurz.foto
    ? `<div class="card__media card__media--3-2" style="background-image:url(${escHtml(kurz.foto.url)})"` +
      ` role="img" aria-label="${escHtml(kurz.foto.alt || kurz.nazev)}"></div>`
    // Kurz bez fotky nemá nechat díru v mřížce - plocha zůstane, jen prázdná.
    : '<div class="card__media card__media--3-2 card__media--prazdna"></div>';

  const meta = podrobnosti(kurz);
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

function kartyKurzu(d, k) {
  const obsah = k.kurzy.length
    ? `<div class="cards">${k.kurzy.map(kartaKurzu).join('')}</div>`
    : `<div class="box" style="text-align:center">
        <h2 class="subhead" style="margin-bottom:10px">${escHtml(d.bez_nadpis)}</h2>
        ${textHtml(k.udaje(d.bez_text), 'prose')}
        ${tlacitko(d.bez_tlacitko, '/kontakt', 'btn--primary')}
      </div>`;
  return `${podnadpis(d.nadpis)}<div class="blok">${obsah}</div>`;
}

/** Obsah přehledu do <main>, hlavní nadpis a adresa fotky pro sdílení. */
export async function vykresliPrehled(obsah, kurzy) {
  const k = { kurzy, ...(await pripravPodklady(obsah, kurzy)) };
  const videt = viditelne(obsah);
  const uvod = videt.find((s) => s.typ === 'kurzy_uvod').data;
  const foto = fotka(uvod.fotka, k);
  const nadpis = foto ? '' : `${uvod.nadtitulek ? `<p class="eyebrow">${escHtml(uvod.nadtitulek)}</p>` : ''}
  <h1 class="display">${escHtml(uvod.nadpis)}</h1>`;

  return {
    html: `${foto ? pruhSNadpisem(foto, uvod) : ''}
<div class="container section--first">
  ${nadpis}
  ${uvod.text ? `<div class="uvod-kurzu">${textHtml(k.udaje(uvod.text), 'lead')}</div>` : ''}
  ${await vykresliPodSebou(videt, k, { kurzy_karty: kartyKurzu })}
</div>`,
    nadpis: uvod.nadpis,
    obrazek: foto?.url ?? null,
  };
}

// ---------------------------------------------------------- stránka kurzu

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

const SEKCE_KURZU = {
  kurz_pozadavky(d, k) {
    const vety = pozadavkyVety(k.kurz.pozadavky);
    const polozky = d.polozky.map((p) => k.udaje(p.text)).filter(Boolean);
    if (!vety.length && !polozky.length) return '';
    return `${podnadpis(d.nadpis)}
    ${vety.length ? `<p class="prose">${escHtml(vety.join(' '))}</p>` : ''}
    ${polozky.length ? `<div class="box blok"><div class="checklist">${
      polozky.map((p) => `<div>${radekHtml(p)}</div>`).join('')}</div></div>` : ''}`;
  },

  kurz_terminy(d, { kurz, udaje }) {
    return kurz.terminy.length
      ? `<h2 class="subhead" id="terminy">${escHtml(d.nadpis)}</h2>
    <div class="termlist">${kurz.terminy.slice(0, Number(d.pocet)).map(radekTerminu).join('')}</div>
    <div class="blok__pod">${textHtml(udaje(d.text), 'prose')}</div>`
      : `<h2 class="subhead" id="terminy">${escHtml(d.bez_nadpis)}</h2>
    ${textHtml(udaje(d.bez_text), 'prose')}`;
  },

  kurz_fotky(d, { kurz }) {
    return kurz.fotky.length > 1
      ? `${podnadpis(d.nadpis)}
    <div class="gallery blok">${kurz.fotky.map((f) => `<div class="gallery__item gallery__item--staticky">
      <div class="gallery__img" style="background-image:url(${escHtml(f.url)})" role="img" aria-label="${escHtml(f.alt || kurz.nazev)}"></div>
    </div>`).join('')}</div>`
      : '';
  },
};

async function tlacitkaKurzu(d, kurz, maVolno) {
  const lzeKoupit = (await nactiNabidkuPoukazu()).some((n) => n.slug === kurz.slug);
  const prihlaska = ['#prihlaska', d.tlacitko_prihlaska];
  const koupe = [`/darkovy-poukaz?na=${kurz.slug}`, d.tlacitko_koupit];
  const [hlavni, vedlejsi] = lzeKoupit
    ? [koupe, maVolno ? prihlaska : ['#poptavka', d.tlacitko_dotaz]]
    : [maVolno ? prihlaska : ['#poptavka', d.tlacitko_zajem], ['/kurzy', 'Všechny kurzy']];
  return { lzeKoupit, hlavni, vedlejsi };
}

async function ramecekSCenou(d, k) {
  const { kurz, volne } = k;
  const { lzeKoupit, hlavni, vedlejsi } = await tlacitkaKurzu(d, kurz, volne.length > 0);
  const volnychMist = volne.reduce((a, t) => a + (t.volno ?? 0), 0);
  const meta = podrobnosti(kurz);
  return `<aside class="panel panel--sticky">
    <h2 class="panel__label">${escHtml(d.nadpis)}</h2>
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
        <span class="variant__price">${volnychMist || '—'}</span>
      </div>
      <div class="variant__note">${
        volne.length
          ? `v ${volne.length} ${volne.length === 1 ? 'termínu' : 'termínech'}`
          : 'zatím bez vypsaného termínu'
      }</div>
    </div>
    ${tlacitko(hlavni[1], hlavni[0], 'btn--primary btn--block', 'margin-top:22px')}
    ${tlacitko(vedlejsi[1], vedlejsi[0], 'btn--outline btn--block', 'margin-top:10px')}
    ${lzeKoupit && d.text_koupit ? `<p class="fineprint">${radekHtml(k.udaje(d.text_koupit))}</p>` : ''}
  </aside>`;
}

function formularDotazuNaKurz(d, { kurz, volne, udaje }) {
  const moznost = (t) => {
    const den = escHtml(formatujDatum(t.datum));
    return `<option value="${den}${t.plno ? ' (obsazeno)' : ''}">${den}${
      t.misto ? ` · ${escHtml(t.misto)}` : ''}${t.plno ? ' — obsazeno' : ''}</option>`;
  };
  return `<section class="box" id="poptavka"${volne.length ? ' style="margin-top:22px"' : ''}>
    <h2 class="subhead" style="margin-bottom:10px">${escHtml(volne.length ? d.dotaz_nadpis : d.dotaz_nadpis_bez)}</h2>
    ${textHtml(udaje(d.dotaz_text), 'prose')}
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
          ${kurz.terminy.map(moznost).join('')}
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
  </section>`;
}

async function formularNaKurz({ kurz, volne }) {
  if (!volne.length) return '';
  const [souhlasy, prodavajici] = await Promise.all([nactiTextySouhlasu(), vetaOProdavajicim(kurz.prodavajici)]);
  return formularPrihlasky(kurz, volne, souhlasy, { prodavajici });
}

/**
 * Obsah stránky kurzu do <main> a adresa fotky pro sdílení (nebo null).
 * `spolecne` předává jen náhled rozdělaných společných textů.
 */
export async function vykresliKurz(obsah, kurz, spolecne) {
  const k = {
    kurz, volne: kurz.terminy.filter((t) => !t.plno), ...(await pripravPodklady(obsah, [kurz])),
  };
  const texty = spolecne ?? await nactiSpolecne();
  const videt = viditelne(obsah).map((s) => ({ ...s, data: doplnSpolecne(s, texty) }));
  const data = (typ) => videt.find((s) => s.typ === typ).data;
  const uvod = data('kurz_uvod');
  const prihlaseni = data('kurz_prihlaseni');
  const foto = fotka(uvod.fotka, k) ?? (kurz.foto && { url: kurz.foto.url, alt: kurz.foto.alt || kurz.nazev });

  return {
    html: `${pruhSNadpisem(foto, {
      nadtitulek: uvod.nadtitulek || kurz.stitek,
      nadpis: uvod.nadpis || kurz.nazev,
      podtitul: k.udaje(uvod.podtitul),
    })}

<div class="container section--first split">
  <div>
    ${await vykresliPodSebou(videt, k, SEKCE_KURZU)}
  </div>
  ${await ramecekSCenou(prihlaseni, k)}
</div>

<div class="container" style="padding-bottom:40px">
  ${await formularNaKurz(k)}
  ${formularDotazuNaKurz(prihlaseni, k)}
</div>`,
    obrazek: foto?.url ?? null,
  };
}
