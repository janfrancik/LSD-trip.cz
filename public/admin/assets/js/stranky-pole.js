// public/admin/assets/js/stranky-pole.js
//
// Pole editoru stránek. Kreslí se podle popisu ze serveru (src/stranky/registr.js),
// takže nový typ sekce se v administraci objeví sám.
//
// Každé pole má klíč „sekce.<id>.<pole>“, u seznamů „…<pole>.<pořadí>.<pole>“.
// Stejný klíč má chyba ze serveru, podle něj se ukáže u správného vstupu.

import { esc } from './ui.js';

const PRIJIMANE_TYPY = 'image/jpeg,image/png,image/webp';

const idPole = (klic) => `pole-${klic.replace(/\./g, '-')}`;

const dodatek = (pole) => {
  if (pole.povinne) return '';
  return ` <span class="text-faint">(${pole.spolecne ? 'prázdné = společný text' : 'nepovinné'})</span>`;
};

function obal(klic, pole, vnitrek) {
  return `<div class="pole-skupina" data-pole="${esc(klic)}">
      <label class="pole-skupina__popisek" for="${idPole(klic)}">${esc(pole.popisek)}${dodatek(pole)}</label>
      ${vnitrek}
      ${pole.napoveda ? `<div class="pole-skupina__napoveda">${esc(pole.napoveda)}</div>` : ''}
      <div class="pole-skupina__chyba" role="alert" hidden></div>
    </div>`;
}

function atributy(klic, pole) {
  return `class="pole" id="${idPole(klic)}" data-klic="${esc(klic)}"${pole.max ? ` maxlength="${pole.max}"` : ''}${
    pole.zastupny ? ` placeholder="${esc(pole.zastupny)}"` : ''}`;
}

function nabidkaUdaju(klic, { udaje }) {
  return `<select class="pole text-lista__udaj" data-udaj="${esc(klic)}" aria-label="Vložit údaj z Nabídky">
      <option value="">Údaj z Nabídky…</option>
      ${udaje.map((u) => `<option value="${esc(u.jmeno)}">${esc(u.popisek)}: ${esc(u.hodnota ?? 'není vyplněno')}</option>`).join('')}
    </select>`;
}

function poleText(klic, pole, hodnota, popis) {
  const tlacitko = (druh, napis, nazev) =>
    `<button type="button" class="btn btn--obrys btn--maly" data-format="${druh}" data-cil="${esc(klic)}" aria-label="${nazev}" title="${nazev}">${napis}</button>`;
  return obal(klic, pole, `
      <div class="text-lista">
        ${tlacitko('tucne', '<strong>B</strong>', 'Tučně')}
        ${tlacitko('odkaz', 'Odkaz', 'Vložit odkaz')}
        ${tlacitko('odrazky', '• Odrážky', 'Udělat odrážky')}
        ${pole.udaje ? nabidkaUdaju(klic, popis) : ''}
      </div>
      <textarea ${atributy(klic, pole)} rows="${pole.max > 1000 ? 6 : 3}">${esc(hodnota)}</textarea>`);
}

function poleRadek(klic, pole, hodnota, popis) {
  return obal(klic, pole, `
      <input type="text" ${atributy(klic, pole)} value="${esc(hodnota)}" />
      ${pole.udaje ? `<div class="text-lista text-lista--pod">${nabidkaUdaju(klic, popis)}</div>` : ''}`);
}

function poleOdkaz(klic, pole, hodnota, { odkazy }) {
  return obal(klic, pole, `
      <input type="text" ${atributy(klic, pole)} value="${esc(hodnota)}" list="${idPole(klic)}-nabidka"
             placeholder="/kontakt nebo https://…" autocapitalize="off" spellcheck="false" />
      <datalist id="${idPole(klic)}-nabidka">${
        Object.entries(odkazy).map(([adresa, nazev]) => `<option value="${esc(adresa)}">${esc(nazev)}</option>`).join('')}</datalist>`);
}

function poleVyber(klic, pole, hodnota) {
  return obal(klic, { ...pole, povinne: true }, `<select ${atributy(klic, pole)}>${
    Object.entries(pole.moznosti).map(([h, napis]) =>
      `<option value="${esc(h)}"${h === hodnota ? ' selected' : ''}>${esc(napis)}</option>`).join('')}</select>`);
}

function poleFotka(klic, pole, hodnota, popis) {
  const adresa = hodnota && (hodnota.vestavena ? popis.vestavene_fotky[hodnota.vestavena] : popis.fotky[hodnota.soubor_id]);
  return `<div class="pole-skupina fotka" data-pole="${esc(klic)}">
      <span class="pole-skupina__popisek">${esc(pole.popisek)}${dodatek(pole)}</span>
      ${hodnota ? `<div class="fotka__obrazek">${adresa
        ? `<img src="${esc(adresa)}" alt="" loading="lazy" />`
        : '<p class="fotka__ztracena">Fotka už neexistuje. Nahraj ji prosím znovu.</p>'}</div>
      <label class="pole-skupina__popisek" for="${idPole(klic)}">Co je na fotce</label>
      <input type="text" class="pole" id="${idPole(klic)}" data-klic="${esc(klic)}.alt" maxlength="255"
             value="${esc(hodnota.alt)}" placeholder="Např. Instruktor s účastníkem po přistání" />
      <div class="pole-skupina__napoveda">Přečte ho čtečka pro nevidomé a ukáže se, když se fotka nenačte.</div>` : ''}
      <div class="pole-skupina__chyba" role="alert" hidden></div>
      <div class="tlacitka-vedle">
        <input type="file" data-soubor="${esc(klic)}" accept="${PRIJIMANE_TYPY}" hidden />
        <button type="button" class="btn btn--obrys btn--maly" data-nahrat="${esc(klic)}">${hodnota ? 'Vyměnit fotku' : 'Nahrát fotku'}</button>
        ${hodnota && !pole.povinne
          ? `<button type="button" class="btn btn--obrys btn--maly" data-odebrat-fotku="${esc(klic)}">Odebrat fotku</button>` : ''}
      </div>
      ${pole.napoveda ? `<div class="pole-skupina__napoveda">${esc(pole.napoveda)}</div>` : ''}
    </div>`;
}

function poleSeznam(klic, pole, polozky, popis) {
  const radek = (p, i) => `<div class="polozka">
      <div class="polozka__hlava">
        <span class="polozka__cislo">${esc(pole.jedna)} ${i + 1}</span>
        <div class="polozka__akce">
          <button type="button" class="btn btn--obrys btn--maly" data-polozka-posun="-1" data-seznam="${esc(klic)}" data-poradi="${i}"
                  ${i === 0 ? 'disabled' : ''} aria-label="${esc(pole.jedna)} ${i + 1}: posunout nahoru">↑</button>
          <button type="button" class="btn btn--obrys btn--maly" data-polozka-posun="1" data-seznam="${esc(klic)}" data-poradi="${i}"
                  ${i === polozky.length - 1 ? 'disabled' : ''} aria-label="${esc(pole.jedna)} ${i + 1}: posunout dolů">↓</button>
          <button type="button" class="btn btn--obrys btn--maly" data-polozka-smazat data-seznam="${esc(klic)}" data-poradi="${i}"
                  aria-label="${esc(pole.jedna)} ${i + 1}: smazat">✕</button>
        </div>
      </div>
      ${htmlPoli(pole.pole, p, `${klic}.${i}`, popis)}
    </div>`;
  return `<div class="pole-skupina" data-pole="${esc(klic)}">
      <span class="pole-skupina__popisek">${esc(pole.popisek)}</span>
      ${pole.napoveda ? `<div class="pole-skupina__napoveda">${esc(pole.napoveda)}</div>` : ''}
      <div class="polozky">${polozky.map(radek).join('')}</div>
      <div class="pole-skupina__chyba" role="alert" hidden></div>
      ${polozky.length < pole.max
        ? `<button type="button" class="btn btn--obrys btn--maly polozky__pridat" data-polozka-pridat="${esc(klic)}">+ ${esc(pole.pridat)}</button>` : ''}
    </div>`;
}

const KRESLENI = {
  radek: poleRadek, text: poleText, odkaz: poleOdkaz, vyber: poleVyber, fotka: poleFotka, seznam: poleSeznam,
};

export function htmlPoli(pole, data, predpona, popis) {
  return Object.entries(pole)
    .map(([jmeno, p]) => KRESLENI[p.typ](`${predpona}.${jmeno}`, p, data[jmeno], popis))
    .join('');
}

/** Prázdná data sekce nebo položky seznamu. */
export function prazdnaData(pole) {
  return Object.fromEntries(Object.entries(pole).map(([jmeno, p]) => {
    if (p.typ === 'fotka') return [jmeno, null];
    if (p.typ === 'seznam') return [jmeno, p.min ? [prazdnaData(p.pole)] : []];
    return [jmeno, p.vychozi ?? ''];
  }));
}

// ------------------------------------------------------ úpravy textu v poli

/** Vloží text na místo kurzoru a oznámí změnu, jako by ho člověk napsal. */
export function vlozDoPole(vstup, text, vyber = null) {
  const od = vstup.selectionStart ?? vstup.value.length;
  const doKonce = vstup.selectionEnd ?? od;
  vstup.setRangeText(text, od, doKonce, 'end');
  if (vyber) vstup.setSelectionRange(od + vyber[0], od + vyber[1]);
  vstup.focus();
  vstup.dispatchEvent(new Event('input', { bubbles: true }));
}

export function vybranyText(vstup) {
  return vstup.value.slice(vstup.selectionStart, vstup.selectionEnd);
}

export function ztucni(vstup) {
  const text = vybranyText(vstup).trim() || 'tučný text';
  vlozDoPole(vstup, `**${text}**`, [2, 2 + text.length]);
}

/** Z vybraných řádků (nebo z řádku s kurzorem) udělá odrážky, podruhé je zruší. */
export function prepniOdrazky(vstup) {
  const { value } = vstup;
  const od = value.lastIndexOf('\n', vstup.selectionStart - 1) + 1;
  const dalsi = value.indexOf('\n', vstup.selectionEnd);
  const doKonce = dalsi === -1 ? value.length : dalsi;
  const radky = value.slice(od, doKonce).split('\n');
  const jsou = radky.every((r) => r.startsWith('- '));
  vstup.setSelectionRange(od, doKonce);
  vlozDoPole(vstup, radky.map((r) => (jsou ? r.slice(2) : `- ${r}`)).join('\n'));
}
