// Povinná změna hesla, které zadal správce. Dokud neproběhne, server nepustí
// k ničemu jinému, takže tahle obrazovka stojí místo celé administrace.

import { api } from '../api.js';
import { esc, pole, ukazChybyPoli, hlaska, hlavaPrihlaseni } from '../ui.js';

export function vykresli(koren, { jmeno, poZmene, odhlasit }) {
  koren.innerHTML = `
    <div class="prihlaseni"><div class="prihlaseni__box">
      ${hlavaPrihlaseni()}
      <form class="panel" id="form-zmena-hesla" novalidate>
        <h1 class="nadpis-2" style="margin-bottom:6px">Zvol si vlastní heslo</h1>
        <p class="text-faint" style="margin-bottom:16px">
          Ahoj ${esc(jmeno)}, heslo k účtu ti zadal správce. Než začneš, změň si ho na svoje.
        </p>
        ${pole({ klic: 'stare', popisek: 'Heslo od správce', typ: 'heslo', povinne: true })}
        ${pole({
          klic: 'nove',
          popisek: 'Nové heslo',
          typ: 'heslo',
          napoveda: 'Alespoň 10 znaků. Klidně celá věta — dlouhé heslo je bezpečnější než složité.',
          povinne: true,
        })}
        ${pole({ klic: 'nove2', popisek: 'Nové heslo znovu', typ: 'heslo', povinne: true })}
        <button type="submit" class="btn btn--hlavni btn--blok">Změnit heslo a pokračovat</button>
        <div style="margin-top:14px;text-align:center">
          <button type="button" class="text-faint" data-odhlasit
                  style="text-decoration:underline">Odhlásit se</button>
        </div>
      </form>
    </div></div>`;

  const form = koren.querySelector('#form-zmena-hesla');
  const hodnota = (klic) => form.querySelector(`[name="${klic}"]`).value;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (hodnota('nove') !== hodnota('nove2')) {
      ukazChybyPoli(form, { nove2: 'Hesla se neshodují.' });
      return;
    }

    const tlacitko = form.querySelector('button[type="submit"]');
    tlacitko.disabled = true;
    try {
      await api.post('/zmena-hesla', { stare: hodnota('stare'), nove: hodnota('nove') });
      hlaska('Heslo je změněné.', 'ok');
      await poZmene();
    } catch (err) {
      if (!ukazChybyPoli(form, err.detaily)) hlaska(err.message, 'chyba');
      tlacitko.disabled = false;
    }
  });

  form.querySelector('[data-odhlasit]').addEventListener('click', odhlasit);
  form.querySelector('[name="stare"]').focus();
}
