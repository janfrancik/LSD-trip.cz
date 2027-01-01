// src/web/fotky.js
//
// Mřížka fotek, které se po kliknutí zvětší (public/assets/js/web.js).

import { escHtml } from './layout.js';

export function mrizkaFotek(fotky) {
  return `<div class="galerie__fotky">${fotky.map((f, i) => `
    <a href="${escHtml(f.url)}"><img loading="lazy" src="${escHtml(f.nahled)}" width="520" height="520" alt="${
      escHtml(f.popis || `Fotografie ${i + 1}`)}" /></a>`).join('')}
  </div>`;
}
