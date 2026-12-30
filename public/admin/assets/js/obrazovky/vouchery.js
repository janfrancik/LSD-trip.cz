// Vouchery od jiných prodejců (Slevomat a další): seznam, import a karta.

import { api, dotaz } from '../api.js';
import {
  esc, datum, datumCas, sklon, prazdno, strankovani, hlaska, pole, ukazChybyPoli,
  formularModal, potvrd, PRODAVAJICI,
} from '../ui.js';
import { jdiNa, stav as globalniStav } from '../admin.js';

const filtr = { q: '', strana: 1, stav: '', prodejce: '' };

const STAVY = {
  neuplatneny: { popis: 'neuplatněný', stitek: 'stitek--hotovo' },
  uplatneny: { popis: 'uplatněný', stitek: 'stitek--spam' },
  prosly: { popis: 'prošlý', stitek: 'stitek--chyba' },
  storno: { popis: 'storno', stitek: 'stitek--chyba' },
};

const POHYBY = {
  import: 'Import ze souboru',
  uprava: 'Úprava',
  oprava_sluzby: 'Oprava služby',
  uplatneni: 'Uplatnění',
  vraceni: 'Vrácení uplatnění',
  storno: 'Storno',
};

export async function vykresli(koren, { parametr }) {
  if (parametr) return karta(koren, parametr);
  return seznam(koren);
}

function smiMenit() {
  return globalniStav.ja?.prava?.poukazy === 'menit';
}

function stitek(v) {
  const s = STAVY[v.prosly ? 'prosly' : v.stav];
  return `<span class="stitek ${s.stitek}">${esc(s.popis)}</span>`;
}

const voucheru = (pocet) => `${pocet} ${sklon(pocet, 'voucher', 'vouchery', 'voucherů')}`;

// ------------------------------------------------------------------- import

const naSlug = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Slevomat pojmenovává soubor podle služby, třeba „výcvik s 1 seskokem.csv“.
function sluzbaPodleSouboru(nazevSouboru, sluzby) {
  const soubor = naSlug(nazevSouboru);
  if (soubor.length < 5) return null;
  const shody = sluzby.filter((s) => `-${naSlug(s.nazev)}-`.includes(`-${soubor}-`));
  return shody.length === 1 ? shody[0] : null;
}

// Excel na Windows ukládá CSV i v kódování windows-1250.
async function prectiSoubor(soubor) {
  const bajty = await soubor.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bajty);
  } catch {
    return new TextDecoder('windows-1250').decode(bajty);
  }
}

function textNahledu(n) {
  const radky = [
    `<strong>Přibude ${voucheru(n.novych)}</strong> na „${esc(n.sluzba)}“.`,
    `Prodejce: ${esc(n.prodejce)}, prodává za: ${esc(PRODAVAJICI[n.prodavajici])}`,
    `První kódy: <span class="mono">${n.ukazka.map(esc).join(', ')}</span>`,
  ];
  if (n.uz_v_seznamu) radky.push(`Už v seznamu, přeskočí se: ${n.uz_v_seznamu}.`);
  if (n.opakovane) radky.push(`V souboru se opakují: ${n.opakovane}.`);
  if (n.ruzna_delka) {
    radky.push('<strong>Kódy nemají stejnou délku.</strong> Zkontroluj, že na prvním řádku není nadpis.');
  }
  return radky.join('<br />');
}

function importModal({ prodejci, sluzby }, poHotovu) {
  const nadoba = document.getElementById('modal');
  nadoba.innerHTML = `
    <div class="modal-pozadi" data-zavrit>
      <form class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-nadpis" novalidate>
        <h2 class="modal__nadpis" id="modal-nadpis">Nahrát vouchery</h2>
        <div class="pole-skupina" data-pole="soubor">
          <label class="pole-skupina__popisek" for="voucher-soubor">Soubor od prodejce (CSV)</label>
          <input class="pole" type="file" id="voucher-soubor" name="soubor" accept=".csv,.txt,text/csv,text/plain" />
          <div class="pole-skupina__napoveda">Na každém řádku jeden kód.</div>
          <div class="pole-skupina__chyba" hidden></div>
        </div>
        ${pole({ klic: 'prodejce_id', popisek: 'Kdo je prodává', typ: 'vyber',
          moznosti: prodejci.map((p) => ({ hodnota: p.id, popis: p.nazev })) })}
        ${pole({ klic: 'produkt_id', popisek: 'Na co jsou', typ: 'vyber',
          moznosti: [{ hodnota: '', popis: 'Vyber službu' },
            ...sluzby.map((s) => ({ hodnota: s.id, popis: s.nazev }))] })}
        ${pole({ klic: 'platnost_do', popisek: 'Platí do', typ: 'datum',
          napoveda: 'Nepovinné. Vyplň, když ti prodejce platnost řekl.' })}
        <div class="modal__akce">
          <button type="button" class="btn btn--obrys" data-ne>Zrušit</button>
          <button type="submit" class="btn btn--hlavni">Zkontrolovat</button>
        </div>
      </form>
    </div>`;

  const form = nadoba.querySelector('form');
  const vstup = (jmeno) => form.querySelector(`[name="${jmeno}"]`);
  const zavri = () => {
    nadoba.innerHTML = '';
    document.removeEventListener('keydown', naEsc);
  };
  const naEsc = (e) => { if (e.key === 'Escape') zavri(); };
  document.addEventListener('keydown', naEsc);
  form.querySelector('[data-ne]').addEventListener('click', zavri);
  nadoba.querySelector('[data-zavrit]').addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-zavrit')) zavri();
  });
  vstup('soubor').addEventListener('change', () => {
    const soubor = vstup('soubor').files[0];
    const sluzba = soubor && sluzbaPodleSouboru(soubor.name, sluzby);
    if (sluzba && !vstup('produkt_id').value) vstup('produkt_id').value = sluzba.id;
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const soubor = vstup('soubor').files[0];
    if (!soubor) {
      ukazChybyPoli(form, { soubor: 'Vyber soubor.' });
      return;
    }
    const tlacitko = form.querySelector('[type="submit"]');
    if (tlacitko.disabled) return;
    tlacitko.disabled = true;
    try {
      const telo = {
        prodejce_id: vstup('prodejce_id').value,
        produkt_id: vstup('produkt_id').value,
        platnost_do: vstup('platnost_do').value,
        nazev_souboru: soubor.name,
        obsah: await prectiSoubor(soubor),
      };
      const nahled = await api.post('/vouchery/import', { ...telo, nahled: true });
      zavri();
      if (!nahled.novych) {
        hlaska('Všechny kódy ze souboru už v seznamu jsou, nic nepřibylo.', 'varovani');
        return;
      }
      const ano = await potvrd({
        nadpis: 'Nahrát vouchery', text: textNahledu(nahled), potvrzeni: 'Nahrát', nebezpecne: false,
      });
      if (!ano) return;
      const hotovo = await api.post('/vouchery/import', telo);
      hlaska(`Nahráno: ${voucheru(hotovo.novych)}.`);
      poHotovu();
    } catch (chyba) {
      tlacitko.disabled = false;
      if (!form.isConnected || !ukazChybyPoli(form, chyba.detaily)) hlaska(chyba.message, 'chyba');
    }
  });
  vstup('soubor').focus();
}

async function novyProdejce(poHotovu) {
  const vstup = await formularModal({
    nadpis: 'Přidat prodejce',
    polia: [
      { klic: 'nazev', popisek: 'Název', povinne: true },
      { klic: 'prodavajici', popisek: 'Za koho prodává', typ: 'vyber', hodnota: 'helitour',
        moznosti: Object.entries(PRODAVAJICI).map(([hodnota, popis]) => ({ hodnota, popis })) },
      { klic: 'email', popisek: 'E-mail', typ: 'email' },
      { klic: 'telefon', popisek: 'Telefon', typ: 'telefon' },
    ],
    potvrzeni: 'Přidat',
  });
  if (!vstup) return;
  try {
    await api.post('/vouchery/prodejci', vstup);
    hlaska('Prodejce je v seznamu.');
    poHotovu();
  } catch (chyba) {
    hlaska(chyba.message, 'chyba');
  }
}

async function opravSluzbu(davka, sluzby, poHotovu) {
  const vstup = await formularModal({
    nadpis: 'Opravit službu',
    text: `Změní se neuplatněné vouchery ze souboru „${esc(davka.nazev_souboru)}“.`,
    polia: [{ klic: 'produkt_id', popisek: 'Na co jsou', typ: 'vyber', hodnota: davka.produkt_id,
      moznosti: sluzby.map((s) => ({ hodnota: s.id, popis: s.nazev })) }],
  });
  if (!vstup) return;
  try {
    const { zmeneno } = await api.patch(`/vouchery/importy/${davka.id}`, vstup);
    hlaska(`Opraveno: ${voucheru(zmeneno)}.`);
    poHotovu();
  } catch (chyba) {
    hlaska(chyba.message, 'chyba');
  }
}

// ------------------------------------------------------------------- seznam

async function seznam(koren) {
  const [data, moznosti] = await Promise.all([
    api.get('/vouchery' + dotaz(filtr)), api.get('/vouchery/moznosti'),
  ]);
  const filtruje = filtr.q || filtr.stav || filtr.prodejce;
  const volba = (hodnota, popis, vybrana) =>
    `<option value="${esc(hodnota)}"${String(vybrana) === String(hodnota) ? ' selected' : ''}>${esc(popis)}</option>`;

  koren.innerHTML = `
    <div class="panel__hlava" style="margin-bottom:14px">
      <h1 class="nadpis">Vouchery</h1>
      ${smiMenit() ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn--obrys" data-prodejce>Přidat prodejce</button>
        <button type="button" class="btn btn--hlavni" data-import>Nahrát vouchery</button>
      </div>` : ''}
    </div>

    <div class="filtr-radek">
      <select class="pole" id="filtr-stav" aria-label="Stav voucheru">
        <option value="">Každý stav</option>
        ${Object.entries(STAVY).map(([klic, s]) => volba(klic, s.popis, filtr.stav)).join('')}
      </select>
      <select class="pole" id="filtr-prodejce" aria-label="Prodejce">
        <option value="">Všichni prodejci</option>
        ${moznosti.prodejci.map((p) => volba(p.id, p.nazev, filtr.prodejce)).join('')}
      </select>
      <input class="pole" type="search" id="hledat" placeholder="Kód, jméno, telefon…"
             value="${esc(filtr.q)}" aria-label="Hledat ve voucherech" />
      <button type="button" class="btn btn--obrys" data-hledat>Hledat</button>
    </div>

    ${data.data.length === 0
      ? prazdno(filtruje ? 'Nic nenalezeno' : 'Zatím žádné vouchery',
          filtruje ? 'Zkus hledat jinak nebo zruš filtr.'
            : 'Nahraj soubor s kódy, který ti poslal Slevomat nebo jiný prodejce.')
      : `
      <div class="seznam">${data.data.map(radek).join('')}</div>
      <table class="tabulka">
        <thead><tr>
          <th>Kód</th><th>Na co</th><th>Prodejce</th><th>Zákazník</th><th>Platí do</th><th>Stav</th>
        </tr></thead>
        <tbody>${data.data.map(radekTabulky).join('')}</tbody>
      </table>`}

    ${strankovani(data)}

    ${moznosti.importy.length ? `
      <section class="sekce" style="margin-top:24px">
        <div class="sekce__hlava"><h2 class="sekce__nadpis">Nahrané soubory</h2></div>
        <div class="polozky">${moznosti.importy.map((i) => `
          <div class="polozka">
            <div class="sekce__udaj"><strong>${esc(i.nazev_souboru)}</strong> · ${esc(i.prodejce)} ·
              ${esc(i.sluzba)} · ${esc(voucheru(i.pocet_novych))}</div>
            <div class="sekce__napoveda">${esc(datumCas(i.created_at))}${
              i.uzivatel_jmeno ? ` · ${esc(i.uzivatel_jmeno)}` : ''}</div>
            ${smiMenit() ? `<button type="button" class="btn btn--obrys btn--maly" style="margin-top:8px"
              data-oprava="${i.id}">Opravit službu</button>` : ''}
          </div>`).join('')}</div>
      </section>` : ''}`;

  const obnov = () => seznam(koren);
  const hledat = () => {
    filtr.q = koren.querySelector('#hledat').value.trim();
    filtr.stav = koren.querySelector('#filtr-stav').value;
    filtr.prodejce = koren.querySelector('#filtr-prodejce').value;
    filtr.strana = 1;
    obnov();
  };
  koren.querySelector('[data-hledat]').addEventListener('click', hledat);
  koren.querySelector('#filtr-stav').addEventListener('change', hledat);
  koren.querySelector('#filtr-prodejce').addEventListener('change', hledat);
  koren.querySelector('#hledat').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') hledat();
  });
  koren.querySelectorAll('[data-strana]').forEach((b) =>
    b.addEventListener('click', () => {
      filtr.strana = Number(b.dataset.strana);
      obnov();
    })
  );
  koren.querySelectorAll('[data-otevrit]').forEach((b) =>
    b.addEventListener('click', () => jdiNa('vouchery/' + b.dataset.otevrit))
  );
  koren.querySelectorAll('[data-oprava]').forEach((b) =>
    b.addEventListener('click', () => opravSluzbu(
      moznosti.importy.find((i) => i.id === Number(b.dataset.oprava)), moznosti.sluzby, obnov))
  );
  koren.querySelector('[data-import]')?.addEventListener('click', () => importModal(moznosti, obnov));
  koren.querySelector('[data-prodejce]')?.addEventListener('click', () => novyProdejce(obnov));
}

function radek(v) {
  return `<div class="radek">
      <button type="button" data-otevrit="${v.id}" class="holy-radek">
        <span class="radek__hlava"><span class="radek__nazev mono">${esc(v.kod)}</span>${stitek(v)}</span>
        <span class="radek__meta">${esc(v.nazev_snapshot)} · ${esc(v.prodejce)}</span>
        <span class="radek__ukazka">${esc([v.jmeno, v.telefon, v.platnost_do && `do ${datum(v.platnost_do)}`]
          .filter(Boolean).join(' · '))}</span>
      </button>
    </div>`;
}

function radekTabulky(v) {
  return `<tr>
      <td class="tesne">
        <button type="button" data-otevrit="${v.id}" class="holy-text">
          <strong class="mono">${esc(v.kod)}</strong>
        </button>
      </td>
      <td>${esc(v.nazev_snapshot)}</td>
      <td class="tesne">${esc(v.prodejce)}</td>
      <td>${v.jmeno || v.telefon ? `${esc(v.jmeno ?? '')}<br /><span class="text-faint">${esc(v.telefon ?? '')}</span>` : '—'}</td>
      <td class="tesne">${v.platnost_do ? esc(datum(v.platnost_do)) : '—'}</td>
      <td class="tesne">${stitek(v)}</td>
    </tr>`;
}

// -------------------------------------------------------------------- karta

const AKCE = {
  uplatnit: {
    popis: 'Uplatnit', hlavni: true, hotovo: 'Voucher je uplatněný.',
    okno: () => ({
      nadpis: 'Uplatnit voucher',
      text: 'Tím se označí jen u nás. V systému prodejce ho uplatni zvlášť.',
      polia: [{ klic: 'poznamka', popisek: 'Poznámka', napoveda: 'Nepovinná, třeba termín a kdo skákal.' }],
      potvrzeni: 'Uplatnit',
    }),
  },
  upravit: {
    popis: 'Upravit', hotovo: 'Uloženo.',
    okno: (v) => ({
      nadpis: 'Údaje k voucheru',
      polia: [
        { klic: 'jmeno', popisek: 'Jméno zákazníka', hodnota: v.jmeno ?? '' },
        { klic: 'telefon', popisek: 'Telefon', typ: 'telefon', hodnota: v.telefon ?? '' },
        { klic: 'email', popisek: 'E-mail', typ: 'email', hodnota: v.email ?? '' },
        { klic: 'platnost_do', popisek: 'Platí do', typ: 'datum', hodnota: String(v.platnost_do ?? '').slice(0, 10) },
        { klic: 'poznamka', popisek: 'Poznámka', typ: 'textarea', hodnota: v.poznamka ?? '' },
      ],
    }),
  },
  vratit: {
    popis: 'Vrátit uplatnění', hotovo: 'Voucher jde znovu použít.',
    okno: () => ({
      nadpis: 'Vrátit uplatnění', text: 'Voucher půjde u nás znovu použít.', polia: [], potvrzeni: 'Vrátit',
    }),
  },
  storno: {
    popis: 'Storno', hotovo: 'Voucher je stornovaný.',
    okno: () => ({
      nadpis: 'Stornovat voucher', text: 'Voucher už nepůjde uplatnit. Storno se nedá vrátit.',
      polia: [{ klic: 'duvod', popisek: 'Důvod', povinne: true }], potvrzeni: 'Stornovat',
    }),
  },
};

function dostupneAkce(v) {
  if (!smiMenit()) return [];
  if (v.stav === 'uplatneny') return ['vratit', 'upravit'];
  if (v.stav === 'storno') return ['upravit'];
  return v.prosly ? ['upravit', 'storno'] : ['uplatnit', 'upravit', 'storno'];
}

async function karta(koren, id) {
  let v;
  try {
    v = await api.get(`/vouchery/${encodeURIComponent(id)}`);
  } catch (chyba) {
    koren.innerHTML = prazdno('Voucher nenalezen', chyba.message);
    return;
  }

  const kontakt = (hodnota, schema) =>
    (hodnota ? `<a href="${schema}:${esc(hodnota)}">${esc(hodnota)}</a><br />` : '');

  koren.innerHTML = `
    <button type="button" class="btn btn--obrys btn--maly" data-zpet style="margin-bottom:12px">← Vouchery</button>
    <div class="karta-termin">
      <div class="karta-hlavicka">
        <div class="karta-hlavicka__text">
          <h1 class="karta-hlavicka__nazev">${esc(v.nazev_snapshot)}</h1>
          <div class="karta-hlavicka__udaje">
            <span>Kód <strong class="mono">${esc(v.kod)}</strong></span>
            ${stitek(v)}
            <span>${v.platnost_do ? `Platí do ${esc(datum(v.platnost_do))}` : 'Platnost neznáme'}</span>
            <span>Prodává ${esc(PRODAVAJICI[v.prodavajici])} přes ${esc(v.prodejce)}</span>
          </div>
        </div>
        <div class="karta-hlavicka__akce">${dostupneAkce(v).map((klic) =>
          `<button type="button" class="btn ${AKCE[klic].hlavni ? 'btn--hlavni' : 'btn--obrys'} btn--maly"
                   data-akce="${klic}">${AKCE[klic].popis}</button>`).join('')}</div>
      </div>

      <div class="karta-sloupce">
        <section class="sekce">
          <div class="sekce__hlava"><h2 class="sekce__nadpis">Zákazník</h2></div>
          <p class="sekce__udaj">${v.jmeno || v.email || v.telefon
            ? `<strong>${esc(v.jmeno ?? '')}</strong><br />${kontakt(v.telefon, 'tel')}${kontakt(v.email, 'mailto')}`
            : 'Zatím nevíme, kdo voucher má. Doplň ho tlačítkem Upravit, až se ozve.'}</p>
          ${v.poznamka ? `<p class="sekce__udaj">${esc(v.poznamka)}</p>` : ''}
        </section>
        <section class="sekce">
          <div class="sekce__hlava"><h2 class="sekce__nadpis">Prodejce</h2></div>
          <p class="sekce__udaj"><strong>${esc(v.prodejce)}</strong><br />
            ${kontakt(v.prodejce_telefon, 'tel')}${kontakt(v.prodejce_email, 'mailto')}</p>
        </section>
        <section class="sekce">
          <div class="sekce__hlava"><h2 class="sekce__nadpis">Historie</h2></div>
          <div class="polozky">${v.pohyby.map((h) => `
            <div class="polozka">
              <div class="sekce__udaj">${esc(POHYBY[h.typ] ?? h.typ)}</div>
              ${h.poznamka ? `<div class="sekce__udaj">${esc(h.poznamka)}</div>` : ''}
              <div class="sekce__napoveda">${esc(datumCas(h.created_at))}${
                h.uzivatel_jmeno ? ` · ${esc(h.uzivatel_jmeno)}` : ''}</div>
            </div>`).join('')}</div>
        </section>
      </div>
    </div>`;

  koren.querySelector('[data-zpet]').addEventListener('click', () => jdiNa('vouchery'));
  koren.querySelectorAll('[data-akce]').forEach((b) =>
    b.addEventListener('click', () => proved(koren, v, b.dataset.akce))
  );
}

async function proved(koren, v, klic) {
  const akce = AKCE[klic];
  const vstup = await formularModal(akce.okno(v));
  if (!vstup) return;
  try {
    if (klic === 'upravit') await api.patch(`/vouchery/${v.id}`, vstup);
    else await api.post(`/vouchery/${v.id}/${klic}`, vstup);
    hlaska(akce.hotovo);
  } catch (chyba) {
    hlaska(chyba.message, 'chyba');
    return;
  }
  karta(koren, v.id);
}
