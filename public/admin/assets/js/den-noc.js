// public/admin/assets/js/den-noc.js
//
// Přepínač dne a noci, stejný jako v hlavičce webu. Volbu drží společný
// /assets/js/rezim.js, takže platí pro web i administraci zároveň.

export function prepinacRezimu() {
  const noc = window.lsdRezim?.aktualni() === 'noc';
  return `<button type="button" class="den-noc" role="switch" aria-checked="${noc}"
     aria-label="Noční režim" title="Přepnout den a noc" data-rezim-prepni>
      <svg viewBox="0 0 72 36" width="60" height="30" aria-hidden="true">
        <rect class="den-noc__obloha" x="1.5" y="1.5" width="69" height="33" rx="16.5" />
        <path class="den-noc__mrak" d="M43 26c-4 0-4-5 0-5 0-4 5-6 8-3 3-4 10-2 10 3 4 0 4 5 0 5z" />
        <g class="den-noc__hvezdy"><circle cx="14" cy="12" r="1.5" /><circle cx="25" cy="9" r="1" /><circle cx="21" cy="19" r="1.7" /><circle cx="12" cy="24" r="1" /><circle cx="29" cy="26" r="1.2" /></g>
        <g class="den-noc__kolecko">
          <circle class="den-noc__svetlo" cx="18" cy="18" r="12" />
          <g class="den-noc__kratery"><circle cx="14" cy="15" r="3" /><circle cx="21.5" cy="20.5" r="3.4" /><circle cx="21" cy="12" r="1.6" /><circle cx="14" cy="23" r="1.6" /></g>
        </g>
      </svg>
    </button>`;
}

function prepni() {
  const rezim = window.lsdRezim.aktualni() === 'noc' ? 'den' : 'noc';
  window.lsdRezim.uloz(rezim);
  window.lsdRezim.pouzij(rezim);
  document.querySelectorAll('[data-rezim-prepni]').forEach((prvek) => {
    prvek.setAttribute('aria-checked', String(rezim === 'noc'));
  });
}

// Obrazovky se překreslují celé, posluchač proto visí na dokumentu jen jednou.
export function sledujPrepinac() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-rezim-prepni]')) prepni();
  });
}
