// Cenové akce: kdy platí, kde se projeví a co se s nimi nesmí stát.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';
import { isoDatum, oDniDal } from '../src/cas.js';

let server;
let pool;
let heslo;
let admin;
let tandem;
let kamera;
let web;

const CESTA = '/api/admin/promo-akce';
const dnes = () => isoDatum(new Date());
const za = (dni) => oDniDal(dnes(), dni);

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

async function produkt(nazev, cena, typ = 'tandem') {
  const { data, status } = await admin.post('/api/admin/produkty', {
    typ, nazev, cena_hal: cena * 100, aktivni: true, poukaz_prodej: true,
  });
  assert.equal(status, 201, JSON.stringify(data));
  await pool.query('UPDATE produkty SET poukaz_prodej = 1 WHERE id = ?', [data.id]);
  return data;
}

beforeEach(async () => {
  await vycistiData(pool);
  const { vynulujLimity } = await import('../src/auth/limit.js');
  await vynulujLimity();
  const { zapomenCache } = await import('../src/nastaveni.js');
  zapomenCache();
  heslo = testovaciHeslo();
  admin = await prihlas('admin');
  web = vytvorKlienta(server.url);
  tandem = await produkt('Tandem', 4900);
  kamera = await produkt('Tandem s kamerou', 5900);
  // Nabídka je na světě dávno, ne od dneška.
  await pool.query("UPDATE cenik_historie SET created_at = '2020-01-01'");
});

const vypis = (zmeny = {}, klient = admin) => klient.post(CESTA, {
  nazev: 'Zimní akce', plati_od: dnes(), plati_do: za(10),
  polozky: [{ produkt_id: kamera.id, cena_hal: 547900 }], ...zmeny,
});
async function vypsana(zmeny) {
  const { status, data } = await vypis(zmeny);
  assert.equal(status, 201, JSON.stringify(data));
  return data;
}
const kupPoukaz = (zmeny = {}) => web.post('/api/poukazy', {
  klic: crypto.randomUUID(), slug: kamera.slug, pocet_osob: 2, jmeno: 'Eva Zkušební',
  email: 'eva@example.invalid', souhlas: true, ...zmeny,
});
const posledni = async (tabulka) =>
  (await pool.query(`SELECT * FROM ${tabulka} ORDER BY id DESC LIMIT 1`))[0][0];
const cenaNaWebu = async (slug = kamera.slug) =>
  (await web.get('/api/produkty?typ=tandem')).data.data.find((p) => p.slug === slug).cena_hal;

async function termin(zmeny = {}) {
  const { data, status } = await admin.post('/api/admin/terminy', {
    produkt_id: kamera.id, datum: za(20), kapacita_mist: 10, ...zmeny,
  });
  assert.equal(status, 201, JSON.stringify(data));
  return data.id;
}
const prihlasSe = (terminId, zmeny = {}) => web.post('/api/prihlasky', {
  termin_id: terminId, jmeno: 'Eva Zkušební', email: `${crypto.randomUUID()}@example.invalid`,
  ucastnici: [{ jmeno: 'Eva Zkušební', datum_narozeni: '1990-01-01', vaha_kg: 70 }],
  souhlas_vop: true, souhlas_gdpr: true, souhlas_zdravi: true, ...zmeny,
});

// ------------------------------------------------------------- kde cena platí

test('běžící akce zlevní web, poukaz i přihlášku a základní cena zůstane', async () => {
  const akce = await vypsana({ darek: 'letecký křestní list' });
  assert.equal(akce.stav, 'bezi');
  assert.equal(await cenaNaWebu(), 547900);
  assert.equal(await cenaNaWebu(tandem.slug), 490000);

  assert.equal((await kupPoukaz()).status, 201);
  const poukaz = await posledni('poukazy');
  assert.equal(poukaz.cena_hal, 2 * 547900);
  assert.equal(poukaz.promo_akce_id, akce.id);
  assert.equal(poukaz.promo_akce_text, 'Zimní akce, navíc letecký křestní list');

  assert.equal((await prihlasSe(await termin())).status, 201);
  const rezervace = await posledni('rezervace');
  assert.equal(rezervace.cena_hal, 547900);
  assert.equal(rezervace.promo_akce_id, akce.id);

  assert.equal((await pool.query('SELECT cena_hal FROM produkty WHERE id = ?', [kamera.id]))[0][0].cena_hal, 590000);
  const { data } = await admin.get(CESTA);
  assert.equal(data.data[0].osob_poukazy, 2);
  assert.equal(data.data[0].osob_prihlasky, 1);
});

test('varianta vybraná v přihlášce se počítá akční cenou', async () => {
  await vypsana();
  const id = await termin({ produkt_id: tandem.id });
  assert.equal((await prihlasSe(id, { varianta: kamera.slug })).status, 201);
  assert.equal((await posledni('rezervace')).cena_hal, 547900);
});

test('termín s vlastní cenou akce nemění', async () => {
  await vypsana();
  assert.equal((await prihlasSe(await termin({ cena_hal_prepis: 650000 }))).status, 201);
  const rezervace = await posledni('rezervace');
  assert.equal(rezervace.cena_hal, 650000);
  assert.equal(rezervace.promo_akce_id, null);
});

test('chystaná, skončená ani ukončená akce cenu nemění', async () => {
  const pristi = await vypsana({ plati_od: za(1) });
  assert.equal(pristi.stav, 'chysta_se');
  assert.equal(await cenaNaWebu(), 590000);

  await pool.query('UPDATE promo_akce SET plati_od = ?, plati_do = ?', [za(-5), za(-1)]);
  assert.equal(await cenaNaWebu(), 590000);

  await pool.query('UPDATE promo_akce SET plati_do = ?', [dnes()]);
  assert.equal(await cenaNaWebu(), 547900, 'poslední den ještě platí');
  assert.equal((await admin.post(`${CESTA}/${pristi.id}/ukoncit`)).status, 200);
  assert.equal(await cenaNaWebu(), 590000);
});

test('když základní cena klesne pod akční, platí ta nižší', async () => {
  await vypsana();
  await admin.patch(`/api/admin/produkty/${kamera.id}`, { cena_hal: 500000 });
  assert.equal(await cenaNaWebu(), 500000);
});

test('dárek bez slevy nechá cenu být a zapíše se k nákupu', async () => {
  await vypsana({ darek: 'tričko', polozky: [{ produkt_id: kamera.id, cena_hal: null }] });
  assert.equal((await kupPoukaz()).status, 201);
  const poukaz = await posledni('poukazy');
  assert.equal(poukaz.cena_hal, 2 * 590000);
  assert.equal(poukaz.promo_akce_text, 'Zimní akce, navíc tričko');
  const { data } = await web.get('/darkovy-poukaz');
  assert.ok(data.includes('K nákupu navíc tričko.'));
  assert.ok(!data.includes('cena-bezna'), 'nic se nezlevnilo, nic se neškrtá');
});

test('poukaz koupený v akci pokryje celý seskok i po jejím konci', async () => {
  const akce = await vypsana();
  await kupPoukaz({ pocet_osob: 1 });
  const { id } = await posledni('poukazy');
  await admin.post(`/api/admin/poukazy/${id}/zaplaceno`, { zpusob_platby: 'hotove' });
  const { kod } = await posledni('poukazy');

  const vAkci = await prihlasSe(await termin(), { poukaz_kod: kod });
  assert.equal(vAkci.status, 201, JSON.stringify(vAkci.data));
  let rezervace = await posledni('rezervace');
  assert.equal(rezervace.k_uhrade_hal, 0);
  assert.equal(rezervace.promo_akce_id, null, 'prodej už je započítaný u poukazu');

  await admin.post(`/api/admin/rezervace/${rezervace.id}/storno`, { duvod: 'zkouška' });
  await admin.post(`${CESTA}/${akce.id}/ukoncit`);
  assert.equal((await prihlasSe(await termin(), { poukaz_kod: kod })).status, 201);
  rezervace = await posledni('rezervace');
  assert.equal(rezervace.cena_hal, 590000);
  assert.equal(rezervace.k_uhrade_hal, 0);
});

test('kdo měl otevřenou akční cenu, nezaplatí po konci akce víc bez varování', async () => {
  const akce = await vypsana();
  assert.equal((await kupPoukaz({ videna_cena_hal: 547900 })).status, 201);
  await admin.post(`${CESTA}/${akce.id}/ukoncit`);

  const poukaz = await kupPoukaz({ videna_cena_hal: 547900 });
  assert.equal(poukaz.status, 409);
  assert.match(poukaz.data.chyba, /5\u00a0900\u00a0Kč/);
  const id = await termin();
  assert.equal((await prihlasSe(id, { videna_cena_hal: 547900 })).status, 409);
  assert.equal((await prihlasSe(id, { videna_cena_hal: 590000 })).status, 201);
});

// ------------------------------------------------------------- co je na webu

test('web škrtá běžnou cenu, píše konec akce a na úvodu ji nabízí', async () => {
  await vypsana({ text_web: 'Daruj <b>skok</b>.' });
  for (const adresa of ['/', '/tandemovy-seskok', '/darkovy-poukaz']) {
    const { data, status } = await web.get(adresa);
    assert.equal(status, 200);
    assert.match(data, /<s class="cena-bezna"[^>]*>5\u00a0900\u00a0Kč<\/s> 5\u00a0479\u00a0Kč/, adresa);
    assert.ok(!data.includes('Nejnižší cena'), `${adresa}: běžná cena je i nejnižší`);
  }
  const { data } = await web.get('/');
  assert.ok(data.includes('Daruj &lt;b&gt;skok&lt;/b&gt;.'));
  assert.ok(data.includes(`href="/darkovy-poukaz?na=${kamera.slug}"`));
});

test('bez akce na úvodu žádný pruh není', async () => {
  assert.ok(!(await web.get('/')).data.includes('pruh-akce'));
});

test('nejnižší cena za 30 dní počítá se změnou ceníku i s předchozí akcí', async () => {
  // Ceník: do předevčírem 5 000, pak 5 900.
  await pool.query(
    `INSERT INTO cenik_historie (entita, entita_id, cena_hal_pred, cena_hal_po, created_at)
     VALUES ('produkt', ?, 500000, 590000, ?)`, [kamera.id, `${za(-2)} 10:00:00`]
  );
  const prvni = await vypsana();
  assert.equal(prvni.polozky[0].nejnizsi_hal, 500000);
  assert.match((await web.get('/darkovy-poukaz')).data, /Nejnižší cena za posledních 30 dní před akcí: 5\u00a0000\u00a0Kč/);

  await pool.query('DELETE FROM cenik_historie WHERE cena_hal_pred = 500000');
  await pool.query('UPDATE promo_akce SET plati_od = ?, plati_do = ?', [za(-20), za(-10)]);
  const druha = await vypsana({ polozky: [{ produkt_id: kamera.id, cena_hal: 560000 }] });
  assert.equal(druha.polozky[0].nejnizsi_hal, 547900);

  await pool.query('UPDATE promo_akce SET plati_od = ?, plati_do = ? WHERE id = ?', [za(-50), za(-40), prvni.id]);
  const { data } = await admin.get(CESTA);
  assert.equal(data.data.find((a) => a.id === druha.id).polozky[0].nejnizsi_hal, 590000);
});

// ------------------------------------------------------------------ pravidla

test('nesmyslná akce neprojde a řekne proč', async () => {
  const pripady = [
    [{ polozky: [] }, 'polozky'],
    [{ polozky: [{ produkt_id: kamera.id, cena_hal: 590000 }] }, `cena_${kamera.id}`],
    [{ polozky: [{ produkt_id: kamera.id, cena_hal: null }] }, `cena_${kamera.id}`],
    [{ plati_od: za(-1) }, 'plati_od'],
    [{ plati_od: za(5), plati_do: za(4) }, 'plati_do'],
    [{ plati_do: '' }, 'plati_do'],
    [{ nazev: '' }, 'nazev'],
  ];
  for (const [zmeny, pole] of pripady) {
    const { status, data } = await vypis(zmeny);
    assert.equal(status, 400, JSON.stringify(zmeny));
    assert.ok(data.detaily[pole], `${JSON.stringify(zmeny)} → ${JSON.stringify(data)}`);
  }
});

test('dvě akce na stejnou věc se nesmějí překrývat, ani když přijdou naráz', async () => {
  const [a, b] = await Promise.all([vypis(), vypis({ nazev: 'Druhá' })]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  assert.equal((await vypis({ plati_od: za(10), plati_do: za(12) })).status, 409);
  assert.equal((await vypis({ plati_od: za(11), plati_do: za(12) })).status, 201);
  assert.equal((await vypis({ polozky: [{ produkt_id: tandem.id, cena_hal: 450000 }] })).status, 201);
});

test('rozběhlé akci jde změnit konec a dárek, cena ne', async () => {
  const akce = await vypsana();
  const { status, data } = await admin.patch(`${CESTA}/${akce.id}`, {
    nazev: 'Zimní akce', darek: 'tričko', plati_od: za(3), plati_do: za(20),
    polozky: [{ produkt_id: kamera.id, cena_hal: 100000 }],
  });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.darek, 'tričko');
  assert.equal(String(data.plati_do).slice(0, 10), za(20));
  assert.equal(String(data.plati_od).slice(0, 10), dnes());
  assert.equal(data.polozky[0].cena_hal, 547900);
  assert.equal((await admin.del(`${CESTA}/${akce.id}`)).status, 409);

  await admin.post(`${CESTA}/${akce.id}/ukoncit`);
  assert.equal((await admin.post(`${CESTA}/${akce.id}/ukoncit`)).status, 409);
});

test('chystaná akce jde celá změnit i smazat', async () => {
  const akce = await vypsana({ plati_od: za(1) });
  const { status, data } = await admin.patch(`${CESTA}/${akce.id}`, {
    nazev: 'Jarní akce', plati_od: za(2), plati_do: za(9), polozky: [{ produkt_id: tandem.id, cena_hal: 450000 }],
  });
  assert.equal(status, 200);
  assert.deepEqual(data.polozky.map((p) => [p.produkt_id, p.cena_hal]), [[tandem.id, 450000]]);
  assert.equal((await admin.del(`${CESTA}/${akce.id}`)).status, 200);
  assert.equal((await admin.get(CESTA)).data.data.length, 0);
});

test('provoz akce vidí, ale nevypisuje, instruktor je nevidí', async () => {
  const provoz = await prihlas('provoz');
  assert.equal((await provoz.get(CESTA)).status, 200);
  assert.equal((await vypis({}, provoz)).status, 403);
  assert.equal((await (await prihlas('instruktor')).get(CESTA)).status, 403);
});
