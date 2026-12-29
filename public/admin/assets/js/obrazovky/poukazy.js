// Dárkové poukazy: prodej, seznam a karta poukazu.
//
// Prodej je jedno krátké okno. Povinné je jen na co poukaz je a kdo ho kupuje,
// zbytek má rozumnou výchozí hodnotu.

import { api, dotaz } from '../api.js';
import {
  esc, kc, datum, datumCas, sklon, prazdno, strankovani, hlaska, pole, ukazChybyPoli,
  formularModal, oDniDal, PRODAVAJICI,
} from '../ui.js';
import { jdiNa, stav as globalniStav } from '../admin.js';

const filtr = { q: '', strana: 1, stav: '' };

const STAVY = {
  objednany: { popis: 'čeká na platbu', stitek: 'stitek--nova' },
  zaplaceny: { popis: 'platný', stitek: 'stitek--hotovo' },
  prosly: { popis: 'prošlý', stitek: 'stitek--chyba' },
  uplatneny: { popis: 'uplatněný', stitek: 'stitek--spam' },
  storno: { popis: 'storno', stitek: 'stitek--chyba' },
};

const ZPUSOBY = { hotove: 'hotově', karta: 'kartou', prevod: 'převodem' };

const POHYBY = {
  objednavka: 'Objednávka',
  platba: 'Platba',
  uplatneni: 'Uplatnění',
  vraceni: 'Vrácení k dalšímu použití',
  prodlouzeni: 'Prodloužení platnosti',
  storno: 'Storno',
};

export async function vykresli(koren, { parametr }) {
  if (parametr) return karta(koren, parametr);
  return seznam(koren);
}

function smiMenit() {
  return globalniStav.ja?.prava?.poukazy === 'menit';
}

function stitek(p) {
  const s = STAVY[p.prosly ? 'prosly' : p.stav];
  return `<span class="stitek ${s.stitek}">${esc(s.popis)}</span>`;
}

function naCo(p) {
  return p.pocet_osob > 1
    ? `${p.nazev_snapshot} pro ${p.pocet_osob} ${sklon(p.pocet_osob, 'osobu', 'osoby', 'osob')}`
    : p.nazev_snapshot;
}

function hlasEmail(zaklad, email) {
  const dodatek = {
    odeslan: ' E-mail odešel.',
    ve_schrance: ' E-mail je v testovací schránce.',
    neodesel: ' E-mail se neodeslal, předej poukaz jinak.',
  }[email] ?? '';
  hlaska(zaklad + dodatek, email === 'neodesel' ? 'chyba' : undefined);
}

// ------------------------------------------------------------------ prodej

export async function novyProdej({ poHotovu = null } = {}) {
  let nabidka;
  try {
    nabidka = (await api.get('/poukazy/nabidka')).data;
  } catch (chyba) {
    hlaska(chyba.message, 'chyba');
    return;
  }
  if (!nabidka.length) {
    hlaska('V nabídce není nic s cenou. Doplň ji v Nabídce.', 'chyba');
    return;
  }

  // Dvojklik ani opakované odeslání po výpadku nesmí poukaz prodat dvakrát.
  const klic = crypto.randomUUID();
  const nadoba = document.getElementById('modal');
  nadoba.innerHTML = `
    <div class="modal-pozadi" data-zavrit>
      <form class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-nadpis" novalidate>
        <h2 class="modal__nadpis" id="modal-nadpis">Prodat poukaz</h2>
        ${pole({ klic: 'slug', popisek: 'Na co', typ: 'vyber',
          moznosti: nabidka.map((n) => ({ hodnota: n.slug, popis: `${n.nazev} — ${kc(n.cena_hal)}` })) })}
        ${pole({ klic: 'pocet_osob', popisek: 'Pro kolik lidí', typ: 'cislo', hodnota: 1, min: 1, max: 10 })}
        ${pole({ klic: 'jmeno', popisek: 'Kdo kupuje', povinne: true })}
        ${pole({ klic: 'email', popisek: 'E-mail', typ: 'email',
          napoveda: 'Nepovinný. Když ho vyplníš, pošleme na něj poukaz nebo platební údaje.' })}
        ${pole({ klic: 'zpusob_platby', popisek: 'Zaplaceno', typ: 'vyber', hodnota: 'hotove',
          moznosti: [
            { hodnota: 'hotove', popis: 'hotově' },
            { hodnota: 'karta', popis: 'kartou' },
            { hodnota: 'prevod', popis: 'převodem' },
            { hodnota: '', popis: 'ještě ne' },
          ] })}
        <details style="margin-bottom:14px">
          <summary style="cursor:pointer;padding:8px 0">Jméno na poukaz, vzkaz, telefon</summary>
          ${pole({ klic: 'pro_koho', popisek: 'Jméno na poukazu' })}
          ${pole({ klic: 'vzkaz', popisek: 'Vzkaz', typ: 'textarea' })}
          ${pole({ klic: 'telefon', popisek: 'Telefon kupujícího', typ: 'telefon' })}
        </details>
        <p class="sekce__udaj">Celkem <strong data-celkem></strong><br />
          Prodává <strong data-prodavajici></strong></p>
        <div class="modal__akce">
          <button type="button" class="btn btn--obrys" data-ne>Zrušit</button>
          <button type="submit" class="btn btn--hlavni">Prodat</button>
        </div>
      </form>
    </div>`;

  const form = nadoba.querySelector('form');
  const hodnota = (jmeno) => form.querySelector(`[name="${jmeno}"]`).value.trim();
  const zavri = () => {
    nadoba.innerHTML = '';
    document.removeEventListener('keydown', naEsc);
  };
  const naEsc = (e) => { if (e.key === 'Escape') zavri(); };
  document.addEventListener('keydown', naEsc);
  nadoba.querySelector('[data-ne]').addEventListener('click', zavri);
  nadoba.querySelector('[data-zavrit]').addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-zavrit')) zavri();
  });

  const prepocitej = () => {
    const vybrane = nabidka.find((n) => n.slug === hodnota('slug'));
    const cena = vybrane?.cena_hal ?? 0;
    form.querySelector('[data-prodavajici]').textContent = PRODAVAJICI[vybrane?.prodavajici] ?? '';
    form.querySelector('[data-celkem]').textContent = kc(cena * (Number(hodnota('pocet_osob')) || 0));
  };
  form.addEventListener('input', prepocitej);
  prepocitej();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tlacitko = form.querySelector('[type="submit"]');
    if (tlacitko.disabled) return;
    tlacitko.disabled = true;
    try {
      const poukaz = await api.post('/poukazy', {
        klic,
        slug: hodnota('slug'),
        pocet_osob: hodnota('pocet_osob'),
        jmeno: hodnota('jmeno'),
        email: hodnota('email'),
        telefon: hodnota('telefon'),
        pro_koho: hodnota('pro_koho'),
        vzkaz: hodnota('vzkaz'),
        zpusob_platby: hodnota('zpusob_platby'),
        poslat_email: Boolean(hodnota('email')),
      });
      zavri();
      hlasEmail(poukaz.kod ? 'Poukaz je hotový.' : 'Poukaz čeká na zaplacení.', poukaz.email);
      poHotovu?.();
      jdiNa(`poukazy/${poukaz.id}`);
    } catch (chyba) {
      tlacitko.disabled = false;
      if (!ukazChybyPoli(form, chyba.detaily)) hlaska(chyba.message, 'chyba');
    }
  });

  form.querySelector('[name="slug"]').focus();
}

// ------------------------------------------------------------------ seznam

async function seznam(koren) {
  const data = await api.get('/poukazy' + dotaz(filtr));

  koren.innerHTML = `
    <div class="panel__hlava" style="margin-bottom:14px">
      <h1 class="nadpis">Poukazy</h1>
      ${smiMenit() ? '<button type="button" class="btn btn--hlavni" data-novy>Prodat poukaz</button>' : ''}
    </div>

    <div class="filtr-radek">
      <select class="pole" id="filtr-stav" aria-label="Stav poukazu">
        <option value="">Každý stav</option>
        ${Object.entries(STAVY).map(([klic, s]) =>
          `<option value="${klic}"${filtr.stav === klic ? ' selected' : ''}>${esc(s.popis)}</option>`).join('')}
      </select>
      <input class="pole" type="search" id="hledat" placeholder="Kód, číslo, jméno, e-mail…"
             value="${esc(filtr.q)}" aria-label="Hledat v poukazech" />
      <button type="button" class="btn btn--obrys" data-hledat>Hledat</button>
    </div>

    ${data.data.length === 0
      ? prazdno(
          filtr.q || filtr.stav ? 'Nic nenalezeno' : 'Zatím žádné poukazy',
          filtr.q || filtr.stav ? 'Zkus hledat jinak nebo zruš filtr.'
            : 'Objednávky z webu se tu objeví samy. Poukaz prodaný na místě zapíšeš tlačítkem nahoře.'
        )
      : `
      <div class="seznam">${data.data.map(radek).join('')}</div>
      <table class="tabulka">
        <thead><tr>
          <th>Číslo</th><th>Na co</th><th>Kupující</th><th>Kód</th><th>Platí do</th><th>Cena</th><th>Stav</th>
        </tr></thead>
        <tbody>${data.data.map(radekTabulky).join('')}</tbody>
      </table>`}

    ${strankovani(data)}`;

  const hledat = () => {
    filtr.q = koren.querySelector('#hledat').value.trim();
    filtr.stav = koren.querySelector('#filtr-stav').value;
    filtr.strana = 1;
    seznam(koren);
  };
  koren.querySelector('[data-hledat]').addEventListener('click', hledat);
  koren.querySelector('#filtr-stav').addEventListener('change', hledat);
  koren.querySelector('#hledat').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') hledat();
  });
  koren.querySelectorAll('[data-strana]').forEach((b) =>
    b.addEventListener('click', () => {
      filtr.strana = Number(b.dataset.strana);
      seznam(koren);
    })
  );
  koren.querySelectorAll('[data-otevrit]').forEach((b) =>
    b.addEventListener('click', () => jdiNa('poukazy/' + b.dataset.otevrit))
  );
  koren.querySelector('[data-novy]')?.addEventListener('click', () => novyProdej());
}

function radek(p) {
  return `<div class="radek">
      <button type="button" data-otevrit="${p.id}"
              style="width:100%;background:none;border:0;padding:0;text-align:left;color:inherit;cursor:pointer">
        <span class="radek__hlava">
          <span class="radek__nazev">${esc(naCo(p))}</span>${stitek(p)}
        </span>
        <span class="radek__meta">${esc(p.zakaznik_jmeno)} · ${esc(kc(p.cena_hal))}</span>
        <span class="radek__ukazka">${esc(p.cislo)}${p.kod ? ` · ${esc(p.kod)}` : ''}${
          p.platnost_do ? ` · do ${esc(datum(p.platnost_do))}` : ''}</span>
      </button>
    </div>`;
}

function radekTabulky(p) {
  return `<tr>
      <td class="tesne">
        <button type="button" data-otevrit="${p.id}"
                style="background:none;border:0;padding:0;color:inherit;cursor:pointer;font:inherit">
          <strong class="mono">${esc(p.cislo)}</strong>
        </button>
      </td>
      <td>${esc(naCo(p))}${p.pro_koho ? `<br /><span class="text-faint">pro: ${esc(p.pro_koho)}</span>` : ''}</td>
      <td>${esc(p.zakaznik_jmeno)}<br /><span class="text-faint">${esc(p.zakaznik_email ?? '')}</span></td>
      <td class="tesne mono">${esc(p.kod ?? '—')}</td>
      <td class="tesne">${p.platnost_do ? esc(datum(p.platnost_do)) : '—'}</td>
      <td class="tesne">${esc(kc(p.cena_hal))}</td>
      <td class="tesne">${stitek(p)}</td>
    </tr>`;
}

// ------------------------------------------------------------------- karta

async function karta(koren, id) {
  let p;
  try {
    p = await api.get(`/poukazy/${id}`);
  } catch (chyba) {
    koren.innerHTML = prazdno('Poukaz nenalezen', chyba.message);
    return;
  }

  const tlacitko = (akce, popis, hlavni = false) =>
    `<button type="button" class="btn ${hlavni ? 'btn--hlavni' : 'btn--obrys'} btn--maly" data-akce="${akce}">${popis}</button>`;
  const akce = !smiMenit() ? [] : {
    objednany: [tlacitko('zaplaceno', 'Zaplaceno', true)],
    zaplaceny: [
      p.prosly ? '' : tlacitko('uplatnit', 'Uplatnit', true),
      tlacitko('prodlouzit', 'Prodloužit'),
    ],
    uplatneny: p.rezervace_id ? [] : [tlacitko('vratit', 'Vrátit uplatnění')],
    storno: [],
  }[p.stav];
  if (smiMenit() && ['objednany', 'zaplaceny'].includes(p.stav)) {
    if (p.zakaznik_email) akce.push(tlacitko('poslat', 'Poslat e-mailem'));
    akce.push(tlacitko('storno', 'Storno'));
  }

  koren.innerHTML = `
    <button type="button" class="btn btn--obrys btn--maly" data-zpet style="margin-bottom:12px">← Poukazy</button>

    <div class="karta-termin">
      <div class="karta-hlavicka">
        <div class="karta-hlavicka__text">
          <h1 class="karta-hlavicka__nazev">${esc(naCo(p))}</h1>
          <div class="karta-hlavicka__udaje">
            <span class="mono">${esc(p.cislo)}</span>
            ${stitek(p)}
            <span><strong>${esc(kc(p.cena_hal))}</strong></span>
            ${p.kod ? `<span>Kód <strong class="mono">${esc(p.kod)}</strong></span>` : ''}
            ${p.platnost_do ? `<span>Platí do ${esc(datum(p.platnost_do))}</span>` : ''}
            ${p.prodavajici ? `<span>Prodává ${esc(PRODAVAJICI[p.prodavajici])}</span>` : ''}
          </div>
        </div>
        <div class="karta-hlavicka__akce">
          ${['objednany', 'zaplaceny'].includes(p.stav)
            ? `<a class="btn btn--obrys btn--maly" href="${esc(p.odkaz)}" target="_blank" rel="noopener">${
                p.stav === 'zaplaceny' ? 'Vytisknout' : 'Stránka zákazníka'}</a>` : ''}
          ${akce.join('')}
        </div>
      </div>

      <div class="karta-sloupce">
        <section class="sekce">
          <div class="sekce__hlava"><h2 class="sekce__nadpis">Kupující</h2></div>
          <p class="sekce__udaj">
            <strong>${esc(p.zakaznik_jmeno)}</strong><br />
            ${p.zakaznik_email ? `<a href="mailto:${esc(p.zakaznik_email)}">${esc(p.zakaznik_email)}</a><br />` : ''}
            ${p.zakaznik_telefon ? `<a href="tel:${esc(p.zakaznik_telefon)}">${esc(p.zakaznik_telefon)}</a><br />` : ''}
            <span class="text-faint">${p.zdroj === 'web' ? 'objednáno na webu' : 'prodáno v administraci'}</span>
          </p>
          ${p.pro_koho ? `<p class="sekce__udaj">Pro: <strong>${esc(p.pro_koho)}</strong></p>` : ''}
          ${p.vzkaz ? `<p class="sekce__udaj">„${esc(p.vzkaz)}“</p>` : ''}
          ${p.rezervace_kod ? `<p class="sekce__udaj">Uplatněno na přihlášce
            <a href="/admin/prihlasky/${p.rezervace_id}" data-odkaz>${esc(p.rezervace_kod)}</a></p>` : ''}
        </section>

        <section class="sekce">
          <div class="sekce__hlava"><h2 class="sekce__nadpis">Historie</h2></div>
          <div class="polozky">${p.pohyby.map((h) => `
            <div class="polozka">
              <div class="sekce__udaj">${esc(POHYBY[h.typ] ?? h.typ)}${
                h.castka_hal ? ` <strong>${esc(kc(h.castka_hal))}</strong>` : ''}${
                h.zpusob_platby ? ` ${esc(ZPUSOBY[h.zpusob_platby])}` : ''}${
                h.rezervace_kod ? ` · ${esc(h.rezervace_kod)}` : ''}</div>
              ${h.poznamka ? `<div class="sekce__udaj">${esc(h.poznamka)}</div>` : ''}
              <div class="sekce__napoveda">${esc(datumCas(h.created_at))}${
                h.uzivatel_jmeno ? ` · ${esc(h.uzivatel_jmeno)}` : ''}</div>
            </div>`).join('')}</div>
        </section>
      </div>
    </div>`;

  koren.querySelector('[data-zpet]').addEventListener('click', () => jdiNa('poukazy'));
  koren.querySelectorAll('[data-akce]').forEach((b) =>
    b.addEventListener('click', () => proved(koren, p, b.dataset.akce))
  );
}

const AKCE = {
  zaplaceno: (p) => ({
    nadpis: 'Poukaz je zaplacený',
    text: `Přišlo ${esc(kc(p.cena_hal))}. Poukaz tím dostane kód a dá se uplatnit.`,
    polia: [
      { klic: 'zpusob_platby', popisek: 'Jak', typ: 'vyber', hodnota: 'prevod',
        moznosti: Object.entries(ZPUSOBY).map(([h, popis]) => ({ hodnota: h, popis })) },
      ...(p.zakaznik_email
        ? [{ klic: 'poslat_email', popisek: 'Poslat poukaz e-mailem', typ: 'prepinac', hodnota: true }] : []),
    ],
    potvrzeni: 'Zaplaceno', hotovo: 'Poukaz je zaplacený.',
  }),
  uplatnit: () => ({
    nadpis: 'Uplatnit poukaz',
    text: 'Použij, když člověk přišel s poukazem na místo. Kdo se hlásí na termín, zadá kód do přihlášky a uplatní se sám.',
    polia: [{ klic: 'poznamka', popisek: 'Poznámka', napoveda: 'Nepovinná, třeba kdo skákal.' }],
    potvrzeni: 'Uplatnit', hotovo: 'Poukaz je uplatněný.',
  }),
  vratit: () => ({
    nadpis: 'Vrátit uplatnění', text: 'Poukaz půjde znovu použít se stejným kódem.',
    polia: [], potvrzeni: 'Vrátit', hotovo: 'Poukaz jde znovu použít.',
  }),
  prodlouzit: (p) => ({
    nadpis: 'Prodloužit platnost', text: `Teď platí do ${esc(datum(p.platnost_do))}.`,
    polia: [{ klic: 'platnost_do', popisek: 'Nově platí do', typ: 'datum',
      hodnota: oDniDal(String(p.platnost_do).slice(0, 10), 90) }],
    potvrzeni: 'Prodloužit', hotovo: 'Platnost je prodloužená.',
  }),
  poslat: (p) => ({
    nadpis: 'Poslat e-mailem', text: `Na adresu ${esc(p.zakaznik_email)}.`,
    polia: [], potvrzeni: 'Poslat', hotovo: 'Hotovo.',
  }),
  storno: (p) => ({
    nadpis: 'Stornovat poukaz',
    text: p.stav === 'zaplaceny'
      ? `Kód přestane platit. Peníze (${esc(kc(p.cena_hal))}) je potřeba vrátit zvlášť, storno je samo nepošle.`
      : 'Objednávka se zruší.',
    polia: [{ klic: 'duvod', popisek: 'Důvod', povinne: true }],
    potvrzeni: 'Stornovat', hotovo: 'Poukaz je stornovaný.',
  }),
};

async function proved(koren, p, akce) {
  const { hotovo, ...okno } = AKCE[akce](p);
  const vstup = await formularModal(okno);
  if (!vstup) return;
  try {
    const odpoved = await api.post(`/poukazy/${p.id}/${akce}`, vstup);
    hlasEmail(hotovo, odpoved.email);
    karta(koren, p.id);
  } catch (chyba) {
    hlaska(chyba.message, 'chyba');
  }
}
