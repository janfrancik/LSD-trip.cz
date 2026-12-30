// Vouchery od jiných prodejců: import kódů, uplatnění a vypnutí v produkci.
// Kódy jsou tady vymyšlené, skutečné do repozitáře nepatří.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

let server;
let pool;
let heslo;
let admin;
let slevomat;
let kurz;
let tandem;

const CESTA = '/api/admin/vouchery';
const kody = (pocet, pismeno = 'A') =>
  Array.from({ length: pocet }, (_, i) => `${pismeno}TEST${String(i).padStart(5, '0')}`);
const csv = (seznam) => `\uFEFF${seznam.map((k) => `"${k}"`).join('\r\n')}\r\n`;

before(async () => {
  await pripravDatabazi();
  pool = (await import('../src/db.js')).default;
  server = await spustServer();
});

after(async () => {
  await server.zavri();
  await pool.end();
});

async function prihlas(role) {
  const email = `${role}@example.invalid`;
  await vytvorUzivatele(pool, { email, role, heslo });
  const klient = vytvorKlienta(server.url);
  await klient.get('/api/admin/ja');
  await klient.post('/api/admin/prihlaseni', { email, heslo });
  return klient;
}

async function produkt(typ, nazev) {
  const { data, status } = await admin.post('/api/admin/produkty', { typ, nazev, cena_hal: 100000, aktivni: true });
  assert.equal(status, 201);
  return data;
}

beforeEach(async () => {
  await vycistiData(pool);
  await pool.query("DELETE FROM voucher_prodejci WHERE nazev <> 'Slevomat'");
  const { vynulujLimity } = await import('../src/auth/limit.js');
  await vynulujLimity();
  const { zapomenCache } = await import('../src/nastaveni.js');
  zapomenCache();
  heslo = testovaciHeslo();
  admin = await prihlas('admin');
  kurz = await produkt('kurz', 'Výcvik s 1 seskokem');
  tandem = await produkt('tandem', 'Tandemový seskok');
  [[slevomat]] = await pool.query("SELECT * FROM voucher_prodejci WHERE nazev = 'Slevomat'");
});

const nahraj = (obsah, zmeny = {}, klient = admin) => klient.post(`${CESTA}/import`, {
  prodejce_id: slevomat.id, produkt_id: kurz.id, nazev_souboru: 'vycvik.csv', obsah, ...zmeny,
});
const pocet = async (tabulka = 'vouchery') =>
  (await pool.query(`SELECT COUNT(*) AS n FROM ${tabulka}`))[0][0].n;
async function jedenVoucher(zmeny) {
  assert.equal((await nahraj(csv(kody(1)), zmeny)).status, 201);
  return (await pool.query('SELECT id FROM vouchery'))[0][0].id;
}
const typyPohybu = async (id) =>
  (await pool.query('SELECT typ FROM voucher_pohyby WHERE voucher_id = ? ORDER BY id', [id]))[0].map((r) => r.typ);

// ------------------------------------------------------------------- import

test('náhled nic nezaloží, import založí vouchery za Helitour s pohybem', async () => {
  const obsah = csv(kody(100));
  const nahled = await nahraj(obsah, { nahled: true });
  assert.equal(nahled.status, 200);
  assert.equal(nahled.data.novych, 100);
  assert.equal(nahled.data.prodavajici, 'helitour');
  assert.equal(await pocet(), 0);

  const { status, data } = await nahraj(obsah);
  assert.equal(status, 201);
  assert.equal(data.novych, 100);
  assert.equal(await pocet('voucher_pohyby'), 100);
  const [[v]] = await pool.query('SELECT * FROM vouchery ORDER BY id LIMIT 1');
  assert.equal(v.kod, 'ATEST00000');
  assert.equal(v.stav, 'neuplatneny');
  assert.equal(v.prodavajici, 'helitour');
  assert.equal(v.nazev_snapshot, 'Výcvik s 1 seskokem');
  assert.equal(v.platnost_do, null);
});

test('týž soubor podruhé nic nepřidá, rozšířený přidá jen nové', async () => {
  await nahraj(csv(kody(5)));
  const podruhe = await nahraj(csv(kody(5)));
  assert.equal(podruhe.status, 200);
  assert.equal(podruhe.data.novych, 0);
  assert.equal(await pocet('voucher_importy'), 1);

  const dalsi = await nahraj(csv([...kody(7), kody(1)[0].toLowerCase()]));
  assert.equal(dalsi.data.novych, 2);
  assert.equal(dalsi.data.uz_v_seznamu, 5);
  assert.equal(dalsi.data.opakovane, 1);
  assert.equal(await pocet(), 7);
});

test('dva stejné importy naráz založí každý kód jednou', async () => {
  const odpovedi = await Promise.all([1, 2, 3].map(() => nahraj(csv(kody(50)))));
  assert.deepEqual(odpovedi.map((o) => o.status).sort(), [200, 200, 201]);
  assert.equal(await pocet(), 50);
  assert.equal(await pocet('voucher_pohyby'), 50);
});

test('vadný soubor se odmítne celý a hláška neopisuje obsah', async () => {
  const vadne = {
    '"ATEST00001"\r\n"dobrý den"': /řádcích.*: 2\./,
    '"ATEST00001";"Karel"': /víc sloupců/,
    'ATEST00001,2026': /víc sloupců/,
    '\r\n\r\n': /není žádný kód/,
    'AB': /řádcích/,
  };
  for (const [obsah, ocekavani] of Object.entries(vadne)) {
    const { status, data } = await nahraj(obsah);
    assert.equal(status, 400, obsah);
    assert.match(data.detaily.soubor, ocekavani);
    assert.ok(!data.chyba.includes('Karel'));
  }
  assert.equal((await nahraj('')).status, 400);
  assert.equal((await nahraj(csv(kody(10001)))).status, 400);
  assert.equal(await pocet(), 0);
});

test('největší povolený soubor projde a různá délka kódů se ohlásí', async () => {
  const velky = await nahraj(csv(kody(10000)), { nahled: true });
  assert.equal(velky.status, 200);
  assert.equal(velky.data.novych, 10000);
  assert.equal(velky.data.ruzna_delka, false);
  assert.equal((await nahraj('VOUCHER\nATEST00001', { nahled: true })).data.ruzna_delka, true);
});

test('neznámý prodejce, služba ani minulá platnost neprojde', async () => {
  for (const zmena of [
    { prodejce_id: 999 }, { prodejce_id: '' }, { produkt_id: 999 }, { produkt_id: '' },
    { platnost_do: '2020-01-01' }, { platnost_do: 'zítra' }, { nazev_souboru: '' },
  ]) {
    assert.equal((await nahraj(csv(kody(1)), zmena)).status, 400, JSON.stringify(zmena));
  }
  assert.equal(await pocet(), 0);
});

test('stejný kód od jiného prodejce je jiný voucher', async () => {
  const { status, data } = await admin.post(`${CESTA}/prodejci`, { nazev: 'Jiný prodejce', prodavajici: 'spolek' });
  assert.equal(status, 201);
  assert.equal((await admin.post(`${CESTA}/prodejci`, { nazev: 'Jiný prodejce', prodavajici: 'spolek' })).status, 409);
  await nahraj(csv(kody(1)));
  await nahraj(csv(kody(1)), { prodejce_id: data.id });
  assert.equal(await pocet(), 2);
});

test('oprava služby se dotkne jen neuplatněných', async () => {
  const { data } = await nahraj(csv(kody(3)));
  const [[{ id }]] = await pool.query('SELECT id FROM vouchery LIMIT 1');
  await admin.post(`${CESTA}/${id}/uplatnit`);
  const oprava = await admin.patch(`${CESTA}/importy/${data.import_id}`, { produkt_id: tandem.id });
  assert.equal(oprava.data.zmeneno, 2);
  const [rows] = await pool.query('SELECT produkt_id, COUNT(*) AS n FROM vouchery GROUP BY produkt_id ORDER BY n');
  assert.deepEqual(rows, [{ produkt_id: kurz.id, n: 1 }, { produkt_id: tandem.id, n: 2 }]);
  assert.equal((await admin.patch(`${CESTA}/importy/999`, { produkt_id: tandem.id })).status, 404);
});

// -------------------------------------------------------------- jeden voucher

test('uplatnit jde jen jednou, i když kliknou dva naráz', async () => {
  const id = await jedenVoucher();
  const odpovedi = await Promise.all([1, 2, 3].map(() => admin.post(`${CESTA}/${id}/uplatnit`)));
  assert.deepEqual(odpovedi.map((o) => o.status).sort(), [200, 409, 409]);
  assert.equal((await admin.post(`${CESTA}/${id}/storno`, { duvod: 'omyl' })).status, 409);
  assert.equal((await admin.post(`${CESTA}/${id}/vratit`)).status, 200);
  assert.equal((await admin.post(`${CESTA}/${id}/vratit`)).status, 409);
  assert.equal((await admin.post(`${CESTA}/${id}/storno`, { duvod: '' })).status, 400);
  assert.equal((await admin.post(`${CESTA}/${id}/storno`, { duvod: 'reklamace' })).status, 200);
  assert.equal((await admin.post(`${CESTA}/${id}/uplatnit`)).status, 409);
  assert.deepEqual(await typyPohybu(id), ['import', 'uplatneni', 'vraceni', 'storno']);
});

test('prošlý voucher se uplatní až po úpravě platnosti', async () => {
  const id = await jedenVoucher();
  await pool.query("UPDATE vouchery SET platnost_do = '2020-01-01' WHERE id = ?", [id]);
  assert.equal((await admin.post(`${CESTA}/${id}/uplatnit`)).status, 409);
  assert.equal((await admin.get(`${CESTA}?stav=prosly`)).data.celkem, 1);
  assert.equal((await admin.get(`${CESTA}?stav=neuplatneny`)).data.celkem, 0);
  assert.equal((await admin.patch(`${CESTA}/${id}`, { platnost_do: '2099-01-01' })).status, 200);
  assert.equal((await admin.post(`${CESTA}/${id}/uplatnit`)).status, 200);
});

test('kontakt jde doplnit a najít, do historie ani auditu se neopíše', async () => {
  const id = await jedenVoucher();
  const udaje = { jmeno: 'Jana Vzorová', telefon: '+420 600 000 000', email: 'jana@example.invalid' };
  assert.equal((await admin.patch(`${CESTA}/${id}`, udaje)).status, 200);
  assert.equal((await admin.patch(`${CESTA}/${id}`, udaje)).status, 200);
  assert.equal((await admin.patch(`${CESTA}/${id}`, { email: 'nesmysl' })).status, 400);
  assert.deepEqual(await typyPohybu(id), ['import', 'uprava']);
  for (const q of ['Vzorová', '600 000', 'atest000']) {
    assert.equal((await admin.get(`${CESTA}?q=${encodeURIComponent(q)}`)).data.celkem, 1, q);
  }
  assert.equal((await admin.get(`${CESTA}?q=${encodeURIComponent('%%%nic')}`)).data.celkem, 0);
  const [stopy] = await pool.query(
    'SELECT popis AS t FROM audit_log UNION ALL SELECT po FROM audit_log UNION ALL SELECT poznamka FROM voucher_pohyby');
  const text = JSON.stringify(stopy);
  for (const tajne of ['Vzorová', '600 000', 'jana@', 'ATEST00000']) assert.ok(!text.includes(tajne), tajne);
});

// ---------------------------------------------------------------- oprávnění

test('instruktor vouchery nevidí a nepřihlášený také ne', async () => {
  const id = await jedenVoucher();
  const instruktor = await prihlas('instruktor');
  const cizi = vytvorKlienta(server.url);
  await cizi.get('/api/admin/ja');
  for (const [klient, stav] of [[instruktor, 403], [cizi, 401]]) {
    for (const cesta of ['', '/moznosti', `/${id}`]) {
      assert.equal((await klient.get(CESTA + cesta)).status, stav, cesta);
    }
    for (const cesta of ['/prodejci', '/import', `/${id}/uplatnit`, `/${id}/vratit`, `/${id}/storno`]) {
      assert.equal((await klient.post(CESTA + cesta)).status, stav, cesta);
    }
    assert.equal((await klient.patch(`${CESTA}/${id}`)).status, stav);
    assert.equal((await klient.patch(`${CESTA}/importy/1`)).status, stav);
  }
});

test('v produkci API voucherů neexistuje', () => {
  const kod = `
    const { vytvorApp } = await import('./src/app.js');
    const s = vytvorApp().listen(0, '127.0.0.1', async () => {
      const u = 'http://127.0.0.1:' + s.address().port + '/api/admin/';
      const stavy = [];
      for (const c of ['poukazy', 'vouchery']) stavy.push((await fetch(u + c)).status);
      console.log('STAVY ' + stavy.join(' '));
      process.exit(0);
    });`;
  const { stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', kod], {
    encoding: 'utf8',
    env: {
      ...process.env, PROSTREDI: 'produkce', APP_URL: 'https://example.invalid',
      EMAIL_REZIM: 'vypnuto', EMAIL_ODESILATEL: 'LSD <lsd@example.com>',
    },
  });
  assert.match(stdout, /STAVY 401 404/, stderr);
});
