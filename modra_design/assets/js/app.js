// Pohyb návrhu: mraky, dokreslování dráhy, výškoměr a zvětšení fotek.
// Bez JavaScriptu je stránka celá vidět, jen se nehýbe.

'use strict';

const omezitPohyb = window.matchMedia('(prefers-reduced-motion: reduce)');
const CARKA = 9;
const MEZERA = 9;
const ZACATEK_KRESLENI = 0.92;
const KONEC_KRESLENI = 0.68;
const PLYNULOST = 0.09;

const mraky = [...document.querySelectorAll('[data-hloubka]')].map((prvek) => ({
  prvek,
  hloubka: Number(prvek.dataset.hloubka),
}));

// Kreslí se jen čárky, které se vejdou do už uletěné délky, za nimi je mezera
// přes celý zbytek.
function carkyDoDelky(uleteno, delka) {
  const carky = [];
  for (let od = 0; od < uleteno; od += CARKA + MEZERA) {
    carky.push(Math.min(CARKA, uleteno - od), MEZERA);
  }
  if (carky.length === 0) carky.push(0, MEZERA);
  carky[carky.length - 1] = delka + MEZERA;
  return carky.join(' ');
}

let drahy = [];

function pripravDrahy() {
  drahy = [...document.querySelectorAll('[data-draha]')]
    .filter((cesta) => cesta.getClientRects().length > 0)
    .map((cesta) => {
      const dalsi = cesta.nextElementSibling;
      return {
        cesta,
        delka: cesta.getTotalLength(),
        sipka: dalsi?.matches('[data-sipka]') ? dalsi : null,
        stav: 0,
      };
    });
}

function zrusDrahy() {
  for (const { cesta, sipka } of drahy) {
    cesta.style.strokeDasharray = '';
    cesta.style.opacity = '';
    if (sipka) sipka.style.opacity = '';
  }
  drahy = [];
}

function omez(hodnota) {
  return Math.min(1, Math.max(0, hodnota));
}

function vykresliPolohu() {
  const zbyvaPosunout = document.documentElement.scrollHeight - window.innerHeight;
  const klesani = zbyvaPosunout > 0 ? omez(window.scrollY / zbyvaPosunout) : 0;
  document.documentElement.style.setProperty('--klesani', klesani.toFixed(4));
  if (omezitPohyb.matches) return;

  const stred = window.innerHeight / 2;
  for (const { prvek, hloubka } of mraky) {
    const obrys = prvek.parentElement.getBoundingClientRect();
    prvek.style.translate = `${((obrys.top + obrys.height / 2 - stred) * hloubka).toFixed(1)}px 0`;
  }
}

function dokresliDrahy() {
  const vyska = window.innerHeight;
  let pokracovat = false;

  for (const draha of drahy) {
    const obrys = draha.cesta.getBoundingClientRect();
    const usek = obrys.height + vyska * (ZACATEK_KRESLENI - KONEC_KRESLENI);
    // Co už bylo dokreslené, zůstává - při posunu zpět se dráha nemaže.
    const cil = Math.max(draha.stav, omez((vyska * ZACATEK_KRESLENI - obrys.top) / usek));
    draha.stav = cil - draha.stav < 0.002 ? cil : draha.stav + (cil - draha.stav) * PLYNULOST;
    if (draha.stav < cil) pokracovat = true;
    draha.cesta.style.strokeDasharray = carkyDoDelky(draha.delka * draha.stav, draha.delka);
    draha.cesta.style.opacity = draha.stav > 0 ? '' : '0';
    if (draha.sipka) draha.sipka.style.opacity = draha.stav > 0.97 ? '1' : '0';
  }
  return pokracovat;
}

let naplanovano = false;

function naplanuj() {
  if (naplanovano) return;
  naplanovano = true;
  requestAnimationFrame(() => {
    naplanovano = false;
    vykresliPolohu();
    if (dokresliDrahy()) naplanuj();
  });
}

function nastavPohyb() {
  zrusDrahy();
  if (omezitPohyb.matches) {
    for (const { prvek } of mraky) prvek.style.translate = '';
  } else {
    pripravDrahy();
  }
  naplanuj();
}

// Dráhy se na mobilu a na počítači liší, po změně šířky se připraví znovu.
let sirka = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === sirka) return naplanuj();
  sirka = window.innerWidth;
  nastavPohyb();
});
window.addEventListener('scroll', naplanuj, { passive: true });
omezitPohyb.addEventListener('change', nastavPohyb);
nastavPohyb();

// ------------------------------------------------------------- fotogalerie

const nahled = document.querySelector('.nahled');
const nahledFotka = nahled.querySelector('img');

for (const odkaz of document.querySelectorAll('.galerie__fotky a')) {
  odkaz.addEventListener('click', (udalost) => {
    udalost.preventDefault();
    nahledFotka.src = odkaz.href;
    nahledFotka.alt = odkaz.querySelector('img').alt;
    nahled.showModal();
  });
}

nahled.addEventListener('click', (udalost) => {
  if (udalost.target === nahled || udalost.target === nahledFotka) nahled.close();
});

// ------------------------------------------------------------ den a noc

const prepinac = document.querySelector('.prepinac');
const NOCNI_OBRAZ = new URL('assets/img/uvod-noc.webp', document.baseURI).href;
const NEJDELSI_CEKANI_NA_OBRAZ = 1500;

function ukazStavPrepinace() {
  prepinac.setAttribute('aria-checked', String(window.lsdRezim.aktualni() === 'noc'));
}

// Obraz noci se stahuje až při prvním přepnutí. Bez čekání by se prolnulo do
// prázdné oblohy; když se nestáhne, přepne se i tak.
function pripravNocniObraz() {
  const obraz = new Image();
  obraz.src = NOCNI_OBRAZ;
  return Promise.race([
    obraz.decode().catch(() => {}),
    new Promise((hotovo) => { setTimeout(hotovo, NEJDELSI_CEKANI_NA_OBRAZ); }),
  ]);
}

let pozadovany = window.lsdRezim.aktualni();

prepinac.addEventListener('click', async () => {
  const rezim = pozadovany === 'noc' ? 'den' : 'noc';
  pozadovany = rezim;
  window.lsdRezim.uloz(rezim);
  if (rezim === 'noc') await pripravNocniObraz();
  if (pozadovany !== rezim) return;

  const prepni = () => {
    window.lsdRezim.pouzij(rezim);
    ukazStavPrepinace();
  };
  if (omezitPohyb.matches || !document.startViewTransition) {
    prepni();
  } else {
    // Nové přepnutí předchozí prolnutí přeruší, to není chyba.
    document.startViewTransition(prepni).ready.catch(() => {});
  }
});
ukazStavPrepinace();
