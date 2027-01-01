// public/admin/assets/js/admin.js
//
// Administrace: router nad history API, layout a vykreslování obrazovek.
// Bez build kroku - ES moduly načítá prohlížeč nativně.

import { api, ChybaApi, naNovouVerzi } from './api.js';
import { esc, hlaska } from './ui.js';
import { ikona } from './ikony.js';
import { prepinacRezimu, sledujPrepinac } from './den-noc.js';

import * as prihlaseni from './obrazovky/prihlaseni.js';
import * as noveHeslo from './obrazovky/nove-heslo.js';
import * as zmenaHesla from './obrazovky/zmena-hesla.js';
import * as dashboard from './obrazovky/dashboard.js';
import * as poptavky from './obrazovky/poptavky.js';
import * as kurzy from './obrazovky/kurzy.js';
import * as stranky from './obrazovky/stranky.js';
import * as galerie from './obrazovky/galerie.js';
import * as terminy from './obrazovky/terminy.js';
import * as prihlasky from './obrazovky/prihlasky.js';
import * as poukazy from './obrazovky/poukazy.js';
import * as akce from './obrazovky/akce.js';
import * as vouchery from './obrazovky/vouchery.js';
import * as sablony from './obrazovky/sablony.js';
import * as uzivatele from './obrazovky/uzivatele.js';
import * as emaily from './obrazovky/emaily.js';
import * as audit from './obrazovky/audit.js';
import * as nastaveni from './obrazovky/nastaveni.js';
import * as ucet from './obrazovky/ucet.js';
import * as akceptace from './obrazovky/akceptace.js';
import { otevriHlaseni } from './hlaseni.js';

const ZAKLAD = '/admin';

// Obrazovky. `oblast` se páruje s oprávněními ze serveru, takže menu ukazuje
// jen to, na co má člověk právo.
const OBRAZOVKY = [
  { cesta: '', nazev: 'Přehled', ikona: 'prehled', oblast: 'dashboard', modul: dashboard, vMenu: true },
  { cesta: 'poptavky', nazev: 'Poptávky', ikona: 'poptavky', oblast: 'poptavky', modul: poptavky, vMenu: true },
  { cesta: 'prihlasky', nazev: 'Přihlášky', ikona: 'prihlasky', oblast: 'rezervace', modul: prihlasky, vMenu: true },
  { cesta: 'poukazy', nazev: 'Poukazy', ikona: 'poukazy', oblast: 'poukazy', modul: poukazy, vMenu: true },
  { cesta: 'vouchery', nazev: 'Vouchery', ikona: 'vouchery', oblast: 'poukazy', modul: vouchery, vMenu: true },
  { cesta: 'terminy', nazev: 'Termíny', ikona: 'terminy', oblast: 'terminy', modul: terminy, vMenu: true },
  { cesta: 'kurzy', nazev: 'Nabídka', ikona: 'nabidka', oblast: 'produkty', modul: kurzy, vMenu: true },
  { cesta: 'akce', nazev: 'Akce', ikona: 'akce', oblast: 'produkty', modul: akce, vMenu: true },
  { cesta: 'stranky', nazev: 'Stránky', ikona: 'stranky', oblast: 'obsah', modul: stranky, vMenu: true },
  { cesta: 'galerie', nazev: 'Fotogalerie', ikona: 'galerie', oblast: 'galerie', modul: galerie, vMenu: true },
  { cesta: 'emaily', nazev: 'E-maily', ikona: 'emaily', oblast: 'emaily_log', modul: emaily, vMenu: true },
  { cesta: 'uzivatele', nazev: 'Uživatelé', ikona: 'uzivatele', oblast: 'uzivatele', modul: uzivatele, vMenu: true },
  { cesta: 'nastaveni', nazev: 'Nastavení', ikona: 'nastaveni', oblast: 'nastaveni', modul: nastaveni, vMenu: true },
  { cesta: 'audit', nazev: 'Audit', ikona: 'audit', oblast: 'audit', modul: audit, vMenu: true },
  // Akceptační testování existuje jen na testu a ve vývoji. Příznak posílá
  // server v /ja - v produkci je false a modul se vůbec neukáže.
  {
    cesta: 'akceptace', nazev: 'Ke schválení', ikona: 'akceptace', oblast: 'akceptace',
    modul: akceptace, vMenu: true, jenNaTestu: true,
  },
  // Šablony e-mailů nejsou v menu: chodí se na ně z obrazovky E-maily,
  // protože je to spíš nastavení než denní práce.
  { cesta: 'sablony', nazev: 'Šablony e-mailů', ikona: 'emaily', oblast: 'emaily_sablony', modul: sablony, vMenu: false },
  { cesta: 'ucet', nazev: 'Můj účet', ikona: 'ucet', oblast: null, modul: ucet, vMenu: false },
];

export const stav = {
  ja: null, // { uzivatel, prava, prostredi, akceptace }
  cesta: '',
  parametr: null,
  pocty: { poptavky: 0, akceptace: 0, hlaseni: 0 },
};

// Je modul Ke schválení k dispozici? Rozhoduje server (prostředí) i oprávnění.
function maAkceptaci() {
  return Boolean(stav.ja?.akceptace && stav.ja?.prava?.akceptace);
}

// --------------------------------------------------------------------- router

export function jdiNa(cesta, nahradit = false) {
  const cil = ZAKLAD + (cesta ? '/' + cesta.replace(/^\/+/, '') : '');
  if (location.pathname === cil) return vykresli();
  if (nahradit) history.replaceState({}, '', cil);
  else history.pushState({}, '', cil);
  vykresli();
}

function precistCestu() {
  const zbytek = location.pathname.replace(new RegExp('^' + ZAKLAD + '/?'), '');
  const casti = zbytek.split('/').filter(Boolean);
  return { cesta: casti[0] ?? '', parametr: casti[1] ?? null };
}

function najdiObrazovku(cesta) {
  return OBRAZOVKY.find((o) => o.cesta === cesta) ?? null;
}

// ---------------------------------------------------------------- vykreslení

const app = () => document.getElementById('app');

export async function vykresli() {
  const { cesta, parametr } = precistCestu();
  stav.cesta = cesta;
  stav.parametr = parametr;

  // Nastavení hesla z e-mailu je dostupné bez přihlášení.
  if (cesta === 'nove-heslo') {
    app().innerHTML = '';
    return noveHeslo.vykresli(app(), parametr);
  }

  if (!stav.ja) {
    app().innerHTML = '';
    return prihlaseni.vykresli(app(), async () => {
      await nactiJa();
      jdiNa('', true);
    });
  }

  if (stav.ja.zmenit_heslo) {
    return zmenaHesla.vykresli(app(), {
      jmeno: stav.ja.uzivatel.jmeno,
      poZmene: async () => {
        await nactiJa();
        vykresli();
      },
      odhlasit: odhlas,
    });
  }

  // Tester nemá Přehled - po přihlášení ho pustíme rovnou tam, kde má úkoly.
  if (cesta === '' && !stav.ja.prava.dashboard && maAkceptaci()) {
    return jdiNa('akceptace', true);
  }

  const obrazovka = najdiObrazovku(cesta);
  if (!obrazovka) return jdiNa('', true);
  if (obrazovka.jenNaTestu && !stav.ja.akceptace) return jdiNa('', true);

  if (obrazovka.oblast && !stav.ja.prava[obrazovka.oblast]) {
    app().innerHTML = layout(
      `<div class="panel"><h1 class="nadpis">Nemáš oprávnění</h1>
       <p class="text-dim" style="margin-top:8px">Tuhle část administrace nemáš povolenou.
       Kdybys ji potřeboval, ozvi se správci.</p></div>`
    );
    navazNavigaci();
    return;
  }

  app().innerHTML = layout('<div class="nacitani">Načítám…</div>');
  navazNavigaci();

  const obsah = document.getElementById('obsah');
  try {
    await obrazovka.modul.vykresli(obsah, { parametr });
  } catch (err) {
    if (err instanceof ChybaApi && err.status === 401) return odhlasenNaServeru();
    obsah.innerHTML = `<div class="panel">
        <h1 class="nadpis">Nepovedlo se načíst</h1>
        <p class="text-dim" style="margin-top:8px">${esc(err.message)}</p>
        <div style="margin-top:16px"><button type="button" class="btn btn--obrys" data-znovu>Zkusit znovu</button></div>
      </div>`;
    obsah.querySelector('[data-znovu]')?.addEventListener('click', () => vykresli());
  }
}

function menuProUzivatele() {
  return OBRAZOVKY.filter(
    (o) =>
      o.vMenu &&
      (!o.oblast || stav.ja.prava[o.oblast]) &&
      (!o.jenNaTestu || stav.ja.akceptace)
  );
}

function layout(vnitrek) {
  const { uzivatel, prostredi } = stav.ja;
  const menu = menuProUzivatele();
  const aktivni = stav.cesta;

  const odznak =
    prostredi === 'produkce'
      ? ''
      : `<span class="odznak-prostredi odznak-prostredi--${prostredi === 'test' ? 'test' : 'vyvoj'}">${esc(prostredi)}</span>`;

  return `
  <div class="layout">
    <nav class="bocni" aria-label="Hlavní navigace">
      <a class="bocni__znacka" href="${ZAKLAD}" data-odkaz aria-label="Administrace, přehled">
        <img src="/assets/img/logo.webp" width="220" height="180" alt="" />
        <span>Letecká<br />společnost<br />dobrodruhů</span>
      </a>
      ${menu.map((o) => bocniPolozka(o, aktivni)).join('')}
      <div class="bocni__odsazeni"></div>
      <a class="bocni__polozka${aktivni === 'ucet' ? ' bocni__polozka--aktivni' : ''}"
         href="${ZAKLAD}/ucet" data-odkaz>
        ${ikona('ucet')}<span>${esc(uzivatel.jmeno)}</span>
      </a>
      <button type="button" class="bocni__polozka" data-odhlasit>
        ${ikona('odhlasit')}<span>Odhlásit se</span>
      </button>
      ${odznak ? `<div class="bocni__prostredi">${odznak}</div>` : ''}
    </nav>

    <div class="layout__hlavni">
      <header class="hlavicka">
        <img class="hlavicka__znacka" src="/assets/img/logo.webp" width="220" height="180" alt="LSD" />
        <span class="hlavicka__kde">${esc(nazevObrazovky())}</span>
        <div class="hlavicka__akce">
          ${odznak}
          ${maAkceptaci() ? zvonecek() : ''}
          ${maAkceptaci()
            ? `<button type="button" class="btn btn--obrys btn--maly" data-nahlasit
                 title="Nahlásit problém na této obrazovce">${ikona('vlajka')}<span class="jen-siroke">Nahlásit problém</span></button>`
            : ''}
          ${prepinacRezimu()}
          <a class="hlavicka__ucet" href="${ZAKLAD}/ucet" data-odkaz
             aria-label="Můj účet">${ikona('ucet')}</a>
        </div>
      </header>

      <main class="obsah" id="obsah" tabindex="-1">${vnitrek}</main>
    </div>

    <nav class="spodni-lista" aria-label="Hlavní navigace">
      ${spodniMenu(menu).map((o) => spodniPolozka(o, aktivni)).join('')}
      ${tlacitkoVic(menu, aktivni)}
    </nav>
  </div>`;
}

// Zvoneček s počtem úkolů, které čekají na přihlášeného člověka.
function zvonecek() {
  const pocet = stav.pocty.akceptace;
  return `<button type="button" class="zvonecek" data-zvonecek
     aria-label="${pocet ? `Neotestovaných úkolů: ${pocet}` : 'Ke schválení: vše otestováno'}">
     ${ikona('zvonek')}
     ${pocet ? `<span class="zvonecek__pocet">${pocet}</span>` : ''}
   </button>`;
}

// Do spodní lišty se vejdou čtyři obrazovky, zbytek menu je pod tlačítkem Více.
// Na testu je Ke schválení to hlavní, proč tam tester jde - musí tam být,
// i když je v menu až poslední.
function spodniMenu(menu) {
  const akceptace = menu.find((o) => o.cesta === 'akceptace');
  if (!akceptace || menu.indexOf(akceptace) < 4) return menu.slice(0, 4);
  return [...menu.slice(0, 3), akceptace];
}

function mimoSpodniListu(menu) {
  const vListe = spodniMenu(menu);
  return menu.filter((o) => !vListe.includes(o));
}

function tlacitkoVic(menu, aktivni) {
  const jeTam = aktivni === 'ucet' || mimoSpodniListu(menu).some((o) => o.cesta === aktivni);
  return `<button type="button" class="spodni-lista__polozka${jeTam ? ' spodni-lista__polozka--aktivni' : ''}"
     data-vic aria-haspopup="dialog">
     ${ikona('vic')}<span>Více</span>
   </button>`;
}

function otevriVic() {
  const nadoba = document.getElementById('modal');
  nadoba.innerHTML = `
    <div class="modal-pozadi" data-zavrit>
      <nav class="modal modal--menu" role="dialog" aria-modal="true" aria-label="Další části administrace">
        ${mimoSpodniListu(menuProUzivatele()).map((o) => bocniPolozka(o, stav.cesta)).join('')}
        ${bocniPolozka(najdiObrazovku('ucet'), stav.cesta)}
        <button type="button" class="bocni__polozka" data-odhlasit-mobil>
          ${ikona('odhlasit')}<span>Odhlásit se</span>
        </button>
      </nav>
    </div>`;

  const zavri = () => {
    nadoba.innerHTML = '';
    document.removeEventListener('keydown', naEsc);
    window.removeEventListener('popstate', zavri);
  };
  const naEsc = (e) => {
    if (e.key !== 'Escape') return;
    zavri();
    document.querySelector('[data-vic]')?.focus();
  };
  document.addEventListener('keydown', naEsc);
  window.addEventListener('popstate', zavri);

  nadoba.querySelector('[data-odhlasit-mobil]').addEventListener('click', () => {
    zavri();
    odhlas();
  });
  // Odkaz obslouží router až na dokumentu, nabídku proto zavřít až po něm.
  nadoba.querySelector('[data-zavrit]').addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-zavrit') || e.target.closest('a')) queueMicrotask(zavri);
  });
  nadoba.querySelector('.bocni__polozka').focus();
}

function nazevObrazovky() {
  return najdiObrazovku(stav.cesta)?.nazev ?? 'Administrace';
}

function pocetProOblast(oblast) {
  if (oblast === 'poptavky') return stav.pocty.poptavky;
  if (oblast === 'akceptace') return stav.pocty.akceptace;
  return 0;
}

function bocniPolozka(o, aktivni) {
  const pocet = pocetProOblast(o.oblast);
  return `<a class="bocni__polozka${o.cesta === aktivni ? ' bocni__polozka--aktivni' : ''}"
     href="${ZAKLAD}${o.cesta ? '/' + o.cesta : ''}" data-odkaz>
     ${ikona(o.ikona)}<span>${esc(o.nazev)}</span>
     ${pocet ? `<span class="bocni__pocet">${pocet}</span>` : ''}
   </a>`;
}

function spodniPolozka(o, aktivni) {
  const pocet = pocetProOblast(o.oblast);
  return `<a class="spodni-lista__polozka${o.cesta === aktivni ? ' spodni-lista__polozka--aktivni' : ''}"
     href="${ZAKLAD}${o.cesta ? '/' + o.cesta : ''}" data-odkaz>
     ${ikona(o.ikona)}
     <span>${esc(o.nazev)}</span>
     ${pocet ? `<span class="spodni-lista__pocet">${pocet}</span>` : ''}
   </a>`;
}

function navazNavigaci() {
  document.querySelector('[data-zvonecek]')?.addEventListener('click', () => jdiNa('akceptace'));
  document.querySelector('[data-nahlasit]')?.addEventListener('click', () => otevriHlaseni());

  document.querySelector('[data-vic]')?.addEventListener('click', otevriVic);
  document.querySelector('[data-odhlasit]')?.addEventListener('click', odhlas);
}

async function odhlas() {
  try {
    await api.post('/odhlaseni');
  } catch {
    // I když se odhlášení na serveru nepovede, klienta odhlásíme.
  }
  stav.ja = null;
  jdiNa('', true);
}

function odhlasenNaServeru() {
  stav.ja = null;
  hlaska('Přihlášení vypršelo, přihlas se znovu.', 'chyba');
  jdiNa('', true);
}

// ------------------------------------------------------------------- data

async function nactiJa() {
  stav.ja = await api.get('/ja');
  await nactiPocty();
}

// Počty pro odznaky v menu. Chyba tady nesmí shodit celou administraci.
export async function nactiPocty() {
  if (stav.ja?.zmenit_heslo) return;

  if (stav.ja?.prava?.poptavky) {
    try {
      const data = await api.get('/poptavky?na_strane=1&stav=nova');
      stav.pocty.poptavky = data.pocty?.nova ?? 0;
    } catch {
      stav.pocty.poptavky = 0;
    }
  }

  if (maAkceptaci()) {
    try {
      const data = await api.get('/akceptace/pocty');
      stav.pocty.akceptace = data.k_otestovani ?? 0;
      stav.pocty.hlaseni = data.hlaseni_otevrena ?? 0;
    } catch {
      stav.pocty.akceptace = 0;
    }
  }

  obnovOdznaky();
}

// Odznaky se překreslují samostatně - po vyřízení poptávky nemá smysl
// překreslovat celou obrazovku jen kvůli číslu v menu.
function obnovOdznaky() {
  for (const [cesta, pocet] of [
    ['poptavky', stav.pocty.poptavky],
    ['akceptace', stav.pocty.akceptace],
  ]) {
    for (const [vyber, trida] of [
      [`.bocni__polozka[href$="/${cesta}"]`, 'bocni__pocet'],
      [`.spodni-lista__polozka[href$="/${cesta}"]`, 'spodni-lista__pocet'],
    ]) {
      const polozka = document.querySelector(vyber);
      if (!polozka) continue;
      nastavOdznak(polozka, trida, pocet);
    }
  }

  // Zvoneček se překresluje taky - je to stejný údaj jako odznak v menu.
  const zvon = document.querySelector('[data-zvonecek]');
  if (zvon) nastavOdznak(zvon, 'zvonecek__pocet', stav.pocty.akceptace);
}

function nastavOdznak(polozka, trida, pocet) {
  let odznak = polozka.querySelector('.' + trida);
  if (pocet > 0) {
    if (!odznak) {
      odznak = document.createElement('span');
      odznak.className = trida;
      polozka.appendChild(odznak);
    }
    odznak.textContent = String(pocet);
  } else if (odznak) {
    odznak.remove();
  }
}

// ------------------------------------------------------------------- start

// Po nasazení nové verze běží v otevřené záložce pořád starý kód. Může pak
// zobrazovat nesmysly (třeba časy podle starých pravidel), i když server
// i data jsou v pořádku - proto to administrace řekne a nabídne načtení znovu.
naNovouVerzi(() => {
  if (document.querySelector('.nova-verze')) return;
  const lista = document.createElement('div');
  lista.className = 'nova-verze';
  lista.innerHTML = `
    <span>Administrace se mezitím aktualizovala. Načti ji znovu, ať pracuješ s aktuální verzí.</span>
    <button type="button" class="btn btn--hlavni btn--maly">Načíst znovu</button>`;
  lista.querySelector('button').addEventListener('click', () => location.reload());
  document.body.appendChild(lista);
});

// Odkazy uvnitř administrace obsluhuje router, ne prohlížeč.
document.addEventListener('click', (e) => {
  const odkaz = e.target.closest('a[data-odkaz]');
  if (!odkaz) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  jdiNa(odkaz.getAttribute('href').replace(ZAKLAD, ''));
});

window.addEventListener('popstate', () => vykresli());
sledujPrepinac();

try {
  stav.ja = await api.get('/ja');
  await nactiPocty();
} catch (err) {
  if (!(err instanceof ChybaApi) || err.status !== 401) {
    console.error('Nepodařilo se zjistit přihlášení:', err);
  }
  stav.ja = null;
}

await vykresli();
