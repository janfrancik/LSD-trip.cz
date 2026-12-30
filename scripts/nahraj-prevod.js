// scripts/nahraj-prevod.js
//
// Krok 2 převodu ze starého webu: nahraje prevod.json do databáze podle .env.
// Soubor čte ze vstupu, aby se na server neukládal:
//
//   docker compose exec -T app node scripts/nahraj-prevod.js < prevod.json
//
// Bez --zapis jen vypíše, co by se stalo. Do produkce jen s --produkce.

import { text } from 'node:stream/consumers';
import pool from '../src/db.js';
import config from '../src/config.js';
import { schemaPrevodu, overProstredi, nahrajPrevod } from '../src/prevod-stareho-webu.js';

async function run() {
  const zapis = process.argv.includes('--zapis');
  const kontrola = schemaPrevodu.safeParse(JSON.parse(await text(process.stdin)));
  if (!kontrola.success) {
    // Jen kde je chyba, ne hodnota: v souboru jsou kontakty a kódy.
    const mista = kontrola.error.issues.slice(0, 10).map((i) => `${i.path.join('.')} (${i.code})`);
    throw new Error(`Soubor není v pořádku: ${mista.join(', ')}`);
  }
  overProstredi(kontrola.data, config.PROSTREDI, { povolitProdukci: process.argv.includes('--produkce') });
  const souhrn = await nahrajPrevod(kontrola.data, { zapis });
  console.log(zapis ? 'ZAPSÁNO' : 'NÁHLED, nic se nezapsalo (zapíše --zapis)');
  console.log(souhrn);
}

run()
  .catch((chyba) => { console.error(chyba.message); process.exitCode = 1; })
  .finally(() => pool.end());
