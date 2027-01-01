// src/stranky/odkazy.js
//
// Které adresy smí správce dát do odkazu. Všechno ostatní (javascript:,
// data:, //cizi-web) se na stránce vypíše jako obyčejný text.

const NA_WEBU = /^(\/(?![/\\])[^\s\\]*|#[\w-]+)$/;
const KONTAKT = /^(mailto:[^\s@]+@[^\s@]+|tel:\+?[\d ]{3,20})$/i;

export function povolenaAdresa(adresa) {
  const text = String(adresa ?? '');
  if (NA_WEBU.test(text) || KONTAKT.test(text)) return true;
  return /^https?:\/\//i.test(text) && !/\s/.test(text) && URL.canParse(text);
}

// Odkaz v textu: [nápis](adresa). Používá ho i vykreslení (src/web/text.js).
export const ZNACKA_ODKAZU = /\[([^[\]\n]+)\]\(([^()\s]+)\)/g;

export function adresyOdkazu(text) {
  return [...String(text).matchAll(ZNACKA_ODKAZU)].map((m) => m[2]);
}
