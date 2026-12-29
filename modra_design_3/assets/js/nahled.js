// Kód současného webu zná jen adresy na kořeni (/kurzy, /kurz/…, /#/…).
// Tady se drží uvnitř návrhu, aby majitelka při klikání nevypadla do současného webu.
// Skript sdílí návrhy 3 a 4, základ si proto bere z adresy stránky.

'use strict';

const ZAKLAD = location.pathname.match(/^\/modra-design-\d+/)[0];

function adresaVNavrhu(adresa) {
  if (/^\/(#\/|kurzy|kurz\/|tandem|darkovy-poukaz)/.test(adresa)) return ZAKLAD + adresa;
  if (/^#\/kurzy\b/.test(adresa)) return ZAKLAD + '/kurzy';
  if (/^#\/poukaz\b/.test(adresa)) return ZAKLAD + '/darkovy-poukaz';
  // Na stránkách kurzů ze serveru aplikace trasy v # neobsluhuje.
  if (/^#\//.test(adresa) && document.documentElement.dataset.stranka) return `${ZAKLAD}/${adresa}`;
  return null;
}

function presmerujKurzy() {
  const cil = adresaVNavrhu(location.hash);
  if (cil) location.replace(cil);
  return Boolean(cil);
}

presmerujKurzy();
window.addEventListener('hashchange', (udalost) => {
  if (presmerujKurzy()) udalost.stopImmediatePropagation();
});

document.addEventListener('click', (udalost) => {
  const prvek = udalost.target.closest('a[href], [data-action="go"]');
  if (!prvek) return;
  const cil = adresaVNavrhu(prvek.getAttribute('href') ?? '#/' + (prvek.dataset.arg ?? ''));
  if (!cil) return;

  udalost.stopPropagation();
  if (prvek.matches('a')) {
    prvek.setAttribute('href', cil);
  } else {
    location.assign(cil);
  }
}, true);
