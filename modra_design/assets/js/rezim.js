// Běží v hlavičce před vykreslením, aby noční stránka při načtení neproblikla
// denní. Zároveň tím zviditelní přepínač, bez JavaScriptu zůstává skrytý.

'use strict';

window.lsdRezim = (() => {
  const KLIC = 'lsd-rezim';
  const BARVA_LISTY = { den: '#EAF6FF', noc: '#0A1833' };

  function nacti() {
    try {
      return localStorage.getItem(KLIC) === 'noc' ? 'noc' : 'den';
    } catch {
      return 'den'; // Zakázané úložiště: stránka funguje, jen si volbu nepamatuje.
    }
  }

  function uloz(rezim) {
    try {
      localStorage.setItem(KLIC, rezim);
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
