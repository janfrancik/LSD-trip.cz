// src/email/sablona.js
//
// Minimální šablonovací engine. Plnohodnotné editovatelné šablony přijdou
// ve fázi 3; tady jde jen o to, aby reset hesla vypadal jako od nás a aby
// se proměnné vždycky escapovaly.
//
// Podporuje {{promenna}} a {{#if promenna}}…{{/if}}.

import config from '../config.js';

export function escapujHtml(hodnota) {
  return String(hodnota == null ? '' : hodnota)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @param {string} sablona
 * @param {object} data
 * @param {object} [moznosti]
 * @param {boolean} [moznosti.escapovat] true (výchozí) pro HTML šablony,
 *        false pro textové - u textové verze e-mailu by `&amp;` byl chybou.
 */
export function vyrenderuj(sablona, data = {}, { escapovat = true } = {}) {
  let vysledek = String(sablona);

  // Podmíněné bloky (bez zanořování - víc teď nepotřebujeme).
  vysledek = vysledek.replace(
    /\{\{#if\s+([\w.]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g,
    (_, klic, obsah) => (hodnotaZ(data, klic) ? obsah : '')
  );

  // Proměnné. V HTML se escapuje vždy - HTML smí být jen v samotné šabloně.
  vysledek = vysledek.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, klic) => {
    const hodnota = hodnotaZ(data, klic);
    return escapovat ? escapujHtml(hodnota) : String(hodnota ?? '');
  });

  return vysledek;
}

function hodnotaZ(data, cesta) {
  return cesta.split('.').reduce((akt, k) => (akt == null ? null : akt[k]), data);
}

// Denní barvy webu (public/assets/css/zaklad.css). E-mail noční režim nemá:
// poštovní klienti si barvy přebarvují sami a každý jinak.
const BARVY = {
  nebe: '#eaf6ff',
  nebeTmavsi: '#bfe3fa',
  karta: '#ffffff',
  linka: '#c3def0',
  text: '#0b2a4a',
  text2: '#1d3c5c',
  text3: '#44607a',
  akcent: '#ff8a3d',
};

export const STYL_POZNAMKY = `font-size:13px;line-height:1.6;color:${BARVY.text3}`;
export const STYL_CITACE = `margin-top:26px;padding-top:18px;border-top:1px solid ${BARVY.linka};${STYL_POZNAMKY}`;

// Obálka e-mailu v barvách webu. Inline styly, protože e-mailoví klienti
// externí CSS ani <style> spolehlivě nepodporují. Logo je PNG, protože WebP
// neumí Outlook. Název spolku je text, aby
// byl e-mail podepsaný i tomu, kdo má obrázky vypnuté.
export function obalka({ titulek, obsahHtml, podpis = '' }) {
  return `<!DOCTYPE html>
<html lang="cs">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width" />
<meta name="color-scheme" content="light" /><meta name="supported-color-schemes" content="light" />
<title>${escapujHtml(titulek)}</title></head>
<body style="margin:0;padding:0;background:${BARVY.nebe};color:${BARVY.text};font-family:Archivo,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${BARVY.nebe}" style="background:${BARVY.nebe}">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${BARVY.karta}"
             style="max-width:560px;table-layout:fixed;background:${BARVY.karta};border:1px solid ${BARVY.linka};border-radius:24px;border-collapse:separate;overflow:hidden">
        <tr><td bgcolor="${BARVY.nebeTmavsi}" style="padding:20px 28px;background:${BARVY.nebeTmavsi}">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="padding-right:14px"><img src="${escapujHtml(odkazNaApp('/assets/img/logo-email.png'))}" width="66" alt="LSD"
                 style="display:block;width:66px;height:auto;border:0;font-size:22px;font-weight:700;color:${BARVY.text}" /></td>
            <td style="font-size:15px;line-height:1.3;font-weight:700;color:${BARVY.text}">Letecká společnost dobrodruhů</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:28px 28px 12px">
          <h1 style="margin:0 0 14px;font-family:Fredoka,'Trebuchet MS',Helvetica,Arial,sans-serif;font-size:25px;line-height:1.25;color:${BARVY.text}">${escapujHtml(titulek)}</h1>
          <div style="font-size:16px;line-height:1.6;color:${BARVY.text2};overflow-wrap:anywhere;word-break:break-word">${obsahHtml}</div>
        </td></tr>
        <tr><td style="padding:18px 28px 26px;border-top:1px solid ${BARVY.linka};${STYL_POZNAMKY}">
          ${escapujHtml(podpis)}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// Tlačítko jako odkaz - v e-mailu musí být vidět i bez obrázků.
export function tlacitko(text, url) {
  return `<a href="${escapujHtml(url)}"
     style="display:inline-block;background:${BARVY.akcent};color:${BARVY.text};text-decoration:none;
            padding:13px 24px;border-radius:14px;font-weight:700;font-size:16px">${escapujHtml(text)}</a>`;
}

export function odkazNaApp(cesta) {
  return config.url(cesta);
}
