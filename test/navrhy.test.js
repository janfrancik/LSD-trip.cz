// Návrhy vzhledu pro majitelku: musí jít otevřít, nesmí se dostat do
// vyhledávačů a současný web na ně nesmí odkazovat.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pripravDatabazi, spustServer } from './pomocnik.js';

let server;
let pool;

before(async () => {
  await pripravDatabazi();
  pool = (await import('../src/db.js')).default;
  server = await spustServer();
});

after(async () => {
  await server.zavri();
  await pool.end();
});

test('adresa bez lomítka přesměruje, aby fungovaly relativní cesty', async () => {
  for (const cesta of ['/modra-design', '/navrh-2']) {
    const odpoved = await fetch(server.url + cesta, { redirect: 'manual' });
    assert.equal(odpoved.status, 302, cesta);
    assert.equal(odpoved.headers.get('location'), cesta + '/');
  }
});

test('modrý návrh se zobrazí, má noindex a nic nenačítá odjinud', async () => {
  const odpoved = await fetch(server.url + '/modra-design/');
  const html = await odpoved.text();

  assert.equal(odpoved.status, 200);
  assert.match(html, /<h1>Vzhůru do oblak<\/h1>/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.doesNotMatch(html, /https?:\/\//);
});

test('soubory modrého návrhu existují', async () => {
  const html = await (await fetch(server.url + '/modra-design/')).text();
  const css = await (await fetch(server.url + '/modra-design/assets/css/style.css')).text();
  const soubory = new Set([
    ...[...html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)].map((shoda) => shoda[1]),
    ...[...css.matchAll(/url\(\.\.\/([^)]+)\)/g)].map((shoda) => 'assets/' + shoda[1]),
  ]);

  assert.ok(soubory.size > 10);
  for (const soubor of soubory) {
    const odpoved = await fetch(`${server.url}/modra-design/${soubor}`);
    await odpoved.arrayBuffer();
    // Neznámá podcesta vrací stránku návrhu s kódem 200, proto rozhoduje typ.
    assert.doesNotMatch(odpoved.headers.get('content-type'), /text\/html/, soubor);
  }
});

test('úvodní stránka webu na návrhy neodkazuje', async () => {
  const html = await (await fetch(server.url + '/')).text();
  assert.doesNotMatch(html, /modra-design|navrh-2/);
});
