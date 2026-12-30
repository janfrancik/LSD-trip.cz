// scripts/porovnej-vouchery.js
//
// Před překlopením porovná kódy od prodejce se zálohou databáze starého webu.
// Nic nikam nezapisuje kromě dvou souborů s výsledkem. Zálohu načte do
// jednorázového kontejneru bez sítě a po skončení ho smaže.
//
// Použití:
//   node scripts/porovnej-vouchery.js <zaloha.sql.gz> <kody.csv> <složka výsledku> [--zkouska]
//
// --zkouska dovolí zálohu starší než den. Takový výsledek nejde
// použít k překlopení: chybí v něm všechno, co se uplatnilo od zálohy.
//
// Výsledek obsahuje platné kódy. Patří mimo repozitář a po překlopení smazat.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prectiKody } from '../src/vouchery-csv.js';
import { prectiKod } from '../src/poukazy.js';
import { porovnej, pocty } from './porovnani-voucheru.js';
import { sOtevrenouZalohou, denZalohy, overStari, mimoRepozitar, doCsv } from './stara-zaloha.js';

const DOTAZ_VOUCHERY = `
  SELECT JSON_OBJECT(
    'kod', o.code, 'program', o.program, 'prodejce', IF(o.type = '1', 'web', o.description),
    'schvaleny', o.approval = 1, 'plati_do', o.active_to, 'ma_termin', o.term IS NOT NULL,
    'termin_datum', c.date_order, 'termin_text', c.date)
  FROM callendar_order o LEFT JOIN callendar c ON c.id = o.term
  WHERE o.code IS NOT NULL`;
const DOTAZ_HISTORIE = `
  SELECT JSON_QUOTE(query) FROM admin_history WHERE query LIKE '%callendar_order%code%'`;

const SLOUPCE = ['kod', 'stav', 'duvod', 'program', 'prodejce', 'plati_do', 'termin'];

async function run() {
  const zkouska = process.argv.includes('--zkouska');
  const [zaloha, soubor, slozka] = process.argv.slice(2).filter((a) => a !== '--zkouska');
  if (!slozka) {
    throw new Error('Použití: node scripts/porovnej-vouchery.js <zaloha.sql.gz> <kody.csv> <složka výsledku> [--zkouska]');
  }
  const cil = mimoRepozitar(slozka);
  const keDni = await denZalohy(zaloha);
  overStari(keDni, { zkouska });
  const { kody } = prectiKody(await readFile(soubor, 'utf8'));

  const { stare, historie } = await sOtevrenouZalohou(zaloha, async (dotaz) => ({
    stare: await dotaz(DOTAZ_VOUCHERY), historie: await dotaz(DOTAZ_HISTORIE),
  }));
  if (!stare.length) throw new Error('V záloze nejsou žádné vouchery.');

  const zHistorie = new Set(historie.flatMap((q) => [...q.matchAll(/"([^"]{4,40})"/g)].map((m) => prectiKod(m[1]))));
  const vysledek = porovnej({ kody, stare, zHistorie, keDni });

  await mkdir(cil, { recursive: true, mode: 0o700 });
  await writeFile(path.join(cil, 'kody-ze-souboru.csv'), doCsv(SLOUPCE, vysledek.zeSouboru), { mode: 0o600 });
  await writeFile(path.join(cil, 'jen-ve-starem-webu.csv'), doCsv(SLOUPCE, vysledek.jenVeStarem), { mode: 0o600 });

  if (zkouska) console.log('ZKOUŠKA: výsledek nepoužívat k překlopení.');
  console.log(`Stav ke dni zálohy ${keDni}`);
  console.log(`Kódy ze souboru (${kody.length}):`, pocty(vysledek.zeSouboru));
  console.log(`Živé vouchery jen ve starém webu (${vysledek.jenVeStarem.length}):`, pocty(vysledek.jenVeStarem));
  if (!vysledek.shodnych || vysledek.neznameDruhy.length) {
    console.log('POZOR: soubor a starý web možná používají jiné kódy '
      + `(shodných ${vysledek.shodnych}${vysledek.neznameDruhy.length ? `, tvar navíc: ${vysledek.neznameDruhy.join(', ')}` : ''}). `
      + 'Stav „neznamy“ proto neznamená volný.');
  }
  console.log(`Podrobnosti: ${cil}`);
}

run().catch((chyba) => {
  console.error(chyba.message);
  process.exit(1);
});
