// Návrhy vzhledu pro majitelku: musí jít otevřít, nesmí se dostat do
// vyhledávačů a současný web na ně nesmí odkazovat.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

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
  for (const cesta of ['/modra-design', '/modra-design-2', '/modra-design-3', '/modra-design-4', '/navrh-2']) {
    const odpoved = await fetch(server.url + cesta, { redirect: 'manual' });
    assert.equal(odpoved.status, 302, cesta);
    assert.equal(odpoved.headers.get('location'), cesta + '/');
  }
});

test('/modra-design/ nastaví den nebo noc před styly a přepínač je přístupný', async () => {
  const html = await (await fetch(server.url + '/modra-design/')).text();
  const skript = html.indexOf('<script src="assets/js/rezim.js"></script>');

  assert.ok(skript > 0 && skript < html.indexOf('rel="stylesheet"'));
  assert.ok(html.indexOf('name="theme-color"') < skript);
  assert.match(html, /<button class="prepinac" type="button" role="switch" aria-checked="false" aria-label="Noční režim">/);
  assert.doesNotMatch(html, /<script>/);
});

for (const navrh of ['/modra-design/', '/modra-design-2/']) {
  test(`${navrh} se zobrazí, má noindex a nic nenačítá odjinud`, async () => {
    const odpoved = await fetch(server.url + navrh);
    const html = await odpoved.text();

    assert.equal(odpoved.status, 200);
    assert.match(html, /<h1>Vzhůru do oblak<\/h1>/);
    assert.match(html, /<meta name="robots" content="noindex, nofollow" \/>/);
    assert.doesNotMatch(html, /https?:\/\//);
  });

  test(`${navrh}: soubory existují`, async () => {
    const html = await (await fetch(server.url + navrh)).text();
    const css = await (await fetch(server.url + navrh + 'assets/css/style.css')).text();
    const soubory = new Set([
      ...[...html.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)].map((shoda) => shoda[1]),
      ...[...css.matchAll(/url\(\.\.\/([^)]+)\)/g)].map((shoda) => 'assets/' + shoda[1]),
    ]);

    assert.ok(soubory.size > 10);
    for (const soubor of soubory) {
      const odpoved = await fetch(`${server.url}${navrh}${soubor}`);
      await odpoved.arrayBuffer();
      // Neznámá podcesta vrací stránku návrhu s kódem 200, proto rozhoduje typ.
      assert.doesNotMatch(odpoved.headers.get('content-type'), /text\/html/, soubor);
    }
  });
}

for (const navrh of ['/modra-design-3', '/modra-design-4']) {
  test(`${navrh}/ je současný web s přidanými barvami a noindex`, async () => {
    const html = await (await fetch(server.url + navrh + '/')).text();
    assert.match(html, /<meta name="robots" content="noindex, nofollow" \/>/);

    const css = await (await fetch(server.url + navrh + '/assets/css/barvy.css')).text();
    const soubory = [
      ...[...html.matchAll(/(?:src|href)="(\/?assets\/[^"]+)"/g)].map((shoda) => shoda[1]),
      ...[...css.matchAll(/url\(\.\.\/([^)]+)\)/g)].map((shoda) => 'assets/' + shoda[1]),
    ];
    for (const povinny of ['/assets/css/style.css', 'assets/css/barvy.css', '/assets/js/app.js']) {
      assert.ok(soubory.includes(povinny), povinny);
    }
    for (const soubor of soubory) {
      const odpoved = await fetch(new URL(soubor, server.url + navrh + '/'));
      await odpoved.arrayBuffer();
      assert.doesNotMatch(odpoved.headers.get('content-type'), /text\/html/, soubor);
    }
  });

  test(`kurzy v ${navrh} jsou obarvené a odkazy zůstávají v návrhu`, async () => {
    await vycistiData(pool);
    const heslo = testovaciHeslo();
    const email = 'admin@example.invalid';
    await vytvorUzivatele(pool, { email, jmeno: 'Testovací člověk', role: 'admin', heslo });
    const klient = vytvorKlienta(server.url);
    await klient.get('/api/admin/ja');
    await klient.post('/api/admin/prihlaseni', { email, heslo });
    const { data: kurz } = await klient.post('/api/admin/produkty', {
      typ: 'kurz', nazev: 'Parašutistický výcvik', cena_hal: 490000, aktivni: true,
    });

    for (const cesta of ['/kurzy', `/kurz/${kurz.slug}`]) {
      const odpoved = await fetch(server.url + navrh + cesta);
      const html = await odpoved.text();
      assert.equal(odpoved.status, 200, cesta);
      assert.ok(html.includes(`${navrh}/assets/css/barvy.css`));
      assert.match(html, /content="noindex, nofollow"/);
      assert.doesNotMatch(html, /href="\/(#\/|kurzy|kurz\/)/);

      const web = await (await fetch(server.url + cesta)).text();
      assert.doesNotMatch(web, /modra-design/, 'současný web zůstává beze změny');
    }

    const neznamy = await fetch(server.url + navrh + '/kurz/neexistuje');
    await neznamy.arrayBuffer();
    assert.equal(neznamy.status, 404);
  });
}

test('úvodní stránka webu na návrhy neodkazuje', async () => {
  const html = await (await fetch(server.url + '/')).text();
  assert.doesNotMatch(html, /modra-design|navrh-2/);
});
