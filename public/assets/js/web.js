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
