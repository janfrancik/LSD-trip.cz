// Web dřív adresoval stránky za křížkem (/#/kontakt). Takové odkazy zůstaly
// v e-mailech, záložkách a ve vyhledávačích. Křížek se na server neposílá,
// přesměrovat je proto musí prohlížeč, a to dřív, než se něco vykreslí.

'use strict';

(() => {
  const NOVE_ADRESY = {
    tandem: '/tandemovy-seskok',
    kurzy: '/kurzy',
    kalendar: '/kalendar',
    galerie: '/galerie',
    onas: '/o-nas',
    faq: '/caste-dotazy',
    kontakt: '/kontakt',
    poukaz: '/darkovy-poukaz',
    termin: '/tandem',
    booking: '/tandem',
  };

  function presmeruj() {
    const [, stranka] = location.hash.match(/^#\/([a-z]*)/) ?? [];
    if (stranka === undefined) return;
    location.replace(Object.hasOwn(NOVE_ADRESY, stranka) ? NOVE_ADRESY[stranka] : '/');
  }

  presmeruj();
  window.addEventListener('hashchange', presmeruj);
})();
