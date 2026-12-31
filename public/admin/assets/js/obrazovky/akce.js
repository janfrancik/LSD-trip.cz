// Cenové akce: seznam, vypsání nové a úprava.

import { api } from '../api.js';
import { esc, kc, datum, sklon, prazdno, hlaska, pole, ukazChybyPoli, potvrd } from '../ui.js';
import { isoDatum } from '../cas.js';
import { jdiNa, stav as globalniStav } from '../admin.js';

const STAVY = {
  bezi: { popis: 'běží', stitek: 'stitek--hotovo' },
  chysta_se: { popis: 'chystá se', stitek: 'stitek--prubeh' },
  skoncila: { popis: 'skončila', stitek: 'stitek--spam' },
};

const smiMenit = () => globalniStav.ja?.prava?.produkty === 'menit';
const stitek = (a) => `<span class="stitek ${STAVY[a.stav].stitek}">${STAVY[a.stav].popis}</span>`;
const den = (hodnota) => String(hodnota).slice(0, 10);
const osob = (pocet) => `${pocet} ${sklon(pocet, 'osoba', 'osoby', 'osob')}`;

export async function vykresli(koren, { parametr }) {
  const { data, nabidka } = await api.get('/promo-akce');
  if (parametr === 'nova' && smiMenit()) return formular(koren, null, nabidka);
  if (parametr) {
    const akce = data.find((a) => String(a.id) === parametr);
    if (akce && smiMenit() && akce.stav !== 'skoncila') return formular(koren, akce, nabidka);
    return jdiNa('akce', true);
  }
  return seznam(koren, data);
}

// ------------------------------------------------------------------- seznam

function cenaPolozky(p) {
  if (p.cena_hal == null) return `${esc(kc(p.bezna_hal))}, cena se nemění`;
  return `<s>${esc(kc(p.bezna_hal))}</s> <strong>${esc(kc(p.cena_hal))}</strong>`;
}

function karta(a) {
  const levneji = a.polozky.filter((p) => p.cena_hal != null && p.nejnizsi_hal < p.bezna_hal);
  return `<section class="sekce">
      <div class="sekce__hlava">
        <h2 class="sekce__nadpis">${esc(a.nazev)} ${stitek(a)}</h2>
        <p class="sekce__napoveda">${esc(datum(a.plati_od))} až ${esc(datum(a.plati_do))} včetně${
          a.ukonceno_at ? `, ukončená dřív ${esc(datum(a.ukonceno_at))}` : ''}</p>
      </div>
      <div class="polozky">${a.polozky.map((p) => `
        <div class="polozka"><div class="sekce__udaj">${esc(p.nazev)}: ${cenaPolozky(p)}</div></div>`).join('')}</div>
      ${a.darek ? `<p class="sekce__udaj">K nákupu navíc: <strong>${esc(a.darek)}</strong></p>` : ''}
      ${a.stav !== 'chysta_se' ? `<p class="sekce__udaj">Prodáno v akci: poukazy pro ${esc(osob(a.osob_poukazy))},
        přihlášky pro ${esc(osob(a.osob_prihlasky))}</p>` : ''}
      ${a.stav !== 'skoncila' && levneji.length ? `<p class="sekce__napoveda">Během 30 dnů před akcí to stálo i méně
        než dnešní běžná cena, proto web u ceny píše i tu nejnižší: ${
          levneji.map((p) => `${esc(p.nazev)} ${esc(kc(p.nejnizsi_hal))}`).join(', ')}.</p>` : ''}
      ${smiMenit() && a.stav !== 'skoncila' ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
        <button type="button" class="btn btn--obrys btn--maly" data-upravit="${a.id}">Upravit</button>
        ${a.stav === 'bezi'
          ? `<button type="button" class="btn btn--obrys btn--maly" data-ukoncit="${a.id}">Ukončit hned</button>`
          : `<button type="button" class="btn btn--obrys btn--maly" data-smazat="${a.id}">Smazat</button>`}
      </div>` : ''}
    </section>`;
}

function seznam(koren, akce) {
  koren.innerHTML = `
    <div class="panel__hlava" style="margin-bottom:14px">
      <h1 class="nadpis">Akce</h1>
      ${smiMenit() ? '<button type="button" class="btn btn--hlavni" data-nova>Vypsat akci</button>' : ''}
    </div>
    ${akce.length ? akce.map(karta).join('')
      : prazdno('Zatím žádná akce', 'Vypiš akci a web sám zlevní, co vybereš. Po jejím konci se ceny samy vrátí.')}`;

  const najdi = (id) => akce.find((a) => a.id === Number(id));
  const obnov = async () => seznam(koren, (await api.get('/promo-akce')).data);
  const proved = async (dotaz, volani, hotovo) => {
    if (!(await potvrd(dotaz))) return;
    try {
      await volani();
      hlaska(hotovo);
    } catch (chyba) {
      hlaska(chyba.message, 'chyba');
    }
    await obnov();
  };

  koren.querySelector('[data-nova]')?.addEventListener('click', () => jdiNa('akce/nova'));
  koren.querySelectorAll('[data-upravit]').forEach((b) =>
    b.addEventListener('click', () => jdiNa('akce/' + b.dataset.upravit)));
  koren.querySelectorAll('[data-ukoncit]').forEach((b) =>
    b.addEventListener('click', () => proved({
      nadpis: 'Ukončit akci', potvrzeni: 'Ukončit',
      text: `Na webu hned začnou platit běžné ceny. Kdo už z akce „${esc(najdi(b.dataset.ukoncit).nazev)}“
        objednal, tomu cena zůstane. Znovu spustit ji nejde, jen vypsat novou.`,
    }, () => api.post(`/promo-akce/${b.dataset.ukoncit}/ukoncit`), 'Akce skončila, platí běžné ceny.')));
  koren.querySelectorAll('[data-smazat]').forEach((b) =>
    b.addEventListener('click', () => proved({
      nadpis: 'Smazat akci', potvrzeni: 'Smazat',
      text: `Akce „${esc(najdi(b.dataset.smazat).nazev)}“ se nespustí.`,
    }, () => api.del(`/promo-akce/${b.dataset.smazat}`), 'Akce je smazaná.')));
}

// ----------------------------------------------------------------- formulář

function radekPolozky(p, vybrana) {
  return `<div class="polozka" data-polozka="${p.id}">
      <label class="prepinac">
        <input type="checkbox" class="zaskrtnuti" data-vybrat${vybrana ? ' checked' : ''} />
        <span class="prepinac__text">${esc(p.nazev)}<br /><span class="text-faint">běžně ${esc(kc(p.cena_hal))}${
          p.aktivni ? '' : ', na webu skryté'}</span></span>
      </label>
      <div data-cena${vybrana ? '' : ' hidden'} style="margin-top:10px">
        ${pole({ klic: `cena_${p.id}`, popisek: 'Cena v akci (Kč)', typ: 'cislo', min: 1,
          hodnota: vybrana?.cena_hal ? vybrana.cena_hal / 100 : '' })}
      </div>
    </div>`;
}

function formular(koren, akce, nabidka) {
  const bezi = akce?.stav === 'bezi';
  const vybrana = (id) => akce?.polozky.find((p) => p.produkt_id === id);

  koren.innerHTML = `
    <button type="button" class="btn btn--obrys btn--maly" data-zpet style="margin-bottom:12px">← Akce</button>
    <h1 class="nadpis" style="margin-bottom:14px">${akce ? 'Úprava akce' : 'Nová akce'}</h1>
    <form novalidate>
      <section class="sekce">
        ${pole({ klic: 'nazev', popisek: 'Název akce', hodnota: akce?.nazev ?? '', povinne: true,
          napoveda: 'Uvidí ho zákazníci, třeba Zimní akce.' })}
        ${bezi ? '' : pole({ klic: 'plati_od', popisek: 'Začíná', typ: 'datum', min: isoDatum(new Date()),
          hodnota: akce ? den(akce.plati_od) : isoDatum(new Date()) })}
        ${pole({ klic: 'plati_do', popisek: 'Poslední den akce', typ: 'datum', min: isoDatum(new Date()),
          hodnota: akce ? den(akce.plati_do) : '',
          napoveda: 'Platí do půlnoci. Rozhoduje den nákupu, ne den seskoku.' })}
        ${pole({ klic: 'text_web', popisek: 'Text na úvodní stránku', typ: 'textarea', hodnota: akce?.text_web ?? '',
          napoveda: 'Nepovinný, jedna věta.' })}
        ${pole({ klic: 'darek', popisek: 'Co je k nákupu navíc', hodnota: akce?.darek ?? '',
          napoveda: 'Nepovinné, třeba letecký křestní list. Zákazník to uvidí u ceny a ty u objednávky.' })}
      </section>

      <section class="sekce">
        <div class="sekce__hlava">
          <h2 class="sekce__nadpis">Co je v akci</h2>
          <p class="sekce__napoveda">${bezi
            ? 'Akce už běží, ceny měnit nejde. Pro jinou cenu ji ukonči a vypiš novou.'
            : 'Zaškrtni položky a napiš cenu. Bez ceny zůstane běžná a zákazník dostane jen to navíc. Termín s vlastní cenou se nezmění.'}</p>
        </div>
        <div data-pole="polozky"><div class="pole-skupina__chyba" hidden></div></div>
        <div class="polozky">${bezi
          ? akce.polozky.map((p) => `<div class="polozka"><div class="sekce__udaj">${esc(p.nazev)}: ${cenaPolozky(p)}</div></div>`).join('')
          : nabidka.map((p) => radekPolozky(p, vybrana(p.id))).join('')}</div>
      </section>

      <button type="submit" class="btn btn--hlavni btn--blok">${akce ? 'Uložit' : 'Vypsat akci'}</button>
    </form>`;

  const form = koren.querySelector('form');
  koren.querySelector('[data-zpet]').addEventListener('click', () => jdiNa('akce'));
  form.querySelectorAll('[data-polozka]').forEach((radek) => {
    radek.querySelector('[data-vybrat]').addEventListener('change', (e) => {
      radek.querySelector('[data-cena]').hidden = !e.target.checked;
      if (e.target.checked) radek.querySelector('input[type="number"]').focus();
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tlacitko = form.querySelector('[type="submit"]');
    if (tlacitko.disabled) return;
    const hodnota = (klic) => form.querySelector(`[name="${klic}"]`)?.value.trim() ?? '';
    const polozky = bezi
      ? akce.polozky.map((p) => ({ produkt_id: p.produkt_id, cena_hal: p.cena_hal }))
      : [...form.querySelectorAll('[data-polozka]')]
        .filter((radek) => radek.querySelector('[data-vybrat]').checked)
        .map((radek) => {
          const cena = hodnota(`cena_${radek.dataset.polozka}`);
          return { produkt_id: Number(radek.dataset.polozka), cena_hal: cena ? Math.round(Number(cena) * 100) : null };
        });
    const telo = {
      nazev: hodnota('nazev'), text_web: hodnota('text_web'), darek: hodnota('darek'),
      plati_od: bezi ? den(akce.plati_od) : hodnota('plati_od'), plati_do: hodnota('plati_do'), polozky,
    };
    tlacitko.disabled = true;
    try {
      const ulozena = akce ? await api.patch(`/promo-akce/${akce.id}`, telo) : await api.post('/promo-akce', telo);
      hlaska(ulozena.stav === 'bezi' ? 'Uloženo. Akce běží na webu.' : `Uloženo. Akce začne ${datum(ulozena.plati_od)}.`);
      jdiNa('akce');
    } catch (chyba) {
      tlacitko.disabled = false;
      if (!ukazChybyPoli(form, chyba.detaily)) hlaska(chyba.message, 'chyba');
      else form.querySelector('.pole-skupina__chyba:not([hidden])')?.scrollIntoView({ block: 'center' });
    }
  });
}
