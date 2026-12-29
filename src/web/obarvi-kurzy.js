// src/web/obarvi-kurzy.js
//
// Stránky kurzů a nákupu uvnitř barevného návrhu současného webu. Obsah skládá
// src/web/kurzy.js a nakup.js jako vždycky, tady se do hotového HTML jen přidá styl
// návrhu a odkazy se nasměrují zpátky do něj.

/**
 * Middleware, který upraví HTML odeslané následujícím routerem.
 *
 * @param {string} zaklad cesta návrhu bez koncového lomítka
 */
export function obarviKurzy(zaklad) {
  return (req, res, next) => {
    if (!/^\/(kurzy|kurz\/|tandem|darkovy-poukaz)/.test(req.path)) return next();

    const posli = res.send.bind(res);
    res.send = (telo) => {
      res.send = posli;
      return posli(typeof telo === 'string' ? obarvi(telo, zaklad) : telo);
    };
    next();
  };
}

function obarvi(html, zaklad) {
  return html
    .replace(
      '</head>',
      `<meta name="robots" content="noindex, nofollow" />\n` +
        `<link rel="stylesheet" href="${zaklad}/assets/css/barvy.css" />\n` +
        `<script src="/modra-design-3/assets/js/nahled.js"></script>\n</head>`
    )
    .replace('/assets/img/logo-mark.png', `${zaklad}/assets/img/logo.webp`)
    .replace(/href="\/(#\/|kurzy|kurz\/|tandem|darkovy-poukaz)/g, `href="${zaklad}/$1`);
}
