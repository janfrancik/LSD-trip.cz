// Běží v hlavičce před vykreslením, aby noční stránka při načtení neproblikla
// denní. Zároveň tím zviditelní přepínač, bez JavaScriptu zůstává skrytý.

'use strict';

window.lsdRezim = (() => {
  const KLIC = 'lsd-rezim';
  const BARVA_LISTY = { den: '#EAF6FF', noc: '#0A1833' };

  const DEN_OD = 7;
  const DEN_DO = 20;

  // Hodiny návštěvníkova zařízení: den má být tehdy, když je den u něj.
  function podleHodin(ted) {
    const hodina = ted.getHours();
    return hodina >= DEN_OD && hodina < DEN_DO ? 'den' : 'noc';
  }

  function pristiZmena(ted) {
    const zmena = new Date(ted);
    if (ted.getHours() >= DEN_DO) zmena.setDate(zmena.getDate() + 1);
    zmena.setHours(podleHodin(ted) === 'den' ? DEN_DO : DEN_OD, 0, 0, 0);
    return zmena;
  }

  // Ruční volba je uložená jako „noc:<do kdy platí v ms>“. Starší zápis bez
  // času platil napořád, teď se nebere v úvahu.
  function nacti() {
    const ted = new Date();
    try {
      const [, rezim, platiDo] = /^(den|noc):(\d+)$/.exec(localStorage.getItem(KLIC)) ?? [];
      if (rezim && ted.getTime() < Number(platiDo)) return rezim;
    } catch {
      // Zakázané úložiště: stránka funguje, jen si ruční volbu nepamatuje.
    }
    return podleHodin(ted);
  }

  function uloz(rezim) {
    try {
      localStorage.setItem(KLIC, `${rezim}:${pristiZmena(new Date()).getTime()}`);
    } catch {
      // Viz nacti().
    }
  }

  function pouzij(rezim) {
    document.documentElement.dataset.rezim = rezim;
    document.querySelector('meta[name="theme-color"]').content = BARVA_LISTY[rezim];
  }

  pouzij(nacti());
  return { uloz, pouzij, aktualni: () => document.documentElement.dataset.rezim };
})();
