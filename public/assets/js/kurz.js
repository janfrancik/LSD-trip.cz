/* ==========================================================================
   LSD — přihláška na termín, objednávka poukazu, poptávka
   ==========================================================================

   Stránky vykresluje server (src/web/kurzy.js a nakup.js), takže obsah je v HTML
   i bez JavaScriptu. Tenhle skript přidává dvě věci, které se bez něj
   neobejdou: odeslání formuláře bez opuštění stránky a přidávání dalších
   účastníků.

   Kurz s otevřeným termínem má přihlášku (POST /api/prihlasky), kurz bez
   termínu poptávku (POST /api/poptavky). Obojí končí stejně: ozveme se.
   ========================================================================== */

(function () {
  'use strict';

  function rekni(form, text, chyba) {
    var stav = form.querySelector('[data-stav]');
    if (!stav) return;
    stav.textContent = text;
    stav.className = 'poptavka__stav' + (chyba ? ' poptavka__stav--chyba' : '');
  }

  function hodnota(form, jmeno) {
    var prvek = form.querySelector('[name="' + jmeno + '"]');
    return prvek ? String(prvek.value || '').trim() : '';
  }

  // Do innerHTML nikdy nic nevkládáme syrové, ani text ze své vlastní API.
  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function posli(adresa, telo) {
    return fetch(adresa, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(telo)
    }).then(function (odpoved) {
      return odpoved.json().catch(function () { return {}; }).then(function (data) {
        if (!odpoved.ok) {
          var chyba = new Error(data.chyba || 'Nepodařilo se to odeslat.');
          chyba.stav = odpoved.status;
          chyba.detaily = data.detaily || null;
          throw chyba;
        }
        return data;
      });
    });
  }

  /* ------------------------------------------------------------ poptávka */

  /* Na jedné stránce jich může být víc: poptávka kurzu a dotaz z bubliny. */
  Array.prototype.forEach.call(document.querySelectorAll('[data-poptavka]'), function (poptavka) {
    var odesilamPoptavku = false;

    poptavka.addEventListener('submit', function (e) {
      e.preventDefault();
      if (odesilamPoptavku) return;

      var jmeno = hodnota(poptavka, 'jmeno');
      var email = hodnota(poptavka, 'email');
      if (jmeno.length < 2 || email.indexOf('@') === -1) {
        rekni(poptavka, 'Vyplň prosím jméno a platný e-mail, ať se máme kam ozvat.', true);
        return;
      }
      var jeDotaz = poptavka.hasAttribute('data-dotaz');
      if (jeDotaz && !hodnota(poptavka, 'zprava')) {
        rekni(poptavka, 'Napiš prosím, na co se chceš zeptat.', true);
        return;
      }

      var tlacitko = poptavka.querySelector('[data-odeslat]');
      var popisTlacitka = tlacitko.textContent;
      odesilamPoptavku = true;
      tlacitko.disabled = true;
      tlacitko.textContent = 'Odesílám…';
      rekni(poptavka, '');

      var predmet = poptavka.getAttribute('data-predmet');
      var radky = jeDotaz ? [] : [predmet || 'Kurz: ' + poptavka.getAttribute('data-kurz')];
      if (hodnota(poptavka, 'termin')) radky.push('Termín: ' + hodnota(poptavka, 'termin'));
      if (hodnota(poptavka, 'zprava')) radky.push('', hodnota(poptavka, 'zprava'));

      posli('/api/poptavky', {
        jmeno: jmeno,
        email: email,
        telefon: hodnota(poptavka, 'telefon'),
        zprava: radky.join('\n').trim(),
        web: hodnota(poptavka, 'web')
      })
        .then(function (data) {
          poptavka.querySelector('.field-grid').hidden = true;
          poptavka.querySelector('[name="zprava"]').hidden = true;
          tlacitko.hidden = true;
          rekni(poptavka, jeDotaz
            ? 'Děkujeme. ' + data.zprava
            : 'Poptávka odeslána, ozveme se. Nic teď neplatíš a nic není závazné.');
        })
        .catch(function (chyba) {
          odesilamPoptavku = false;
          tlacitko.disabled = false;
          tlacitko.textContent = popisTlacitka;
          rekni(poptavka, chyba.message + ' Zkus to prosím znovu, nebo nám zavolej.', true);
        });
    });
  });

  /* -------------------------------------------------------------- společné */

  function koruny(hal) {
    return String(Math.round(hal / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0Kč';
  }

  function vybranaVolba(form, jmeno) {
    return form.querySelector('[name="' + jmeno + '"]:checked');
  }

  /* Orientační součet. Skutečnou cenu počítá server z ceníku. */
  function ukazSouhrn(form, cenaZaKus, pocet, priplatek) {
    var cena = form.querySelector('[data-souhrn-cena]');
    var popis = form.querySelector('[data-souhrn-popis]');
    if (!cena || !popis) return;
    var znama = cenaZaKus !== '' && cenaZaKus != null;
    popis.textContent = znama
      ? pocet + ' × ' + koruny(Number(cenaZaKus)) + (priplatek ? ' + příplatek ' + koruny(priplatek) : '')
      : 'Cena';
    cena.textContent = znama ? koruny(Number(cenaZaKus) * pocet + (priplatek || 0)) : 'domluvíme';
    var radek = form.querySelector('[data-souhrn]');
    if (radek) radek.hidden = false;
  }

  function ukazProdavajiciho(form, volba) {
    var veta = form.querySelector('[data-souhrn-prodavajici]');
    var text = volba && volba.getAttribute('data-prodavajici');
    if (veta && text) veta.textContent = text;
    var firma = volba && volba.getAttribute('data-firma');
    if (!firma) return;
    form.querySelectorAll('[data-souhlas-firmy]').forEach(function (blok) {
      blok.hidden = blok.getAttribute('data-souhlas-firmy') !== firma;
    });
  }

  function souhlasi(form, jmeno) {
    return Array.prototype.some.call(form.querySelectorAll('[name="souhlas_' + jmeno + '"]'), function (prvek) {
      return prvek.checked && !prvek.closest('[data-souhlas-firmy][hidden]');
    });
  }

  document.querySelectorAll('[data-tisk]').forEach(function (tlacitko) {
    tlacitko.addEventListener('click', function () { window.print(); });
  });

  /* ------------------------------------------------------- dárkový poukaz */

  /* Server podle klíče pozná dvojí odeslání a nezaloží objednávku dvakrát. */
  function novyKlic() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = window.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var hex = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  var poukaz = document.querySelector('[data-poukaz]');
  if (poukaz) {
    var klic = novyKlic();
    var odesilamPoukaz = false;
    var tlacitkoPoukazu = poukaz.querySelector('[data-odeslat]');

    var prekresliPoukaz = function () {
      var volba = vybranaVolba(poukaz, 'slug');
      ukazSouhrn(poukaz, volba.getAttribute('data-cena'), Number(hodnota(poukaz, 'pocet_osob')));
      ukazProdavajiciho(poukaz, volba);
      poukaz.querySelector('[data-nahled-nazev]').textContent = volba.getAttribute('data-nazev');
      poukaz.querySelector('[data-nahled-pro]').textContent = hodnota(poukaz, 'pro_koho') || '————';
    };
    poukaz.addEventListener('input', prekresliPoukaz);
    poukaz.addEventListener('change', prekresliPoukaz);
    prekresliPoukaz();

    var odemkniPoukaz = function () {
      odesilamPoukaz = false;
      tlacitkoPoukazu.disabled = false;
      tlacitkoPoukazu.textContent = 'Objednat poukaz';
    };
    /* Návrat tlačítkem Zpět: prohlížeč vrátí stránku tak, jak byla. */
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) { odemkniPoukaz(); prekresliPoukaz(); }
    });

    poukaz.addEventListener('submit', function (e) {
      e.preventDefault();
      if (odesilamPoukaz) return;

      var jmeno = hodnota(poukaz, 'jmeno');
      var email = hodnota(poukaz, 'email');
      if (jmeno.length < 2 || email.indexOf('@') === -1) {
        rekni(poukaz, 'Vyplň prosím svoje jméno a platný e-mail.', true);
        return;
      }
      if (!souhlasi(poukaz, 'poukaz')) {
        rekni(poukaz, 'Ještě prosím potvrď souhlas s podmínkami.', true);
        return;
      }

      odesilamPoukaz = true;
      tlacitkoPoukazu.disabled = true;
      tlacitkoPoukazu.textContent = 'Odesílám…';
      rekni(poukaz, '');

      posli('/api/poukazy', {
        klic: klic,
        slug: vybranaVolba(poukaz, 'slug').value,
        pocet_osob: Number(hodnota(poukaz, 'pocet_osob')),
        jmeno: jmeno,
        email: email,
        telefon: hodnota(poukaz, 'telefon'),
        pro_koho: hodnota(poukaz, 'pro_koho'),
        vzkaz: hodnota(poukaz, 'vzkaz'),
        souhlas: true,
        web: hodnota(poukaz, 'web')
      })
        .then(function (data) {
          klic = novyKlic();
          if (data.odkaz) location.assign(data.odkaz);
          else rekni(poukaz, 'Objednávku máme.');
        })
        .catch(function (chyba) {
          odemkniPoukaz();
          rekni(poukaz, chyba.message + (chyba.stav ? '' : ' Zkus to prosím znovu, nebo nám zavolej.'), true);
        });
    });
  }

  /* ----------------------------------------------------------- přihláška */

  var prihlaska = document.querySelector('[data-prihlaska]');
  if (!prihlaska) return;

  var obalUcastniku = prihlaska.querySelector('[data-ucastnici]');
  var sablonaUcastnika = obalUcastniku.firstElementChild.cloneNode(true);
  var odesilam = false;

  function precisluj() {
    var vsichni = obalUcastniku.querySelectorAll('[data-ucastnik]');
    for (var i = 0; i < vsichni.length; i++) {
      vsichni[i].querySelector('[data-cislo]').textContent = String(i + 1);
      // Prvního účastníka odebrat nejde - bez něj by přihláška neměla smysl.
      var odebrat = vsichni[i].querySelector('[data-odebrat]');
      if (odebrat) odebrat.hidden = vsichni.length < 2;
    }
  }

  prihlaska.querySelector('[data-pridat-ucastnika]').addEventListener('click', function () {
    var vsichni = obalUcastniku.querySelectorAll('[data-ucastnik]');
    if (vsichni.length >= 10) {
      rekni(prihlaska, 'Víc než deset lidí naráz raději domluvíme telefonem.', true);
      return;
    }
    var novy = sablonaUcastnika.cloneNode(true);
    novy.querySelectorAll('input').forEach(function (vstup) {
      if (vstup.type === 'checkbox') vstup.checked = false;
      else vstup.value = '';
    });
    obalUcastniku.appendChild(novy);
    precisluj();
    prekresliSouhrn();
    novy.querySelector('input').focus();
  });

  obalUcastniku.addEventListener('click', function (e) {
    var odebrat = e.target.closest('[data-odebrat]');
    if (!odebrat) return;
    odebrat.closest('[data-ucastnik]').remove();
    precisluj();
    prekresliSouhrn();
  });

  /* Termín může mít vlastní cenu, ta ale platí jen pro variantu, na kterou
     je vypsaný. U ostatních variant se bere cena z nabídky. */
  var priplatky = JSON.parse(prihlaska.getAttribute('data-priplatky') || 'null');

  function priplatekCelkem() {
    if (!priplatky) return 0;
    return ucastniciZFormulare().reduce(function (soucet, u) {
      if (!u.vaha_kg) return soucet;
      if (u.vaha_kg > priplatky.nadKg) return soucet + priplatky.nadHal;
      return soucet + (u.vaha_kg >= priplatky.odKg ? priplatky.odHal : 0);
    }, 0);
  }

  function prekresliSouhrn() {
    var termin = prihlaska.querySelector('[name="termin_id"]').selectedOptions[0];
    var varianta = vybranaVolba(prihlaska, 'varianta');
    var cena = varianta && varianta.value !== termin.getAttribute('data-produkt')
      ? varianta.getAttribute('data-cena')
      : termin.getAttribute('data-cena');
    ukazProdavajiciho(prihlaska, varianta);
    ukazSouhrn(prihlaska, cena, obalUcastniku.querySelectorAll('[data-ucastnik]').length, priplatekCelkem());
  }
  prihlaska.addEventListener('change', prekresliSouhrn);

  precisluj();
  prekresliSouhrn();

  function ucastniciZFormulare() {
    return Array.prototype.map.call(
      obalUcastniku.querySelectorAll('[data-ucastnik]'),
      function (blok) {
        function pole(klic) {
          var prvek = blok.querySelector('[data-pole="' + klic + '"]');
          if (!prvek) return null;
          return prvek.type === 'checkbox' ? prvek.checked : String(prvek.value || '').trim();
        }
        return {
          jmeno: pole('jmeno') || '',
          datum_narozeni: pole('datum_narozeni') || null,
          vaha_kg: pole('vaha_kg') ? Number(pole('vaha_kg')) : null,
          doklada_prohlidku: pole('doklada_prohlidku') === true,
          zajisti_souhlas_zastupce: pole('zajisti_souhlas_zastupce') === true
        };
      }
    );
  }

  function zaskrtnuto(jmeno) {
    return souhlasi(prihlaska, jmeno);
  }

  /* Plný termín není slepá ulička: server pošle další termíny toho kurzu
     a my je nabídneme ke kliknutí. Čekací listinu nevedeme. */
  function nabidniDalsiTerminy(terminy) {
    if (!terminy || !terminy.length) return '';
    var vyber = prihlaska.querySelector('[name="termin_id"]');
    var volne = terminy.filter(function (t) {
      return Array.prototype.some.call(vyber.options, function (o) {
        return String(o.value) === String(t.id);
      });
    });
    if (!volne.length) return '';
    return ' Zkus jiný termín — vybrali jsme ti nejbližší volný.';
  }

  prihlaska.addEventListener('submit', function (e) {
    e.preventDefault();
    if (odesilam) return;

    var ucastnici = ucastniciZFormulare();
    var prazdny = ucastnici.some(function (u) { return u.jmeno.length < 2; });
    if (prazdny) {
      rekni(prihlaska, 'Vyplň prosím jméno u každého účastníka.', true);
      return;
    }
    if (priplatky && ucastnici.some(function (u) { return !u.vaha_kg; })) {
      rekni(prihlaska, 'Vyplň prosím hmotnost každého účastníka, závisí na ní cena.', true);
      return;
    }

    var jmeno = hodnota(prihlaska, 'jmeno');
    var email = hodnota(prihlaska, 'email');
    if (jmeno.length < 2 || email.indexOf('@') === -1) {
      rekni(prihlaska, 'Vyplň prosím jméno a platný e-mail, ať se máme kam ozvat.', true);
      return;
    }
    if (!zaskrtnuto('vop') || !zaskrtnuto('gdpr') || !zaskrtnuto('zdravi')) {
      rekni(prihlaska, 'Bez všech tří souhlasů přihlášku zpracovat nemůžeme.', true);
      return;
    }

    var tlacitko = prihlaska.querySelector('[data-odeslat]');
    odesilam = true;
    tlacitko.disabled = true;
    tlacitko.textContent = 'Odesílám…';
    rekni(prihlaska, '');

    posli('/api/prihlasky', {
      termin_id: hodnota(prihlaska, 'termin_id'),
      jmeno: jmeno,
      email: email,
      telefon: hodnota(prihlaska, 'telefon'),
      mesto: hodnota(prihlaska, 'mesto'),
      ucastnici: ucastnici,
      zprava: hodnota(prihlaska, 'zprava'),
      varianta: vybranaVolba(prihlaska, 'varianta') ? vybranaVolba(prihlaska, 'varianta').value : null,
      poukaz_kod: hodnota(prihlaska, 'poukaz_kod'),
      souhlas_vop: zaskrtnuto('vop'),
      souhlas_gdpr: zaskrtnuto('gdpr'),
      souhlas_zdravi: zaskrtnuto('zdravi'),
      web: hodnota(prihlaska, 'web')
    })
      .then(function (data) {
        hotovo(data);
      })
      .catch(function (chyba) {
        odesilam = false;
        tlacitko.disabled = false;
        tlacitko.textContent = 'Odeslat přihlášku';

        if (chyba.stav === 409 && chyba.detaily && chyba.detaily.dalsi_terminy) {
          var dalsi = chyba.detaily.dalsi_terminy;
          rekni(prihlaska, chyba.message + nabidniDalsiTerminy(dalsi), true);
          // Vybereme první volný termín, ať se dá rovnou odeslat znovu.
          var vyber = prihlaska.querySelector('[name="termin_id"]');
          for (var i = 0; i < dalsi.length; i++) {
            var moznost = Array.prototype.find.call(vyber.options, function (o) {
              return String(o.value) === String(dalsi[i].id);
            });
            if (moznost) { vyber.value = moznost.value; break; }
          }
          return;
        }
        if (chyba.detaily && chyba.detaily.poukaz_kod) {
          rekni(prihlaska, chyba.message, true);
          prihlaska.querySelector('[name="poukaz_kod"]').focus();
          return;
        }
        rekni(prihlaska, chyba.message + ' Zkus to prosím znovu, nebo nám zavolej.', true);
      });
  });

  /* Po odeslání zůstane na stránce potvrzení s číslem přihlášky - je to
     první věc, na kterou se člověk ptá, když volá. */
  function hotovo(data) {
    var varovani = (data.varovani || []).length
      ? '<p class="poptavka__stav poptavka__stav--chyba">Všimli jsme si: ' +
        data.varovani.join('; ') +
        '. Nevadí to, ale ozveme se a domluvíme se.</p>'
      : '';

    prihlaska.innerHTML =
      '<div class="done" style="padding:0">' +
        '<div class="done__check" aria-hidden="true">✓</div>' +
        '<h3 class="done__title">Přihláška přijata</h3>' +
        /* Co se stalo s e-mailem, ví server - podle režimu odesílání. Dřív
           tu bylo natvrdo „Potvrzení jsme poslali e-mailem“, což v režimu
           bez odesílání zákazníkům nebyla pravda. */
        '<p class="done__text">Číslo přihlášky <strong>' + data.kod + '</strong>. ' +
          esc(data.zprava || 'Přihlášku máme.') + ' ' +
          'Termín ' + (data.termin || '') + ' ti držíme.</p>' +
        varovani +
        (data.odkaz
          ? '<p style="margin-top:18px"><a class="btn ' + (data.lze_zaplatit ? 'btn--primary' : 'btn--outline') + '" href="' + data.odkaz +
            '">' + (data.lze_zaplatit ? 'Zobrazit a zaplatit' : 'Zobrazit přihlášku') + '</a></p>'
          : '') +
      '</div>';
    prihlaska.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
})();
