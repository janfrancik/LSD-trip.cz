/* ==========================================================================
   LSD — aplikace (router + stav + renderování)
   ========================================================================== */

(function (D) {
  'use strict';

  /* ---------------------------------------------------------------- utils */

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function attr(v) { return esc(v); }

  function czk(n) {
    return Number(n).toLocaleString('cs-CZ').replace(/ /g, ' ') + ' Kč';
  }

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* Nabídka i termíny přicházejí z databáze. Dokud se nenačtou, drží se tu
     prázdné pole, místo aby web blikl chybou. */
  var kurzy = [];
  var kurzTerminy = [];
  var tandemy = [];
  var tandemTerminy = [];

  function nactiZApi(adresa) {
    return fetch(adresa)
      .then(function (o) { return o.ok ? o.json() : { data: [] }; })
      .then(function (d) { return d.data || []; })
      .catch(function () { return []; });
  }

  function nactiNabidku() {
    return Promise.all([
      nactiZApi('/api/produkty?typ=kurz'),
      nactiZApi('/api/terminy?typ=kurz'),
      nactiZApi('/api/produkty?typ=tandem'),
      nactiZApi('/api/terminy?typ=tandem')
    ]).then(function (vysledky) {
      kurzy = vysledky[0];
      kurzTerminy = vysledky[1];
      tandemy = vysledky[2];
      tandemTerminy = vysledky[3];
    });
  }

  function cenaProduktu(p) {
    return p.cena_na_dotaz || p.cena_hal == null ? 'Cena na dotaz' : czk(p.cena_hal / 100);
  }

  /* Karta na titulku. Tandem bez vlastní fotky dostane obrázek z data.js. */
  function kurzNaKartu(k) {
    return {
      title: k.nazev,
      tag: k.stitek || 'Kurz',
      short: k.perex || '',
      price: cenaProduktu(k),
      img: k.foto ? k.foto.url : null,
      path: '/kurz/' + k.slug
    };
  }

  function tandemNaKartu(t, i) {
    return {
      title: t.nazev,
      tag: t.stitek || 'Tandem',
      short: t.perex || '',
      price: cenaProduktu(t),
      img: t.foto ? t.foto.url : (i % 2 ? D.IMG.tandemCam : D.IMG.tandem),
      route: 'tandem'
    };
  }

  /* ---------------------------------------------------------------- state */

  var state = {
    route: 'home',
    param: null,
    menuOpen: false,
    filter: 'Vše',
    form: { name: '', email: '', note: '' },
    faqOpen: null,
    contactSent: false,
    contactSentName: '',
    contactSending: false,
    contactError: null
  };

  /* --------------------------------------------------------------- router */

  var ROUTES = {
    'home': 1, 'tandem': 1, 'kalendar': 1, 'galerie': 1, 'onas': 1, 'faq': 1, 'kontakt': 1
  };

  /* Stránky s normální adresou, které vykresluje server. Odchází se na ně
     z aplikace pryč a staré odkazy (#/kurzy, #/poukaz) tam přesměrují. */
  var CESTY = {
    kurzy: '/kurzy',
    poukaz: '/darkovy-poukaz',
    termin: '/tandem',
    booking: '/tandem'
  };

  /* Trasa aplikace začíná `#/` (`#/kontakt`, `#/faq`). Cokoli jiného
     je kotva na prvek v téže stránce (`#prihlaska`) a routeru do toho nic
     není. Prázdný hash ani samotné `#` kotva nejsou. */
  function jeKotva(hash) {
    var h = String(hash || '');
    return h.length > 1 && h.charAt(0) === '#' && h.charAt(1) !== '/';
  }

  /* Posun na kotvu si děláme sami, protože nad obsahem je pevná hlavička -
     prohlížeč by odroloval tak, že by nadpis zůstal schovaný pod ní. */
  function posunNaKotvu(hash) {
    var id = String(hash || '').slice(1);
    if (!id) return;

    var cil = document.getElementById(id);
    if (!cil) return;

    measureHeader();
    var hlavicka = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue('--header-h'), 10
    ) || 0;

    var y = cil.getBoundingClientRect().top + window.pageYOffset - hlavicka - 12;
    window.scrollTo({ top: y < 0 ? 0 : y, behavior: 'smooth' });

    /* Ať na kotvu navazuje i klávesnice a čtečka, ne jen pohled. */
    if (!cil.hasAttribute('tabindex')) cil.setAttribute('tabindex', '-1');
    cil.focus({ preventScroll: true });
  }

  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('/').filter(Boolean);
    var route = parts[0] || 'home';
    if (!ROUTES[route]) route = 'home';
    return { route: route, param: parts[1] || null };
  }

  function navigate(path, replace) {
    var cista = String(path).replace(/^[#/]+/, '').split('/')[0];
    if (CESTY[cista]) {
      if (replace) location.replace(CESTY[cista]);
      else location.assign(CESTY[cista]);
      return;
    }

    var target = '#/' + String(path).replace(/^\/+/, '');
    if (location.hash === target) { applyRoute(true); return; }
    if (replace) location.replace(target);
    else location.hash = target;
  }

  function applyRoute(forceScroll) {
    var parsed = parseHash();

    // Starý odkaz vede na stránku, kterou dnes vykresluje server.
    var zbytek = (location.hash || '').replace(/^#\/?/, '').split('/')[0];
    if (CESTY[zbytek]) { location.replace(CESTY[zbytek]); return; }

    state.route = parsed.route;
    state.param = parsed.param;
    state.menuOpen = false;

    render();
    if (forceScroll !== false) window.scrollTo(0, 0);

    var main = qs('#main');
    if (main) {
      main.setAttribute('tabindex', '-1');
      main.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------- fragmenty */

  function btn(label, cls, action, data, disabled) {
    return '<button type="button" class="btn ' + cls + '" data-action="' + attr(action) + '"' +
      (data ? ' data-arg="' + attr(data) + '"' : '') +
      (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>';
  }

  function sectionHead(title, linkLabel, linkAction) {
    return '<div class="section__head">' +
      '<h2 class="section__title">' + esc(title) + '</h2>' +
      (linkLabel ? '<button type="button" class="section__link" data-action="' + attr(linkAction) + '">' + esc(linkLabel) + '</button>' : '') +
      '</div>';
  }

  /* Karta produktu. Kurzy mají vlastní stránku na normální adrese, takže
     u nich je to odkaz - dá se otevřít v novém panelu a najde ho vyhledávač.
     Zbytek webu zatím routuje na # a zůstává tlačítkem. */
  function productCard(p) {
    var otevri = p.path
      ? '<a class="card card--link" href="' + attr(p.path) + '">'
      : '<button type="button" class="card card--link" data-action="go" data-arg="' + attr(p.route) + '">';
    var zavri = p.path ? '</a>' : '</button>';

    return otevri +
      '<div class="card__media' + (p.img ? '' : ' card__media--prazdna') + '"' +
        (p.img ? ' style="background-image:url(' + attr(p.img) + ')"' : '') + '>' +
        '<span class="card__tag">' + esc(p.tag) + '</span>' +
      '</div>' +
      '<div class="card__body">' +
        '<h3 class="card__title">' + esc(p.title) + '</h3>' +
        '<p class="card__text">' + esc(p.short) + '</p>' +
        '<div class="card__foot">' +
          '<span class="card__price">' + esc(p.price) + '</span>' +
          '<span class="card__cta">Detail →</span>' +
        '</div>' +
      '</div>' +
    zavri;
  }

  /* Řádek v seznamu nejbližších termínů na titulce. */
  function terminRow(t) {
    var full = t.volno === 0;
    var obsazenost = t.kapacita
      ? (t.kapacita - (t.volno || 0)) + ' / ' + t.kapacita + ' obsazeno'
      : (t.volno === null ? 'bez omezení' : t.volno + ' volných míst');

    var zacatek = full
      ? '<div class="termrow termrow--full">'
      : '<a class="termrow" href="' + attr(t.odkaz) + '">';
    var konec = full ? '</div>' : '</a>';

    return zacatek +
      '<span class="termrow__date">' + esc(t.date) + '</span>' +
      '<span>' +
        '<span class="termrow__type">' + esc(t.type) + '</span>' +
        '<span class="termrow__place">' + esc(t.place) + '</span>' +
      '</span>' +
      '<span class="termrow__spots">' + esc(obsazenost) + '</span>' +
      '<span class="termrow__cta' + (full ? ' termrow__cta--off' : '') + '">' + (full ? 'Obsazeno' : 'Rezervovat →') + '</span>' +
    konec;
  }

  function terminNaRadek(t, odkaz) {
    return {
      iso: t.datum, date: datumCesky(t.datum), type: t.nazev, place: t.misto || '',
      kapacita: t.kapacita, volno: t.volno, odkaz: odkaz
    };
  }

  function kurzTerminNaRadek(t) {
    return terminNaRadek(t, '/kurz/' + t.kurz_slug + '#terminy');
  }

  function tandemTerminNaRadek(t) {
    return terminNaRadek(t, '/tandem?termin=' + t.id);
  }

  /* "2026-10-10" na "10. 10. 2026". Den na kalendáři, žádná zóna. */
  function datumCesky(iso) {
    var c = String(iso).slice(0, 10).split('-');
    return Number(c[2]) + '. ' + Number(c[1]) + '. ' + c[0];
  }

  /* Nejbližší termíny napříč zdroji, seřazené podle dne. */
  function nejblizsiTerminy() {
    return tandemTerminy.map(tandemTerminNaRadek)
      .concat(kurzTerminy.map(kurzTerminNaRadek))
      .sort(function (a, b) { return a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0; });
  }

  var DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

  function denVTydnu(iso) {
    return DNY[new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getUTCDay()];
  }

  /* "08:00:00" z databáze na "8:00". */
  function casTerminu(t) {
    if (t.popis_casu) return t.popis_casu;
    if (!t.cas_od) return '';
    var od = String(t.cas_od).slice(0, 5).replace(/^0/, '');
    return t.cas_do ? od + '–' + String(t.cas_do).slice(0, 5).replace(/^0/, '') : 'od ' + od;
  }

  function tableRow(t) {
    var full = t.volno === 0;
    var obsazeno = t.kapacita ? t.kapacita - t.volno : 0;
    var tag = full ? 'div' : 'a';
    return '<' + tag + (full ? '' : ' href="/tandem?termin=' + attr(t.id) + '"') +
      ' class="table__row' + (full ? ' table__row--full' : '') + '">' +
      '<span>' +
        '<span class="cell__date">' + esc(datumCesky(t.datum)) + '</span>' +
        '<span class="cell__day">' + esc(denVTydnu(t.datum)) + '</span>' +
      '</span>' +
      '<span>' +
        '<span class="cell__type">' + esc(t.nazev) + '</span>' +
        '<span class="cell__sub">' + esc([t.misto, casTerminu(t)].filter(Boolean).join(' · ')) + '</span>' +
      '</span>' +
      '<span>' +
        '<span class="cell__label">Obsazenost</span>' +
        (t.kapacita
          ? '<span class="progress"><span class="progress__bar" style="width:' +
              Math.round((obsazeno / t.kapacita) * 100) + '%"></span></span>' +
            '<span class="progress__text">' + obsazeno + ' / ' + t.kapacita + ' obsazeno</span>'
          : '<span class="progress__text">volno</span>') +
      '</span>' +
      '<span>' +
        '<span class="cell__label">Cena</span>' +
        '<span class="cell__price">' + esc(t.cena_na_dotaz || t.cena_hal == null ? 'na dotaz' : czk(t.cena_hal / 100)) + '</span>' +
      '</span>' +
      '<span class="cell__cta' + (full ? ' cell__cta--off' : '') + '">' + (full ? 'Obsazeno' : 'Rezervovat →') + '</span>' +
    '</' + tag + '>';
  }

  /* ------------------------------------------------------------- stránky */

  function viewHome() {
    var nadchazejici = nejblizsiTerminy();
    var spots = nadchazejici.reduce(function (a, t) { return a + (t.volno || 0); }, 0);

    return '' +
    '<section class="hero">' +
      '<img class="hero__media" src="' + attr(D.IMG.hero) + '" alt="Tandemový seskok nad Vysočinou" fetchpriority="high" />' +
      '<div class="hero__scrim"></div>' +
      '<div class="container hero__content">' +
        '<p class="hero__eyebrow">Letiště Jihlava — Henčov · od roku 2009</p>' +
        '<h1 class="hero__title">Skoč. Zbytek už je jen vzduch.</h1>' +
        '<p class="hero__text">Tandemové seskoky, kurzy pro vlastní licenci a dárkové poukazy. Vedeme lidi přes strach už sedmnáct let — a všechny jsme přivedli zpátky na zem.</p>' +
        '<div class="hero__actions">' +
          btn('Vybrat termín', 'btn--primary', 'go', 'kalendar') +
          btn('Jak tandem probíhá', 'btn--outline', 'go', 'tandem') +
        '</div>' +
      '</div>' +
    '</section>' +

    '<div class="stats-wrap"><div class="container"><div class="stats">' +
      '<div class="stat"><div class="stat__num">4 000 m</div><div class="stat__label">Výskoková výška</div></div>' +
      '<div class="stat"><div class="stat__num">50 s</div><div class="stat__label">Volný pád</div></div>' +
      '<div class="stat"><div class="stat__num">17 let</div><div class="stat__label">Provozu bez nehody</div></div>' +
      // Čtvrtá dlaždice má smysl, jen když je co nabídnout. Mimo sezónu by
      // hlásila "0 volných míst", což je horší než nic.
      (nadchazejici.length
        ? '<div class="stat"><div class="stat__num">' + spots + '</div><div class="stat__label">Volných míst v nejbližších termínech</div></div>'
        : '') +
    '</div></div></div>' +

    // Tandemy a kurzy z databáze v pořadí, které majitelka nastavila v administraci.
    '<section class="section container">' +
      sectionHead('Co u nás můžeš skočit', 'Všechny termíny →', 'go-kalendar') +
      '<div class="cards">' +
        tandemy.map(tandemNaKartu).concat(kurzy.map(kurzNaKartu)).map(productCard).join('') +
      '</div>' +
    '</section>' +

    // Mimo sezónu (nebo než majitelka vypíše nové termíny) se sekce neukáže
    // vůbec - místo prázdného seznamu nebo proběhlých dat vede odkaz na kontakt.
    (nadchazejici.length
      ? '<section class="section container">' +
          sectionHead('Nejbližší termíny', 'Celý kalendář →', 'go-kalendar') +
          '<div class="termlist">' + nadchazejici.slice(0, 5).map(terminRow).join('') + '</div>' +
        '</section>'
      : '<section class="section container">' +
          '<div class="box" style="text-align:center">' +
            '<h2 class="subhead" style="margin-bottom:10px">Termíny na další sezónu chystáme</h2>' +
            '<p class="prose" style="margin-bottom:22px">Napiš nám a ozveme se, jakmile budou vypsané. Rádi ti termín podržíme dopředu.</p>' +
            btn('Napsat nám', 'btn--primary', 'go', 'kontakt') +
          '</div>' +
        '</section>') +

    '<section class="section container">' +
      '<div class="feature-grid">' +
        '<button type="button" class="feature" data-action="go" data-arg="kurzy">' +
          '<img class="feature__media" src="' + attr(D.GAL[0]) + '" alt="Parašutistický výcvik" loading="lazy" />' +
          '<span class="feature__scrim"></span>' +
          '<span class="feature__body">' +
            '<span class="feature__kicker">Kurzy</span>' +
            '<span class="feature__title">Skákat sám za sebe</span>' +
            '<span class="feature__text">Od prvního výcviku až po vlastní licenci, krok za krokem s instruktorem.</span>' +
          '</span>' +
        '</button>' +
        '<button type="button" class="feature" data-action="go" data-arg="onas">' +
          '<img class="feature__media" src="' + attr(D.IMG.zv) + '" alt="Náš tým instruktorů" loading="lazy" />' +
          '<span class="feature__scrim"></span>' +
          '<span class="feature__body">' +
            '<span class="feature__kicker">Náš tým</span>' +
            '<span class="feature__title">Lidé, kterým věříš život</span>' +
            '<span class="feature__text">Instruktoři s kategorií D, tisíce seskoků, jeden společný standard: absolutní bezpečí.</span>' +
          '</span>' +
        '</button>' +
      '</div>' +
    '</section>' +

    '<section class="section container">' +
      '<div class="section__head"><h2 class="section__title">Aktuálně z letiště</h2></div>' +
      '<div class="cards cards--news">' +
        D.NEWS.map(function (n) {
          return '<article class="card">' +
            '<div class="card__media card__media--16-10" style="background-image:url(' + attr(n.img) + ')"></div>' +
            '<div class="card__body">' +
              '<h3 class="card__title">' + esc(n.title) + '</h3>' +
              '<p class="card__text">' + esc(n.text) + '</p>' +
            '</div>' +
          '</article>';
        }).join('') +
      '</div>' +
    '</section>' +

    '<section class="section container">' +
      '<div class="banner">' +
        '<div>' +
          '<h2 class="banner__title">Dárek, který si nikdo nezapomene</h2>' +
          '<p class="banner__text">Poukaz na tandem nebo kurz. Termín si obdarovaný vybere sám.</p>' +
        '</div>' +
        btn('Koupit poukaz', 'btn--primary btn--wide', 'go', 'poukaz') +
      '</div>' +
    '</section>';
  }

  function viewTandem() {
    return '' +
    '<section class="hero hero--sub">' +
      '<img class="hero__media" src="' + attr(D.IMG.tandem) + '" alt="Tandemový seskok" fetchpriority="high" />' +
      '<div class="hero__scrim"></div>' +
      '<div class="container hero__content">' +
        '<p class="hero__eyebrow">Pro každého od 8 let</p>' +
        '<h1 class="hero__title">Tandemový seskok</h1>' +
      '</div>' +
    '</section>' +

    '<div class="container section--first split">' +
      '<div>' +
        '<p class="prose-lg">Nejžádanější letecká aktivita v Čechách. Vyskočíš z 4 000 metrů připoutaný k instruktorovi, padesát sekund volného pádu, pak pět minut ticha pod padákem. Žádná zkušenost, žádný trénink — jen podpis a odvaha.</p>' +
        '<p class="prose">Na letišti jsi cca 2–3 hodiny: instruktáž, oblečení postroje, nástup do letadla, seskok a předání videa. Skákat můžeš od 8 let a do 110 kg, do 18 let s písemným souhlasem obou rodičů. Od 90 kg se připlácí.</p>' +
        '<h2 class="subhead">Jak to proběhne</h2>' +
        '<div class="steps">' +
          D.TANDEM_STEPS.map(function (s) {
            return '<div class="step">' +
              '<div class="step__n">' + esc(s.n) + '</div>' +
              '<div><div class="step__title">' + esc(s.title) + '</div><div class="step__text">' + esc(s.text) + '</div></div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</div>' +

      '<aside class="panel panel--sticky">' +
        '<div class="panel__label">Varianty a ceny</div>' +
        tandemy.map(function (t) {
          return { title: t.nazev, price: cenaProduktu(t), note: t.perex || '' };
        }).concat(D.TANDEM_SKUPINA).map(function (v) {
          return '<div class="variant">' +
            '<div class="variant__row">' +
              '<span class="variant__title">' + esc(v.title) + '</span>' +
              '<span class="variant__price">' + esc(v.price) + '</span>' +
            '</div>' +
            '<div class="variant__note">' + esc(v.note) + '</div>' +
          '</div>';
        }).join('') +
        '<div style="margin-top:22px">' + '<a class="btn btn--primary btn--block" href="/tandem">Vybrat termín</a>' + '</div>' +
        '<div style="margin-top:10px">' + btn('Koupit jako dárek', 'btn--outline btn--block', 'go', 'poukaz') + '</div>' +
      '</aside>' +
    '</div>';
  }

  function viewKalendar() {
    var visible = tandemTerminy.filter(function (t) {
      return state.filter !== 'Volná místa' || t.volno !== 0;
    });

    return '<div class="container section--first">' +
      '<p class="eyebrow">Volná místa v reálném čase</p>' +
      '<h1 class="display" style="margin-bottom:12px">Kalendář termínů</h1>' +
      // Kalendář je zatím o tandemech. Termíny kurzů mají vlastní stránku,
      // protože u nich nejde jen o den, ale o celý kurz.
      '<p class="prose" style="margin-bottom:28px">Tandemové dny. ' +
        'Termíny kurzů najdeš u <a href="/kurzy">jednotlivých kurzů</a>.</p>' +

      '<div class="filters" role="group" aria-label="Filtr termínů">' +
        D.FILTERS.map(function (f) {
          var on = state.filter === f;
          return '<button type="button" class="filter' + (on ? ' filter--active' : '') + '" data-action="filter" data-arg="' + attr(f) + '"' +
            ' aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(f) + '</button>';
        }).join('') +
      '</div>' +

      '<div class="table">' +
        '<div class="table__head"><div>Datum</div><div>Akce</div><div>Obsazenost</div><div>Cena</div><div></div></div>' +
        (visible.length
          ? visible.map(tableRow).join('')
          : tandemTerminy.length
            ? '<div class="empty">Pro tento filtr nemáme žádný termín</div>'
            : '<div class="empty">Termíny na další sezónu teprve chystáme. ' +
              'Napiš nám a ozveme se, jakmile budou vypsané.</div>') +
      '</div>' +
      '<p class="mono-note" style="margin-top:16px">Provoz závisí na počasí. O startech informujeme den předem SMS.</p>' +
    '</div>';
  }

  function viewGalerie() {
    return '<div class="container section--first">' +
      '<h1 class="display" style="margin-bottom:28px">Galerie</h1>' +
      '<div class="gallery">' +
        D.GAL.map(function (src, i) {
          return '<button type="button" class="gallery__item" data-action="lightbox" data-arg="' + i + '" aria-label="Otevřít fotografii ' + (i + 1) + '">' +
            '<span class="gallery__img" style="background-image:url(' + attr(src) + ')"></span>' +
          '</button>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  function viewOnas() {
    return '<div class="container section--first">' +
      '<p class="eyebrow">Spolek od roku 2009</p>' +
      '<h1 class="display" style="max-width:22ch;margin-bottom:26px">Letecká společnost dobrodruhů</h1>' +
      '<div class="about-grid">' +
        '<p>Jsme spolek zabývající se adrenalinovými sporty, zejména parašutismem. Sdružujeme všechny, co se rádi baví a nebojí se překonávat strach a překážky. Vytváříme prostor, kde se setkávají aktivní lidé realizující si své sny.</p>' +
        '<p>Instruktoři jsou ve svém oboru profesionálové a vždy dbají na naprosté bezpečí klientů. Jsme tu pro lidi, kteří rádi poznávají svět, mají chuť objevovat nové věci a především — poznávají sami sebe.</p>' +
      '</div>' +
      '<h2 class="section__title" style="font-size:clamp(24px,3.4vw,42px);margin-bottom:8px">Naši lidé</h2>' +
      '<p class="prose" style="max-width:60ch;margin-bottom:28px;font-size:15px">Jsme tým. Každý den se na sebe musíme spolehnout. Zodpovědnost a absolutní jistota jsou naším základním nástrojem.</p>' +
      '<div class="team">' +
        D.TEAM.map(function (m) {
          return '<article class="member">' +
            '<div class="member__photo" style="background-image:url(' + attr(m.img) + ')" role="img" aria-label="' + attr(m.name) + '"></div>' +
            '<div class="member__body">' +
              '<h3 class="member__name">' + esc(m.name) + '</h3>' +
              '<div class="member__role">' + esc(m.role) + '</div>' +
              '<p class="member__bio">' + esc(m.bio) + '</p>' +
            '</div>' +
          '</article>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  function viewFaq() {
    return '<div class="container container--narrow section--first">' +
      '<h1 class="display" style="margin-bottom:30px">Časté otázky</h1>' +
      '<div class="faq">' +
        D.FAQ.map(function (item, i) {
          var open = state.faqOpen === i;
          return '<div class="faq__item">' +
            '<button type="button" class="faq__q" data-action="faq" data-arg="' + i + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="faq-a-' + i + '">' +
              '<span class="faq__qtext">' + esc(item.q) + '</span>' +
              '<span class="faq__mark" aria-hidden="true">' + (open ? '−' : '+') + '</span>' +
            '</button>' +
            (open ? '<div class="faq__a" id="faq-a-' + i + '">' + esc(item.a) + '</div>' : '') +
          '</div>';
        }).join('') +
      '</div>' +
    '</div>';
  }

  function viewKontakt() {
    return '<div class="container section--first">' +
      '<h1 class="display" style="margin-bottom:34px">Kontakt</h1>' +
      '<div class="split split--tight">' +
        '<div>' +
          '<div class="contact-list">' +
            '<div><div class="contact__label">Telefon — rezervace tandemů</div><div class="contact__value"><a href="tel:+420777310959">+420 777 310 959</a></div></div>' +
            '<div><div class="contact__label">E-mail</div><div class="contact__value"><a href="mailto:info@lsd-trip.cz">info@lsd-trip.cz</a></div></div>' +
            '<div><div class="contact__label">Sídlo spolku</div><div class="contact__text">Letecká společnost dobrodruhů z.s.<br />Holečkova 789/49, Praha 5, 150 00</div></div>' +
            '<div><div class="contact__label">Kde skáčeme</div><div class="contact__text">Letiště Jihlava — Henčov</div></div>' +
          '</div>' +
        '</div>' +
        '<aside class="panel">' +
          '<h2 class="panel__title" style="margin-bottom:18px">Napiš nám</h2>' +
          /* Po odeslání zmizí formulář a zůstane potvrzení. Dokud tu zůstával
             vyplněný a měnil se jen text tlačítka, nebylo poznat, že zpráva
             odešla - a lidi klikali podruhé. */
          (state.contactSent
            ? '<div class="done" style="padding:0">' +
                '<div class="done__check" aria-hidden="true">✓</div>' +
                '<h3 class="done__title">Zpráva odešla</h3>' +
                '<p class="done__text">' +
                  (state.contactSentName ? 'Děkujeme, ' + esc(state.contactSentName) + '. ' : 'Děkujeme. ') +
                  'Ozveme se do 24 hodin.' +
                '</p>' +
                '<div style="margin-top:18px">' +
                  btn('Poslat další zprávu', 'btn--outline', 'reset-contact') +
                '</div>' +
              '</div>'
            : '<div class="field-stack">' +
                '<input class="field" type="text" autocomplete="name" placeholder="Jméno" aria-label="Jméno" value="' + attr(state.form.name) + '" data-form="name" />' +
                '<input class="field" type="email" autocomplete="email" placeholder="E-mail" aria-label="E-mail" value="' + attr(state.form.email) + '" data-form="email" />' +
                '<textarea class="field" style="min-height:130px" placeholder="Zpráva" aria-label="Zpráva" data-form="note">' + esc(state.form.note) + '</textarea>' +
              '</div>' +
              '<div style="margin-top:16px">' +
                btn(
                  state.contactSending ? 'Odesílám…' : 'Odeslat zprávu',
                  'btn--primary btn--block',
                  'send-contact',
                  null,
                  state.contactSending
                ) +
                (state.contactError
                  ? '<p style="margin-top:12px;color:var(--accent-lite);font-size:14px">' + esc(state.contactError) + '</p>'
                  : '') +
              '</div>') +
        '</aside>' +
      '</div>' +
    '</div>';
  }

  var VIEWS = {
    home: viewHome, tandem: viewTandem, kalendar: viewKalendar,
    galerie: viewGalerie, onas: viewOnas, faq: viewFaq, kontakt: viewKontakt
  };

  var TITLES = {
    home: 'LSD — Letecká společnost dobrodruhů | Tandemové seskoky Jihlava',
    tandem: 'Tandemový seskok — LSD',
    kalendar: 'Kalendář termínů — LSD',
    galerie: 'Galerie — LSD',
    onas: 'O nás a tým — LSD',
    faq: 'Časté otázky — LSD',
    kontakt: 'Kontakt — LSD'
  };

  /* -------------------------------------------------------------- render */

  function renderNav() {
    var current = state.route;
    var desktop = qs('#nav-desktop');
    var mobile = qs('#mobile-menu');

    // Kurzy mají normální adresu (vykresluje je server), zbytek zatím #.
    // Odkaz na # se obslouží v aplikaci, odkaz na cestu normálně prohlížečem.
    function odkaz(n) { return CESTY[n.route] || ('#/' + n.route); }

    desktop.innerHTML = D.NAV.map(function (n) {
      var on = current === n.route;
      return '<a class="nav__item' + (on ? ' nav__item--active' : '') + '" href="' + attr(odkaz(n)) + '" data-link' +
        (on ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</a>';
    }).join('');

    mobile.innerHTML = D.NAV.map(function (n) {
      var on = current === n.route;
      return '<a class="mobile-menu__item' + (on ? ' mobile-menu__item--active' : '') + '" href="' + attr(odkaz(n)) + '" data-link' +
        (on ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</a>';
    }).join('') +
    '<a class="mobile-menu__item mobile-menu__item--accent" href="/darkovy-poukaz" data-link>Dárkový poukaz</a>';

    mobile.hidden = !state.menuOpen;
    var burger = qs('#burger');
    burger.setAttribute('aria-expanded', state.menuOpen ? 'true' : 'false');
    burger.setAttribute('aria-label', state.menuOpen ? 'Zavřít menu' : 'Otevřít menu');
  }

  function render() {
    var view = VIEWS[state.route] || viewHome;
    qs('#main').innerHTML = view();
    renderNav();
    document.title = TITLES[state.route] || TITLES.home;
    measureHeader();
  }

  function measureHeader() {
    var h = qs('#site-header');
    if (!h) return;
    var inner = qs('.header__inner', h);
    var height = inner ? inner.getBoundingClientRect().height : 71;
    document.documentElement.style.setProperty('--header-h', Math.round(height) + 'px');
  }

  /* ------------------------------------------------------------- lightbox */

  function openLightbox(index) {
    var box = qs('#lightbox');
    qs('#lightbox-img').style.backgroundImage = 'url(' + D.GAL[index] + ')';
    box.hidden = false;
    document.body.style.overflow = 'hidden';
    qs('#lightbox-close').focus();
  }

  function closeLightbox() {
    qs('#lightbox').hidden = true;
    document.body.style.overflow = '';
  }

  /* --------------------------------------------------------------- akce */

  var ACTIONS = {
    'go': function (arg) { navigate(arg || ''); },
    'go-kalendar': function () { navigate('kalendar'); },
    'filter': function (arg) { state.filter = arg; render(); },
    'faq': function (arg) {
      var i = Number(arg);
      state.faqOpen = state.faqOpen === i ? null : i;
      render();
    },
    'lightbox': function (arg) { openLightbox(Number(arg)); },
    /* Odeslání kontaktního formuláře na API. Vizuál se nemění - jen přibyl
       průběžný stav a hláška, když se odeslání nepovede. */
    'send-contact': function () {
      if (state.contactSending || state.contactSent) return;

      var jmeno = (state.form.name || '').trim();
      var email = (state.form.email || '').trim();
      var zprava = (state.form.note || '').trim();

      if (!jmeno || email.indexOf('@') === -1) {
        state.contactError = 'Vyplň prosím jméno a platný e-mail.';
        render();
        return;
      }

      state.contactSending = true;
      state.contactError = null;
      render();

      fetch('/api/poptavky', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jmeno: jmeno, email: email, zprava: zprava })
      })
        .then(function (odpoved) {
          return odpoved.json().catch(function () { return {}; }).then(function (data) {
            if (!odpoved.ok) throw new Error(data.chyba || 'Zprávu se nepodařilo odeslat.');
            return data;
          });
        })
        .then(function () {
          state.contactSent = true;
          // Jméno si pamatujeme zvlášť: formulář se po odeslání vyprázdní,
          // ale v potvrzení chceme člověka oslovit.
          state.contactSentName = jmeno.split(' ')[0];
          state.form.note = '';
        })
        .catch(function (chyba) {
          // Při chybě zůstane formulář vyplněný, ať se nic nepřepisuje znovu.
          state.contactError = chyba.message + ' Zkus to prosím znovu, nebo zavolej.';
        })
        .then(function () {
          state.contactSending = false;
          render();
        });
    },

    /* Zpátky na prázdný formulář. Jméno a e-mail necháváme vyplněné -
       kdo píše podruhé, je obvykle týž člověk. */
    'reset-contact': function () {
      state.contactSent = false;
      state.contactSentName = '';
      state.contactError = null;
      state.form.note = '';
      render();
    }
  };

  /* -------------------------------------------------------------- events */

  document.addEventListener('click', function (e) {
    var lightbox = qs('#lightbox');
    if (lightbox && !lightbox.hidden && lightbox.contains(e.target)) {
      closeLightbox();
      return;
    }

    var burger = e.target.closest('#burger');
    if (burger) {
      state.menuOpen = !state.menuOpen;
      renderNav();
      return;
    }

    var link = e.target.closest('[data-link]');
    if (link) {
      state.menuOpen = false;
      return; // hashchange se postará o zbytek
    }

    var el = e.target.closest('[data-action]');
    if (!el) return;
    var fn = ACTIONS[el.getAttribute('data-action')];
    if (fn) {
      e.preventDefault();
      fn(el.getAttribute('data-arg'));
    }
  });

  /* Vstupy — stav aktualizujeme bez překreslení, aby nezmizel fokus. */
  document.addEventListener('input', function (e) {
    var el = e.target;

    if (el.hasAttribute('data-form')) {
      state.form[el.getAttribute('data-form')] = el.value;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var lightbox = qs('#lightbox');
    if (lightbox && !lightbox.hidden) { closeLightbox(); return; }
    if (state.menuOpen) { state.menuOpen = false; renderNav(); }
  });

  window.addEventListener('hashchange', function () {
    /* Kotva není trasa. Trasy aplikace začínají `#/`, všechno ostatní
       (`#prihlaska`) je odkaz na prvek na stránce. Bez tohohle rozlišení
       spadl `#prihlaska` na stránce kurzu do routeru, ten ho nepoznal,
       přepnul na titulku a přepsal serverem vykreslenou stránku - zákazník
       se na přihlášku nedostal vůbec. */
    if (jeKotva(location.hash)) { posunNaKotvu(location.hash); return; }

    /* Stránky vykreslené serverem si aplikace nepřepisuje ani omylem. */
    if (ssrStranka) return;

    applyRoute();
  });

  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      measureHeader();
      if (window.innerWidth >= 1080 && state.menuOpen) {
        state.menuOpen = false;
        renderNav();
      }
    }, 120);
  });

  /* ---------------------------------------------------------------- start */

  /* Stránku vykreslenou na serveru (/kurzy, /kurz/:slug) aplikace nepřepisuje:
     obsah už v HTML je. Postará se jen o hlavičku a menu, aby se web choval
     všude stejně. Pozná se to podle značky, kterou do shellu dal server. */
  var ssrStranka = document.documentElement.getAttribute('data-stranka');

  if (ssrStranka) {
    state.route = ssrStranka === 'kurz' ? 'kurzy' : ssrStranka;
    renderNav();
    measureHeader();

    /* Přímo otevřená adresa s kotvou (`/kurz/slug#prihlaska`, třeba
       z e-mailu). Prohlížeč odroluje sám, ale pod pevnou hlavičku -
       a u obrázků, které se dopočítávají, i na špatné místo. */
    if (jeKotva(location.hash)) {
      var naKotvu = function () { posunNaKotvu(location.hash); };
      requestAnimationFrame(naKotvu);
      window.addEventListener('load', naKotvu);
    }
  } else {
    if (!location.hash) location.replace('#/');
    // Kurzy na titulce čekají na data z API. Kdyby se nenačetla, web se
    // vykreslí i tak - jen bez nich (nactiNabidku chybu spolkne a nechá
    // prázdný seznam), což je pořád lepší než prázdná stránka.
    nactiNabidku().then(function () { applyRoute(false); });
  }
})(window.LSD_DATA);
