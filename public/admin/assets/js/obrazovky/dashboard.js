// Přehled. Ve fázi 1 jsou skutečné jen poptávky, e-maily a poslední aktivita;
// karty pro termíny, rezervace a platby se ukazují jako připravované, aby bylo
// vidět, co kde bude, a obrazovka nevypadala rozbitě.

import { api } from '../api.js';
import { esc, pred, prazdno, sklon } from '../ui.js';
import { jdiNa, stav } from '../admin.js';
import { novaPrihlaska } from './prihlasky.js';
import { novyProdej } from './poukazy.js';

export async function vykresli(koren) {
  const d = await api.get('/dashboard');

  const upozorneni = [];
  if (d.email_rezim === 'test') {
    upozorneni.push(
      'Testovací režim e-mailů: všechno se přepisuje na testovací adresu, zákazníkům nic neodejde.'
    );
  }
  if (d.email_rezim === 'vypnuto') {
    upozorneni.push('Odesílání e-mailů je vypnuté — zákazníkům ani vám nechodí nic.');
  }
  if (d.email_rezim === 'jen_provoz') {
    upozorneni.push(
      'Zákazníkům se e-maily neposílají — chodí jen upozornění vám. ' +
        'Přihlášeným se ozvěte telefonem.'
    );
  }
  // Kolik lidí čeká na potvrzení, které nikdy nepřišlo. Tohle je to číslo,
  // podle kterého se po ověření domény pozná, komu se má ještě ozvat.
  if (d.emaily.neodeslane > 0) {
    upozorneni.push(
      `${d.emaily.neodeslane} ${sklon(d.emaily.neodeslane, 'zákazník nedostal e-mail', 'zákazníci nedostali e-mail', 'zákazníků nedostalo e-mail')}` +
        (d.emaily.muze_zakaznikovi
          ? ' — v sekci E-maily se dají rozeslat dodatečně.'
          : '.')
    );
  }
  if (d.emaily.chyby > 0) {
    upozorneni.push(
      `${d.emaily.chyby} ${sklon(d.emaily.chyby, 'e-mail se neodeslal', 'e-maily se neodeslaly', 'e-mailů se neodeslalo')}.`
    );
  }

  koren.innerHTML = `
    <div class="obloha">
      <img class="obloha__letadlo" src="/assets/img/letadlo.webp" width="1000" height="339" alt="" />
      <h1 class="nadpis">Přehled</h1>
      <p class="obloha__text">Co je potřeba vyřídit</p>
      <div class="hlava-akce">
        ${stav.ja?.prava?.rezervace === 'menit'
          ? '<button type="button" class="btn btn--obrys" data-nova-prihlaska>Zapsat na termín</button>' : ''}
        ${stav.ja?.prava?.poukazy === 'menit'
          ? '<button type="button" class="btn btn--hlavni" data-novy-poukaz>Prodat poukaz</button>' : ''}
      </div>
    </div>

    ${upozorneni.length
      ? `<div class="panel panel--tesny panel--pozor">
           ${upozorneni.map((t) => `<div class="text-faint">${esc(t)}</div>`).join('')}
         </div>`
      : ''}

    ${d.akceptace ? kartaAkceptace(d.akceptace) : ''}

    <div class="mrizka mrizka--karty" style="margin-bottom:18px">
      ${karta(d.poptavky.nove, 'Nové poptávky', d.poptavky.nove > 0)}
      ${karta(d.poptavky.vyrizuji_se, 'Rozpracované poptávky')}
      ${karta(d.poukazy.cekaji, 'Poukazy čekající na platbu', d.poukazy.cekaji > 0)}
      ${karta(d.poptavky.stare, 'Poptávky starší 2 dnů', d.poptavky.stare > 0)}
      ${karta(d.emaily.za_tyden, 'E-mailů za týden')}
    </div>

    <div class="mrizka mrizka--detail">
      <section class="panel">
        <div class="panel__hlava">
          <h2 class="nadpis-2">Poptávky k vyřízení</h2>
          <a href="/admin/poptavky" data-odkaz class="text-faint">Všechny →</a>
        </div>
        ${d.posledni_poptavky.length
          ? `<div class="seznam-karty">
              ${d.posledni_poptavky.map(radekPoptavky).join('')}
             </div>`
          : prazdno('Nic nečeká', 'Všechny poptávky jsou vyřízené.')}
      </section>

      <section class="panel">
        <h2 class="nadpis-2" style="margin-bottom:12px">Poslední aktivita</h2>
        ${d.aktivita.length
          ? `<div class="udaje">
              ${d.aktivita
                .map(
                  (a) => `<div class="udaj">
                    <span class="udaj__popisek">${esc(pred(a.created_at))}</span>
                    <span class="udaj__hodnota">${esc(a.kdo)} — ${esc(popisAkce(a))}</span>
                  </div>`
                )
                .join('')}
             </div>`
          : prazdno('Zatím nic')}
      </section>
    </div>

    <section class="panel" style="margin-top:6px">
      <h2 class="nadpis-2" style="margin-bottom:4px">Co tu bude dál</h2>
      <p class="text-faint" style="margin-bottom:12px">
        Administrace se staví po částech. Tyhle karty se naplní v dalších fázích.
      </p>
      <div class="mrizka mrizka--karty">
        ${d.pripravuje_se
          .map(
            (p) => `<div class="karta-cisla karta-cisla--ceka">
              <div class="karta-cisla__cislo">fáze ${p.faze}</div>
              <div class="karta-cisla__popis">${esc(p.nazev)}</div>
            </div>`
          )
          .join('')}
      </div>
    </section>`;

  koren.querySelector('[data-nova-prihlaska]')?.addEventListener('click', () => novaPrihlaska());
  koren.querySelector('[data-novy-poukaz]')?.addEventListener('click', () => novyProdej());

  koren.querySelectorAll('[data-poptavka]').forEach((prvek) => {
    prvek.addEventListener('click', () => jdiNa(`poptavky/${prvek.dataset.poptavka}`));
  });
}

// Karta na přehledu: co je na testu nového a jak daleko je testování. Ukazuje
// se jen na testu (v produkci ji server neposílá) a jen tomu, kdo testuje.
function kartaAkceptace(a) {
  const procent = a.moje_celkem ? Math.round((a.moje_hotovo / a.moje_celkem) * 100) : 0;
  const zbyva = a.moje_celkem - a.moje_hotovo;

  return `<section class="panel panel--akcent">
      <div class="panel__hlava">
        <h2 class="nadpis-2">Nová verze k otestování</h2>
        <a href="/admin/akceptace/${esc(a.kod)}" data-odkaz>Otevřít →</a>
      </div>
      <p style="margin-bottom:10px">${esc(a.nazev)}</p>
      <div class="pokrok" role="img"
           aria-label="Máte otestováno ${a.moje_hotovo} z ${a.moje_celkem} úkolů">
        <div class="pokrok__pruh" style="width:${procent}%"></div>
      </div>
      <p class="text-faint" style="margin-top:8px">
        Máte otestováno ${a.moje_hotovo}/${a.moje_celkem}${
          zbyva > 0 ? ` — zbývá ${zbyva} ${sklon(zbyva, 'úkol', 'úkoly', 'úkolů')}` : ' — hotovo, díky'
        }.
        ${a.souhrn.nefunguje > 0
          ? `Za celý tým: ${a.souhrn.nefunguje} ${sklon(a.souhrn.nefunguje, 'úkol nefunguje', 'úkoly nefungují', 'úkolů nefunguje')}.`
          : ''}
      </p>
    </section>`;
}

function karta(cislo, popis, pozor = false) {
  return `<div class="karta-cisla">
      <div class="karta-cisla__cislo${pozor ? ' karta-cisla__cislo--pozor' : ''}">${Number(cislo)}</div>
      <div class="karta-cisla__popis">${esc(popis)}</div>
    </div>`;
}

function radekPoptavky(p) {
  return `<button type="button" class="radek" data-poptavka="${p.id}">
      <div class="radek__hlava">
        <span class="radek__nazev">${esc(p.jmeno)}</span>
        <span class="stitek ${p.stav === 'nova' ? 'stitek--nova' : 'stitek--prubeh'}">
          ${esc(p.stav === 'nova' ? 'nová' : 'vyřizuje se')}
        </span>
      </div>
      <div class="radek__meta">${esc(p.email)} · ${esc(pred(p.created_at))}</div>
      ${p.ukazka ? `<div class="radek__ukazka">${esc(p.ukazka)}</div>` : ''}
    </button>`;
}

// Popis akce je záměrně podstatné jméno, ne sloveso: "změna poptávky", ne
// "změnil poptávku". Čeština by u sloves vyžadovala rod, a jména v týmu jsou
// ženská i mužská - tohle funguje pro kohokoli.
const AKCE = {
  prihlaseni: 'přihlášení',
  odhlaseni: 'odhlášení',
  prihlaseni_selhalo: 'neúspěšné přihlášení',
  vytvoreni: 'vytvoření',
  zmena: 'úprava',
  smazani: 'smazání',
  obnoveni: 'obnovení',
  odpoved: 'odpověď na poptávku',
  zmena_hesla: 'změna hesla',
  heslo_nastaveno: 'nastavení hesla',
  pozvanka_odeslana: 'odeslání pozvánky',
  reset_hesla_odeslan: 'odeslání odkazu na heslo',
  '2fa_zapnuto': 'zapnutí dvoufázového ověření',
  '2fa_vypnuto': 'vypnutí dvoufázového ověření',
};

// 2. pád, protože se skládá do "úprava uživatele Jan Novák".
const ENTITY = {
  uzivatel: 'uživatele',
  poptavka: 'poptávky',
  nastaveni: 'nastavení',
  poukaz: 'poukazu',
  rezervace: 'přihlášky',
  termin: 'termínu',
  produkt: 'nabídky',
};

function popisAkce(a) {
  const akce = AKCE[a.akce] ?? a.akce;
  const potrebaEntita = ['vytvoreni', 'zmena', 'smazani', 'obnoveni'].includes(a.akce);
  if (!potrebaEntita) return a.popis ? `${akce} (${a.popis})` : akce;
  const entita = ENTITY[a.entita] ?? a.entita;
  return `${akce} ${entita}${a.popis ? ` ${a.popis}` : ''}`;
}
