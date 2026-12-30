// Společné chování všech stránek webu: bublina s dotazem, zvětšení fotek
// a přepínání dne a noci. Bez JavaScriptu vede bublina na stránku Kontakt
// a fotka se otevře samostatně.

const omezitPohyb = window.matchMedia('(prefers-reduced-motion: reduce)');

// --------------------------------------------------------- bublina s dotazem

const bublina = document.querySelector('.bublina');
const dotaz = document.querySelector('.dotaz');

if (bublina && dotaz) {
  bublina.addEventListener('click', (udalost) => {
    if (udalost.metaKey || udalost.ctrlKey || udalost.shiftKey) return;
    udalost.preventDefault();
    dotaz.showModal();
  });
  dotaz.addEventListener('click', (udalost) => {
    if (udalost.target === dotaz) dotaz.close();
  });
}

// Na mobilu se bublina při posunu dolů zmenší a při posunu nahoru zase rozbalí.
const POSUN_BUBLINY = 12;
if (bublina) {
  let naposledy = window.scrollY;
  window.addEventListener('scroll', () => {
    const poloha = Math.max(0, window.scrollY);
    if (Math.abs(poloha - naposledy) < POSUN_BUBLINY) return;
    bublina.classList.toggle('bublina--mala', poloha > naposledy && poloha > 120);
    naposledy = poloha;
  }, { passive: true });
}

// ------------------------------------------------------------- fotogalerie

const nahled = document.querySelector('.nahled');
const pas = nahled.querySelector('.nahled__pas');
const poradi = nahled.querySelector('.nahled__poradi');
const sipky = [...nahled.querySelectorAll('[data-posun]')];
const odkazyFotek = [...document.querySelectorAll('.galerie__fotky a')];
let ukazana = 0;

function pripravPas() {
  if (pas.childElementCount) return;
  pas.append(...odkazyFotek.map((odkaz) => {
    const snimek = document.createElement('div');
    snimek.className = 'nahled__fotka';
    const fotka = new Image();
    fotka.loading = 'lazy';
    fotka.alt = odkaz.querySelector('img').alt;
    fotka.src = odkaz.href;
    snimek.append(fotka);
    return snimek;
  }));
}

function ukazPoradi() {
  poradi.textContent = `${ukazana + 1} / ${odkazyFotek.length}`;
  for (const sipka of sipky) {
    const cil = ukazana + Number(sipka.dataset.posun);
    sipka.disabled = cil < 0 || cil >= odkazyFotek.length;
  }
}

function posunNa(cislo, plynule = true) {
  if (cislo < 0 || cislo >= odkazyFotek.length) return;
  ukazana = cislo;
  ukazPoradi();
  pas.scrollTo({
    top: cislo * pas.clientHeight,
    behavior: plynule && !omezitPohyb.matches ? 'smooth' : 'instant',
  });
}

odkazyFotek.forEach((odkaz, cislo) => {
  odkaz.addEventListener('click', (udalost) => {
    if (udalost.metaKey || udalost.ctrlKey || udalost.shiftKey) return;
    udalost.preventDefault();
    pripravPas();
    nahled.showModal();
    posunNa(cislo, false);
    pas.focus({ preventScroll: true });
  });
});

for (const sipka of sipky) {
  sipka.addEventListener('click', () => posunNa(ukazana + Number(sipka.dataset.posun)));
}

// Pořadí se řídí skutečným posunem, ať fotkou hýbe prst, kolečko nebo šipka.
let ustaleni;
pas.addEventListener('scroll', () => {
  clearTimeout(ustaleni);
  ustaleni = setTimeout(() => {
    ukazana = Math.round(pas.scrollTop / pas.clientHeight);
    ukazPoradi();
  }, 90);
}, { passive: true });

const KLAVESY = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 };
nahled.addEventListener('keydown', (udalost) => {
  const posun = KLAVESY[udalost.key];
  if (!posun) return;
  udalost.preventDefault();
  posunNa(ukazana + posun);
});

// Jeden zub kolečka je kratší než půl fotky a posun by se vrátil zpátky.
// Kolečko proto listuje po fotkách; dojezd touchpadu se nepočítá.
const NEJMENSI_ZABER = 20;
const PRESTAVKA_KOLECKA = 600;
let posledniZaber = -Infinity;
pas.addEventListener('wheel', (udalost) => {
  if (udalost.ctrlKey) return;
  udalost.preventDefault();
  const zaber = Math.abs(udalost.deltaY) * (udalost.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : 1);
  if (zaber < NEJMENSI_ZABER || udalost.timeStamp - posledniZaber < PRESTAVKA_KOLECKA) return;
  posledniZaber = udalost.timeStamp;
  posunNa(ukazana + Math.sign(udalost.deltaY));
}, { passive: false });

// Po otočení telefonu má každá fotka jinou výšku.
window.addEventListener('resize', () => {
  if (nahled.open) posunNa(ukazana, false);
});

pas.addEventListener('click', (udalost) => {
  if (udalost.target.tagName !== 'IMG') nahled.close();
});

// ------------------------------------------------------------ den a noc

const prepinac = document.querySelector('.prepinac');
const NOCNI_OBRAZ = '/assets/img/uvod-noc.webp';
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
  if (rezim === 'noc' && document.querySelector('.uvod__noc')) await pripravNocniObraz();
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
