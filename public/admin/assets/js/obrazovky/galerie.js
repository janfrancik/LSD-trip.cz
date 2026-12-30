// Fotogalerie na webu. Každá změna se ukládá hned: nahrát fotku a přijít o ni,
// protože se zapomnělo kliknout na Uložit, by byla škoda.

import { api } from '../api.js';
import { esc, hlaska, potvrd } from '../ui.js';
import { nahrajFotku, MAX_BAJTU_FOTKA } from '../obrazky.js';
import { stav as globalniStav } from '../admin.js';

const PRIJIMANE_TYPY = 'image/jpeg,image/png,image/webp';

function smiMenit() {
  return globalniStav.ja?.prava?.galerie === 'menit';
}

function kartaFotky(f, i, pocet, naUvodu, muze) {
  const cislo = i + 1;
  return `<div class="fotka">
      <div class="fotka__obrazek fotka__obrazek--ctverec">
        <img src="${esc(f.nahled)}" alt="${esc(f.popis ?? '')}" loading="lazy" />
        ${i < naUvodu ? '<span class="fotka__odznak">Na úvodní stránce</span>' : ''}
      </div>
      <input class="pole" type="text" maxlength="255" data-popis="${f.id}" value="${esc(f.popis ?? '')}"
             placeholder="Co je na fotce" aria-label="Popis fotky ${cislo}" ${muze ? '' : 'readonly'} />
      ${f.popis ? '' : '<p class="fotka__chybi-popis">Bez popisu. Doplň ho, ať fotce rozumí i čtečka pro nevidomé.</p>'}
      ${muze ? `<div class="polozka__akce">
        <button type="button" class="btn btn--obrys btn--maly" data-posun="-1" data-id="${f.id}"
                ${i === 0 ? 'disabled' : ''} aria-label="Posunout fotku ${cislo} dopředu">↑</button>
        <button type="button" class="btn btn--obrys btn--maly" data-posun="1" data-id="${f.id}"
                ${cislo === pocet ? 'disabled' : ''} aria-label="Posunout fotku ${cislo} dozadu">↓</button>
        <button type="button" class="btn btn--obrys btn--maly" data-vymenit="${f.id}"
                aria-label="Vyměnit fotku ${cislo}">Vyměnit</button>
        <button type="button" class="btn btn--obrys btn--maly" data-odebrat="${f.id}"
                aria-label="Odebrat fotku ${cislo}">Odebrat</button>
      </div>` : ''}
    </div>`;
}

export async function vykresli(koren) {
  const muze = smiMenit();
  let galerie = await api.get('/galerie');
  let pracuje = false;
  let vymenovana = null;

  koren.innerHTML = `
    <h1 class="nadpis" style="margin-bottom:10px">Fotogalerie</h1>
    <p class="sekce__napoveda" style="margin-bottom:16px">
      Prvních ${galerie.na_uvodu} fotek je na úvodní stránce, všechny jsou na stránce
      <a href="/galerie" target="_blank" rel="noopener">Fotogalerie</a>.
      Všechno se ukládá samo a na webu je to hned vidět.
    </p>
    ${muze ? `<div style="margin-bottom:18px">
      <input type="file" data-vstup="nove" accept="${PRIJIMANE_TYPY}" multiple hidden />
      <input type="file" data-vstup="vymena" accept="${PRIJIMANE_TYPY}" hidden />
      <button type="button" class="btn btn--hlavni" data-pridat>+ Přidat fotky</button>
      <p class="sekce__napoveda" style="margin-top:8px" data-prubeh role="status">Můžeš vybrat i víc fotek najednou, nejvýš ${MAX_BAJTU_FOTKA / 1024 / 1024} MB na jednu. Pro web se zmenší samy.</p>
    </div>` : ''}
    <div class="fotky" data-seznam></div>`;

  const seznam = koren.querySelector('[data-seznam]');
  const prubeh = koren.querySelector('[data-prubeh]');
  const napoveda = prubeh?.textContent;

  function ukaz() {
    const { data, na_uvodu: naUvodu } = galerie;
    seznam.innerHTML = data.length
      ? data.map((f, i) => kartaFotky(f, i, data.length, naUvodu, muze)).join('')
      : '<p class="sekce__napoveda">Galerie je prázdná. Na úvodní stránce se zatím neukazuje.</p>';
  }

  // Jedna úprava po druhé. Po chybě se galerie načte znovu, aby obrazovka
  // neukazovala něco jiného než web.
  async function uprav(prace) {
    if (pracuje) {
      hlaska('Počkej prosím, až se uloží předchozí změna.', 'chyba');
      return;
    }
    pracuje = true;
    seznam.setAttribute('aria-busy', 'true');
    try {
      await prace();
    } catch (chyba) {
      hlaska(chyba.message, 'chyba');
      galerie = await api.get('/galerie').catch(() => galerie);
    } finally {
      pracuje = false;
      seznam.removeAttribute('aria-busy');
      ukaz();
    }
  }

  ukaz();
  if (!muze) return;

  const vstupNove = koren.querySelector('[data-vstup="nove"]');
  const vstupVymena = koren.querySelector('[data-vstup="vymena"]');
  koren.querySelector('[data-pridat]').addEventListener('click', () => vstupNove.click());

  vstupNove.addEventListener('change', () => {
    const soubory = [...vstupNove.files];
    vstupNove.value = ''; // ať jde tutéž fotku vybrat znovu
    uprav(async () => {
      let pridano = 0;
      for (const [i, soubor] of soubory.entries()) {
        prubeh.textContent = `Nahrávám fotku ${i + 1} z ${soubory.length}…`;
        try {
          const { id } = await nahrajFotku(soubor);
          galerie = await api.post('/galerie', { soubor_id: id });
          pridano += 1;
        } catch (chyba) {
          hlaska(`${soubor.name}: ${chyba.message}`, 'chyba');
        }
      }
      prubeh.textContent = napoveda;
      if (pridano) hlaska(pridano === 1 ? 'Fotka je na konci galerie.' : `Přidáno fotek: ${pridano}. Jsou na konci galerie.`);
    });
  });

  vstupVymena.addEventListener('change', () => {
    const [soubor] = vstupVymena.files;
    vstupVymena.value = '';
    if (!soubor || !vymenovana) return;
    uprav(async () => {
      const { id } = await nahrajFotku(soubor);
      galerie = await api.put(`/galerie/${vymenovana}/fotka`, { soubor_id: id });
      hlaska('Fotka je vyměněná. Doplň k ní popis.');
    });
  });

  seznam.addEventListener('click', async (e) => {
    const tlacitko = e.target.closest('button');
    if (!tlacitko) return;
    const { posun, id, vymenit, odebrat } = tlacitko.dataset;

    if (posun) {
      await uprav(async () => {
        const poradi = galerie.data.map((f) => f.id);
        const odkud = poradi.indexOf(Number(id));
        const kam = odkud + Number(posun);
        if (kam < 0 || kam >= poradi.length) return;
        [poradi[odkud], poradi[kam]] = [poradi[kam], poradi[odkud]];
        galerie = await api.put('/galerie/poradi', { poradi });
      });
      // Překreslením zmizel fokus, bez vrácení by se klávesnicí nedalo posouvat dál.
      seznam.querySelector(`[data-id="${id}"][data-posun="${posun}"]`)?.focus();
    } else if (vymenit) {
      vymenovana = Number(vymenit);
      vstupVymena.click();
    } else if (odebrat) {
      const ano = await potvrd({
        nadpis: 'Odebrat fotku z galerie?',
        text: 'Z webu zmizí hned. Zpátky ji dostaneš jen novým nahráním.',
        potvrzeni: 'Odebrat',
      });
      if (ano) await uprav(async () => { galerie = await api.del(`/galerie/${Number(odebrat)}`); });
    }
  });

  seznam.addEventListener('change', (e) => {
    const pole = e.target.closest('[data-popis]');
    if (!pole) return;
    uprav(async () => {
      galerie = await api.patch(`/galerie/${pole.dataset.popis}`, { popis: pole.value });
      hlaska('Popis je uložený.');
    });
  });
}
