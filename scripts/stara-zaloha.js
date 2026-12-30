// scripts/stara-zaloha.js
//
// Čtení zálohy databáze starého webu. Záloha se načte do jednorázového
// kontejneru bez sítě, aby se skutečné údaje nedostaly do žádné naší databáze.

import { createReadStream } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { setTimeout as pockej } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isoDatum } from '../src/cas.js';

const OBRAZ = 'mariadb:11.4';
const DATABAZE = 'stary_web';
const START_POKUSU = 60;
const MAX_STARI_DNI = 1;
const DEN_MS = 86_400_000;
const REPOZITAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const spust = promisify(execFile);

const mariadb = (kontejner, ...dalsi) =>
  ['exec', '-i', kontejner, 'mariadb', '--default-character-set=utf8mb4', ...dalsi, DATABAZE];

const cteni = (soubor) =>
  [createReadStream(soubor), ...(soubor.endsWith('.gz') ? [createGunzip()] : [])];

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
  await Promise.all([pipeline([...cteni(soubor), klient.stdin]), konec]);
}

/**
 * Načte zálohu a zavolá `prace` s funkcí na dotazy. Každý dotaz vrací jeden
 * sloupec s JSON.
 */
export async function sOtevrenouZalohou(soubor, prace) {
  const kontejner = `lsd-stara-zaloha-${process.pid}`;
  try {
    await spust('docker', ['run', '-d', '--name', kontejner, '--network', 'none',
      '-e', 'MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1', '-e', `MARIADB_DATABASE=${DATABAZE}`, OBRAZ]);
    await pockejNaDatabazi(kontejner);
    await nactiZalohu(kontejner, soubor);
    return await prace(async (sql) => {
      const { stdout } = await spust('docker', [...mariadb(kontejner, '-N', '--raw'), '-e', sql],
        { maxBuffer: 512 * 1024 * 1024 });
      return stdout.split('\n').filter(Boolean).map((r) => JSON.parse(r));
    });
  } finally {
    await spust('docker', ['rm', '-f', '-v', kontejner]).catch(() => {
      console.error(`Dočasnou databázi se nepodařilo smazat: docker rm -f -v ${kontejner}`);
    });
  }
}

/** Den vytvoření je na posledním řádku. Když chybí, záloha není celá. */
export async function denZalohy(soubor) {
  let konec = '';
  await pipeline([...cteni(soubor),
    async (casti) => { for await (const c of casti) konec = (konec + c.toString('latin1')).slice(-200); }]);
  const nalez = /-- Dump completed on (\d{4}-\d{2}-\d{2})/.exec(konec);
  if (!nalez) throw new Error('Záloha není celá: chybí poslední řádek „Dump completed“. Stáhni ji znovu.');
  return nalez[1];
}

export function overStari(keDni, { zkouska }) {
  const stari = Math.round((Date.parse(isoDatum(new Date())) - Date.parse(keDni)) / DEN_MS);
  if (stari > MAX_STARI_DNI && !zkouska) {
    throw new Error(`Záloha je ${stari} dní stará, novější uplatnění v ní chybí. Stáhni čerstvou.`);
  }
  return stari;
}

/** Výstupy obsahují platné kódy a kontakty, do repozitáře nesmí. */
export function mimoRepozitar(cesta) {
  const cil = path.resolve(cesta);
  if (cil === REPOZITAR || cil.startsWith(REPOZITAR + path.sep)) {
    throw new Error('Výsledek obsahuje platné kódy, ulož ho mimo repozitář.');
  }
  return cil;
}

const bunka = (h) => {
  const text = String(h ?? '');
  // Text začínající těmito znaky by tabulkový program spustil jako vzorec.
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
export const doCsv = (sloupce, radky) =>
  `\uFEFF${[sloupce, ...radky.map((r) => sloupce.map((s) => r[s]))]
    .map((r) => r.map(bunka).join(';')).join('\r\n')}\r\n`;
