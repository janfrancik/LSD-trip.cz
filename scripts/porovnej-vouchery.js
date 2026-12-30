// scripts/porovnej-vouchery.js
//
// Před překlopením porovná kódy od prodejce se zálohou databáze starého webu.
// Nic nikam nezapisuje kromě dvou souborů s výsledkem. Zálohu načte do
// jednorázového kontejneru bez sítě a po skončení ho smaže.
//
// Použití:
//   node scripts/porovnej-vouchery.js <zaloha.sql.gz> <kody.csv> <složka výsledku> [--zkouska]
//
// --zkouska dovolí zálohu starší než MAX_STARI_DNI. Takový výsledek nejde
// použít k překlopení: chybí v něm všechno, co se uplatnilo od zálohy.
//
// Výsledek obsahuje platné kódy. Patří mimo repozitář a po překlopení smazat.

import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { setTimeout as pockej } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prectiKody } from '../src/vouchery-csv.js';
import { prectiKod } from '../src/poukazy.js';
import { isoDatum } from '../src/cas.js';
import { porovnej, pocty } from './porovnani-voucheru.js';

const MAX_STARI_DNI = 1;
const DEN_MS = 86_400_000;
const OBRAZ = 'mariadb:11.4';
const DATABAZE = 'stary_web';
const START_POKUSU = 60;
const spust = promisify(execFile);
const REPOZITAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DOTAZ_VOUCHERY = `
  SELECT JSON_OBJECT(
    'kod', o.code, 'program', o.program, 'prodejce', IF(o.type = '1', 'web', o.description),
    'schvaleny', o.approval = 1, 'plati_do', o.active_to, 'ma_termin', o.term IS NOT NULL,
    'termin_datum', c.date_order, 'termin_text', c.date)
  FROM callendar_order o LEFT JOIN callendar c ON c.id = o.term
  WHERE o.code IS NOT NULL`;
const DOTAZ_HISTORIE = `
  SELECT JSON_QUOTE(query) FROM admin_history WHERE query LIKE '%callendar_order%code%'`;

const mariadb = (kontejner, ...dalsi) =>
  ['exec', '-i', kontejner, 'mariadb', '--default-character-set=utf8mb4', ...dalsi, DATABAZE];

async function pockejNaDatabazi(kontejner) {
  for (let i = 0; i < START_POKUSU; i += 1) {
    try {
      await spust('docker', ['exec', kontejner, 'healthcheck.sh', '--connect', '--innodb_initialized']);
      return;
    } catch { await pockej(1000); }
  }
  throw new Error('Dočasná databáze nenaběhla. Běží Docker?');
}

async function nactiZalohu(kontejner, soubor) {
  // --sandbox zakáže příkazy klienta (shell, čtení souborů), které by v záloze mohly být.
  const klient = spawn('docker', mariadb(kontejner, '--sandbox'), { stdio: ['pipe', 'ignore', 'inherit'] });
  const konec = new Promise((ano, ne) => {
    klient.on('error', ne);
    klient.on('close', (kod) => (kod === 0 ? ano() : ne(new Error('Zálohu se nepodařilo načíst.'))));
  });
  const kroky = [createReadStream(soubor), ...(soubor.endsWith('.gz') ? [createGunzip()] : []), klient.stdin];
  await Promise.all([pipeline(kroky), konec]);
}

async function dotaz(kontejner, sql) {
  const { stdout } = await spust('docker', [...mariadb(kontejner, '-N', '--raw'), '-e', sql],
    { maxBuffer: 512 * 1024 * 1024 });
  return stdout.split('\n').filter(Boolean).map((r) => JSON.parse(r));
}

/** Den vytvoření je na posledním řádku. Když chybí, záloha není celá. */
async function denZalohy(soubor) {
  let konec = '';
  await pipeline([createReadStream(soubor), ...(soubor.endsWith('.gz') ? [createGunzip()] : []),
    async (casti) => { for await (const c of casti) konec = (konec + c.toString('latin1')).slice(-200); }]);
  const nalez = /-- Dump completed on (\d{4}-\d{2}-\d{2})/.exec(konec);
  if (!nalez) throw new Error('Záloha není celá: chybí poslední řádek „Dump completed“. Stáhni ji znovu.');
  return nalez[1];
}

const bunka = (h) => {
  const text = String(h ?? '');
  // Text začínající těmito znaky by tabulkový program spustil jako vzorec.
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
const SLOUPCE = ['kod', 'stav', 'duvod', 'program', 'prodejce', 'plati_do', 'termin'];
const doCsv = (radky) =>
  `\uFEFF${[SLOUPCE, ...radky.map((r) => SLOUPCE.map((s) => r[s]))].map((r) => r.map(bunka).join(';')).join('\r\n')}\r\n`;

async function run() {
  const zkouska = process.argv.includes('--zkouska');
  const [zaloha, soubor, slozka] = process.argv.slice(2).filter((a) => a !== '--zkouska');
  if (!slozka) {
    throw new Error('Použití: node scripts/porovnej-vouchery.js <zaloha.sql.gz> <kody.csv> <složka výsledku> [--zkouska]');
  }
  const cil = path.resolve(slozka);
  if (cil === REPOZITAR || cil.startsWith(REPOZITAR + path.sep)) {
    throw new Error('Výsledek obsahuje platné kódy, zvol složku mimo repozitář.');
  }

  const keDni = await denZalohy(zaloha);
  const stari = Math.round((Date.parse(isoDatum(new Date())) - Date.parse(keDni)) / DEN_MS);
  if (stari > MAX_STARI_DNI && !zkouska) {
    throw new Error(`Záloha je ${stari} dní stará, novější uplatnění v ní chybí. Stáhni čerstvou.`);
  }
  const { kody } = prectiKody(await readFile(soubor, 'utf8'));

  const kontejner = `lsd-porovnani-${process.pid}`;
  let stare;
  let historie;
  try {
    await spust('docker', ['run', '-d', '--name', kontejner, '--network', 'none',
      '-e', 'MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1', '-e', `MARIADB_DATABASE=${DATABAZE}`, OBRAZ]);
    await pockejNaDatabazi(kontejner);
    await nactiZalohu(kontejner, zaloha);
    stare = await dotaz(kontejner, DOTAZ_VOUCHERY);
    historie = await dotaz(kontejner, DOTAZ_HISTORIE);
  } finally {
    await spust('docker', ['rm', '-f', '-v', kontejner]).catch(() => {
      console.error(`Dočasnou databázi se nepodařilo smazat: docker rm -f -v ${kontejner}`);
    });
  }
  if (!stare.length) throw new Error('V záloze nejsou žádné vouchery.');

  const zHistorie = new Set(historie.flatMap((q) => [...q.matchAll(/"([^"]{4,40})"/g)].map((m) => prectiKod(m[1]))));
  const vysledek = porovnej({ kody, stare, zHistorie, keDni });

  await mkdir(cil, { recursive: true, mode: 0o700 });
  await writeFile(path.join(cil, 'kody-ze-souboru.csv'), doCsv(vysledek.zeSouboru), { mode: 0o600 });
  await writeFile(path.join(cil, 'jen-ve-starem-webu.csv'), doCsv(vysledek.jenVeStarem), { mode: 0o600 });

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
