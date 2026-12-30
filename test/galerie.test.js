// Fotogalerie: co majitelka změní v administraci, to musí být hned na webu.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

const FOTKY_PNG = [
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAADgdz34AAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
];

let server;
let pool;
let heslo;

before(async () => {
  await pripravDatabazi();
  pool = (await import('../src/db.js')).default;
  server = await spustServer();
});

after(async () => {
  await server.zavri();
  await pool.end();
});

beforeEach(async () => {
  await vycistiData(pool);
  const { vynulujLimity } = await import('../src/auth/limit.js');
  await vynulujLimity();
  heslo = testovaciHeslo();
});

async function prihlas(role = 'admin') {
  const email = `${role}@example.invalid`;
  await vytvorUzivatele(pool, { email, role, heslo });
  const klient = vytvorKlienta(server.url);
  await klient.get('/api/admin/ja');
  await klient.post('/api/admin/prihlaseni', { email, heslo });
  return klient;
}

async function nahraj(klient, ktera = 0) {
  const { data } = await klient.post('/api/admin/soubory', {
    obsah: `data:image/png;base64,${FOTKY_PNG[ktera]}`, nazev: 'fotka.png',
  });
  return data.id;
}

async function pridejVestavene(...jmena) {
  for (const [i, jmeno] of jmena.entries()) {
    await pool.query('INSERT INTO galerie (vestavena, popis, poradi) VALUES (?, ?, ?)', [jmeno, `Popis ${jmeno}`, i + 1]);
  }
}

async function html(cesta) {
  return (await fetch(server.url + cesta)).text();
}

async function stav(cesta) {
  const odpoved = await fetch(server.url + cesta);
  await odpoved.arrayBuffer();
  return odpoved.status;
}

test('nahraná fotka je po přidání na úvodní stránce i v galerii', async () => {
  const klient = await prihlas();
  const { status, data } = await klient.post('/api/admin/galerie', { soubor_id: await nahraj(klient) });
  assert.equal(status, 201);
  const [fotka] = data.data;

  for (const cesta of ['/', '/galerie']) {
    const stranka = await html(cesta);
    assert.ok(stranka.includes(`href="${fotka.url}"`), cesta);
    assert.ok(stranka.includes(`src="${fotka.nahled}"`), cesta);
  }
  assert.equal(await stav(fotka.url), 200);
  assert.equal(await stav(fotka.nahled), 200);
});

test('popis se uloží, na webu je bezpečně ošetřený a prázdný jde smazat', async () => {
  const klient = await prihlas();
  await pridejVestavene('prvni');
  const { data } = await klient.get('/api/admin/galerie');
  const { id } = data.data[0];

  await klient.patch(`/api/admin/galerie/${id}`, { popis: '"><script>alert(1)</script>' });
  const stranka = await html('/galerie');
  assert.ok(stranka.includes('alt="&quot;&gt;&lt;script&gt;'));
  assert.doesNotMatch(stranka, /<script>alert/);

  const prazdny = await klient.patch(`/api/admin/galerie/${id}`, { popis: '  ' });
  assert.equal(prazdny.data.data[0].popis, null);
  assert.equal((await klient.patch(`/api/admin/galerie/${id}`, { popis: 'x'.repeat(256) })).status, 400);
});

test('pořadí se změní, neúplné nebo zastaralé pořadí se odmítne', async () => {
  const klient = await prihlas();
  await pridejVestavene('a', 'b', 'c');
  const { data } = await klient.get('/api/admin/galerie');
  const [a, b, c] = data.data.map((f) => f.id);

  const nove = await klient.put('/api/admin/galerie/poradi', { poradi: [c, a, b] });
  assert.deepEqual(nove.data.data.map((f) => f.id), [c, a, b]);
  const stranka = await html('/');
  assert.ok(stranka.indexOf('/galerie/c.webp') < stranka.indexOf('/galerie/a.webp'));

  for (const poradi of [[a, b], [a, a, b], [a, b, 999999]]) {
    assert.equal((await klient.put('/api/admin/galerie/poradi', { poradi })).status, 409, String(poradi));
  }
});

test('výměna drží místo v pořadí, nepřevezme cizí popis a starý soubor zmizí', async () => {
  const klient = await prihlas();
  const prvni = await klient.post('/api/admin/galerie', { soubor_id: await nahraj(klient, 0) });
  const [fotka] = prvni.data.data;
  await klient.patch(`/api/admin/galerie/${fotka.id}`, { popis: 'Stará fotka' });

  const { data } = await klient.put(`/api/admin/galerie/${fotka.id}/fotka`, { soubor_id: await nahraj(klient, 1) });
  assert.equal(data.data.length, 1);
  assert.equal(data.data[0].id, fotka.id);
  assert.equal(data.data[0].popis, null);
  assert.notEqual(data.data[0].url, fotka.url);
  assert.equal(await stav(fotka.url), 404);
});

test('odebraná fotka zmizí z webu, bez fotek se sekce na úvodu nevykreslí', async () => {
  const klient = await prihlas();
  const { data } = await klient.post('/api/admin/galerie', { soubor_id: await nahraj(klient) });
  const [fotka] = data.data;

  const odpoved = await klient.del(`/api/admin/galerie/${fotka.id}`);
  assert.deepEqual(odpoved.data.data, []);
  assert.equal(await stav(fotka.url), 404);
  assert.doesNotMatch(await html('/'), /galerie__fotky/);
  assert.equal((await klient.del(`/api/admin/galerie/${fotka.id}`)).status, 404);
});

test('fotka kurzu odebráním z galerie nezmizí ze stránky kurzu', async () => {
  const klient = await prihlas();
  const souborId = await nahraj(klient);
  const { data: kurz } = await klient.post('/api/admin/produkty', { typ: 'kurz', nazev: 'Kurz', cena_na_dotaz: true });
  await pool.query('INSERT INTO produkt_fotky (produkt_id, soubor_id) VALUES (?, ?)', [kurz.id, souborId]);
  const { data } = await klient.post('/api/admin/galerie', { soubor_id: souborId });

  await klient.del(`/api/admin/galerie/${data.data[0].id}`);
  assert.equal(await stav(data.data[0].url), 200);
});

test('na úvodní stránce je prvních osm fotek, v galerii všechny', async () => {
  await pridejVestavene(...Array.from({ length: 10 }, (_, i) => `f${i}`));
  const uvod = await html('/');
  assert.equal(uvod.match(/-nahled\.webp/g).length, 8);
  assert.match(uvod, /href="\/galerie">Všechny fotky/);
  assert.equal((await html('/galerie')).match(/-nahled\.webp/g).length, 10);
});

test('tatáž fotka dvakrát, neexistující soubor a stá první fotka neprojdou', async () => {
  const klient = await prihlas();
  const souborId = await nahraj(klient);
  assert.equal((await klient.post('/api/admin/galerie', { soubor_id: souborId })).status, 201);
  assert.equal((await klient.post('/api/admin/galerie', { soubor_id: souborId })).status, 409);
  assert.equal((await klient.post('/api/admin/galerie', { soubor_id: 999999 })).status, 404);
  assert.equal((await klient.post('/api/admin/galerie', {})).status, 400);

  await pridejVestavene(...Array.from({ length: 99 }, (_, i) => `f${i}`));
  assert.equal((await klient.post('/api/admin/galerie', { soubor_id: await nahraj(klient, 1) })).status, 409);
});

test('souběžné přidání téže fotky projde jen jednou', async () => {
  const klient = await prihlas();
  const souborId = await nahraj(klient);
  const odpovedi = await Promise.all([1, 2, 3].map(() => klient.post('/api/admin/galerie', { soubor_id: souborId })));
  assert.deepEqual(odpovedi.map((o) => o.status).sort(), [201, 409, 409]);
});

test('bez přihlášení, bez oprávnění a bez CSRF se galerie nezmění', async () => {
  await pridejVestavene('a');
  const [[{ id }]] = await pool.query('SELECT id FROM galerie WHERE smazano_at IS NULL');

  assert.equal((await fetch(`${server.url}/api/admin/galerie`)).status, 401);
  const klient = await prihlas();
  const { data } = await klient.get('/api/admin/ja');
  assert.equal(data.prava.galerie, 'menit');

  const { PRAVA } = await import('../src/auth/opravneni.js');
  const bezPrava = Object.keys(PRAVA).filter((role) => PRAVA[role].galerie !== 'menit');
  assert.ok(bezPrava.length);
  for (const role of bezPrava) {
    const jiny = await prihlas(role);
    assert.equal((await jiny.del(`/api/admin/galerie/${id}`)).status, 403, role);
  }

  assert.equal((await klient.bezCsrf('DELETE', `/api/admin/galerie/${id}`)).status, 403);
  const [[{ pocet }]] = await pool.query('SELECT COUNT(*) AS pocet FROM galerie WHERE smazano_at IS NULL');
  assert.equal(pocet, 1);
});
