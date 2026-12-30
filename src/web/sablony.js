// src/web/sablony.js
//
// HTML šablony webu ve složce sablony/. Značka {{jmeno}} se nahradí hodnotou,
// která už musí být bezpečné HTML - text z databáze jde nejdřív přes escHtml.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../config.js';

const adresar = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sablony');
const nactene = new Map();

async function nacti(jmeno) {
  // V produkci se soubor nemění, tak se čte jednou. Ve vývoji se čte pokaždé,
  // ať se úprava projeví bez restartu.
  if (config.jeProdukce && nactene.has(jmeno)) return nactene.get(jmeno);
  const obsah = await readFile(path.join(adresar, `${jmeno}.html`), 'utf8');
  nactene.set(jmeno, obsah);
  return obsah;
}

export async function sablona(jmeno, hodnoty = {}) {
  const html = await nacti(jmeno);
  return html.replace(/\{\{(\w+)\}\}/g, (_, klic) => {
    if (!Object.hasOwn(hodnoty, klic)) throw new Error(`Šablona ${jmeno}: chybí hodnota „${klic}“.`);
    return hodnoty[klic];
  });
}
