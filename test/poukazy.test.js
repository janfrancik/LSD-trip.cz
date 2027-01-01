// Dárkové poukazy a nákup tandemu.
//
// Testy hlídají hlavně to, co stojí peníze: poukaz nejde uplatnit dvakrát,
// nezaplacený nemá kód, dvojí odeslání nezaloží dvě objednávky a storno
// přihlášky poukaz vrátí.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

let server;
let pool;
let heslo;
let admin;
let web;
let tandem;
let kamera;
let kurz;

const zaDni = (pocet) => new Date(Date.now() + pocet * 86400000).toISOString().slice(0, 10);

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
  await vytvorUzivatele(pool, { email, jmeno: 'Testovací člověk', role, heslo });
  const klient = vytvorKlienta(server.url);
  await klient.get('/api/admin/ja');
  await klient.post('/api/admin/prihlaseni', { email, heslo });
  return klient;
}

async function produkt(typ, nazev, cena_hal, zmeny = {}) {
  const { data, status } = await admin.post('/api/admin/produkty', {
    typ, nazev, cena_hal, min_vek: 15, max_vaha_kg: 95, aktivni: true, ...zmeny,
  });
  assert.equal(status, 201);
  return data;
}

async function vypisTermin(produktId, kapacita = 6, zmeny = {}) {
  const { data } = await admin.post('/api/admin/terminy', {
    produkt_id: produktId, datum: zaDni(20), cas_od: '9:00', kapacita_mist: kapacita, ...zmeny,
  });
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
  tandem = await produkt('tandem', 'Tandemový seskok', 470000);
  kamera = await produkt('tandem', 'Tandem s kamerou', 650000);
  kurz = await produkt('kurz', 'Výcvik', 490000);
});

const objednavka = (zmeny = {}) => ({
  klic: crypto.randomUUID(), slug: tandem.slug, pocet_osob: 1,
  jmeno: 'Karel Kupující', email: 'karel@example.invalid', souhlas: true, ...zmeny,
});

const prihlaska = (terminId, zmeny = {}) => ({
  termin_id: terminId, jmeno: 'Jana Nováková', email: 'jana@example.invalid',
  ucastnici: [{ jmeno: 'Jana Nováková', datum_narozeni: '1990-05-01', vaha_kg: 65 }],
  souhlas_vop: true, souhlas_gdpr: true, souhlas_zdravi: true, ...zmeny,
});

async function prodej(zmeny = {}) {
  const { data, status } = await admin.post('/api/admin/poukazy', {
    ...objednavka(), zpusob_platby: 'hotove', ...zmeny,
  });
  assert.equal(status, 201, JSON.stringify(data));
  return data;
}

async function nastav(zmeny) {
  const { status, data } = await admin.patch('/api/admin/nastaveni', zmeny);
  assert.equal(status, 200, JSON.stringify(data));
}

const pohyby = async (id) =>
  (await pool.query('SELECT typ, castka_hal FROM poukaz_pohyby WHERE poukaz_id = ? ORDER BY id', [id]))[0];

// --------------------------------------------------------------- objednávka

test('objednávka z webu má cenu z ceníku, pohyb a ještě nemá kód', async () => {
  const { status, data } = await web.post('/api/poukazy', objednavka({ pocet_osob: 2, cena_hal: 1 }));
  assert.equal(status, 201);
  assert.match(data.cislo, /^POU-\d{4}-\d{4,}$/);

  const [[radek]] = await pool.query('SELECT * FROM poukazy');
  assert.equal(radek.cena_hal, 940000);
  assert.equal(radek.stav, 'objednany');
  assert.equal(radek.kod, null);
  assert.ok(radek.souhlas_gdpr_text.length > 10);
  assert.deepEqual(await pohyby(radek.id), [{ typ: 'objednavka', castka_hal: 0 }]);
});

test('táž objednávka dvakrát, postupně i naráz, založí jeden poukaz', async () => {
  const telo = objednavka();
  const odpovedi = await Promise.all([1, 2, 3].map(() => web.post('/api/poukazy', telo)));
  odpovedi.push(await web.post('/api/poukazy', telo));
  assert.deepEqual([...new Set(odpovedi.map((o) => o.status))], [201]);
  assert.equal(new Set(odpovedi.map((o) => o.data.cislo)).size, 1);
  const [[{ pocet }]] = await pool.query('SELECT COUNT(*) AS pocet FROM poukazy');
  assert.equal(pocet, 1);
});

test('stejný klíč s jiným obsahem se odmítne', async () => {
  const telo = objednavka();
  await web.post('/api/poukazy', telo);
  const { status } = await web.post('/api/poukazy', { ...telo, pocet_osob: 3 });
  assert.equal(status, 409);
});

test('vadný vstup neprojde a nic nezaloží', async () => {
  const vadne = [
    { pocet_osob: 0 }, { pocet_osob: 11 }, { pocet_osob: 1.5 }, { email: 'karel' }, { jmeno: '' },
    { souhlas: false }, { klic: 'abc' }, { slug: '' }, { vzkaz: 'x'.repeat(301) },
    { pro_koho: 'x'.repeat(121) },
  ];
  for (const zmena of vadne) {
    const { status } = await web.post('/api/poukazy', objednavka(zmena));
    assert.equal(status, 400, JSON.stringify(zmena));
    const { vynulujLimity } = await import('../src/auth/limit.js');
    await vynulujLimity();
  }
  const [[{ pocet }]] = await pool.query('SELECT COUNT(*) AS pocet FROM poukazy');
  assert.equal(pocet, 0);
});

test('skrytý, vypnutý, neoceněný ani neznámý produkt koupit nejde', async () => {
  const skryty = await produkt('tandem', 'Skrytý', 100000, { aktivni: false });
  const vypnuty = await produkt('kurz', 'Bez poukazu', 100000, { poukaz_prodej: false });
  const dotaz = await produkt('kurz', 'Na dotaz', null, { cena_na_dotaz: true });
  for (const slug of [skryty.slug, vypnuty.slug, dotaz.slug, 'neexistuje']) {
    const { status } = await web.post('/api/poukazy', objednavka({ slug }));
    assert.equal(status, 409, slug);
  }
});

test('vyplněná past nic nezaloží', async () => {
  const { status } = await web.post('/api/poukazy', objednavka({ web: 'http://spam' }));
  assert.equal(status, 201);
  const [[{ pocet }]] = await pool.query('SELECT COUNT(*) AS pocet FROM poukazy');
  assert.equal(pocet, 0);
});

// ------------------------------------------------------------------- stránka

test('stránka objednávky: bez účtu slib, s účtem QR, po zaplacení kód', async () => {
  const { data } = await web.post('/api/poukazy', objednavka({
    pro_koho: '<b>Babička</b>', email: 'karel@example.invalid',
  }));
  const cti = async () => (await fetch(server.url + data.odkaz)).text();

  assert.match(await cti(), /Platební údaje ti pošleme/);
  // Účet Helitour nestačí, na webu prodává spolek.
  await nastav({ 'helitour.bankovni_ucet': '111/0100' });
  assert.match(await cti(), /Platební údaje ti pošleme/);
  await nastav({ 'spolek.bankovni_ucet': '19-2000145399/0800', 'spolek.iban': 'CZ65 0800 0000 1920 0014 5399' });
  const sUctem = await cti();
  assert.match(sUctem, /19-2000145399\/0800/);
  assert.match(sUctem, /<svg/);
  assert.match(sUctem, /Letecká společnost dobrodruhů/);
  assert.ok(!sUctem.includes('111/0100'));

  const [[{ id }]] = await pool.query('SELECT id FROM poukazy');
  const { data: zaplaceny } = await admin.post(`/api/admin/poukazy/${id}/zaplaceno`, { zpusob_platby: 'prevod' });
  const hotovy = await cti();
  assert.ok(hotovy.includes(zaplaceny.kod));
  assert.ok(hotovy.includes('&lt;b&gt;Babička&lt;/b&gt;'));
  assert.ok(!hotovy.includes('<b>Babička'));
});

test('cizí token i vymyšlené číslo dostanou stejnou 404', async () => {
  const { data } = await web.post('/api/poukazy', objednavka());
  const spatny = await fetch(`${server.url}/poukaz/${data.cislo}?t=nesmysl`);
  const vymysl = await fetch(`${server.url}/poukaz/POU-2020-9999?t=nesmysl`);
  assert.equal(spatny.status, 404);
  assert.equal(vymysl.status, 404);
  assert.equal(await spatny.text(), await vymysl.text());
});

test('neplatný IBAN nastavení odmítne u obou firem', async () => {
  for (const klic of ['spolek.iban', 'helitour.iban']) {
    const { status, data } = await admin.patch('/api/admin/nastaveni', { [klic]: 'CZ6508000000192000145398' });
    assert.equal(status, 400);
    assert.ok(data.detaily[klic]);
  }
});

// ------------------------------------------------ příplatek podle hmotnosti

const lide = (...vahy) => vahy.map((vaha_kg, i) => ({
  jmeno: `Účastník ${i}`, datum_narozeni: '1990-05-01', vaha_kg,
}));
const penize = async (id) => {
  const [[r]] = await pool.query('SELECT cena_hal, k_uhrade_hal FROM rezervace WHERE id = ?', [id]);
  const [polozky] = await pool.query(
    "SELECT mnozstvi, celkem_hal, dph_procento FROM rezervace_polozky WHERE rezervace_id = ? AND typ = 'priplatek' ORDER BY id", [id]);
  return { ...r, priplatky: polozky.map((p) => [p.mnozstvi, p.celkem_hal, Number(p.dph_procento)]) };
};
const posledni = async () => (await pool.query('SELECT MAX(id) AS id FROM rezervace'))[0][0].id;

test('příplatek se počítá od 90 kg včetně a vyšší až nad 100 kg', async () => {
  const termin = await vypisTermin(tandem.id);
  const { status } = await web.post('/api/prihlasky', prihlaska(termin.id, { ucastnici: lide(89, 90, 100, 101) }));
  assert.equal(status, 201);
  assert.deepEqual(await penize(await posledni()), {
    cena_hal: 4 * 470000 + 200000, k_uhrade_hal: 4 * 470000 + 200000,
    priplatky: [[2, 100000, 21], [1, 100000, 21]],
  });
});

test('u kurzu příplatek není, tandem z webu bez hmotnosti neprojde', async () => {
  const naKurz = await vypisTermin(kurz.id);
  await web.post('/api/prihlasky', prihlaska(naKurz.id, { ucastnici: lide(98) }));
  assert.deepEqual((await penize(await posledni())).priplatky, []);
  const naTandem = await vypisTermin(tandem.id);
  const { status } = await web.post('/api/prihlasky', prihlaska(naTandem.id, { ucastnici: lide(null) }));
  assert.equal(status, 400);
});

test('poukaz příplatek nekryje', async () => {
  const p = await prodej();
  const termin = await vypisTermin(tandem.id);
  await web.post('/api/prihlasky', prihlaska(termin.id, { ucastnici: lide(105), poukaz_kod: p.kod }));
  assert.equal((await penize(await posledni())).k_uhrade_hal, 100000);
});

test('převážení na letišti příplatek srovná novým řádkem, nové sazby starou cenu nemění', async () => {
  const termin = await vypisTermin(tandem.id);
  await web.post('/api/prihlasky', prihlaska(termin.id, { ucastnici: lide(95) }));
  const id = await posledni();
  const uloz = async (...vahy) => {
    const { status } = await admin.put(`/api/admin/rezervace/${id}/ucastnici`, { ucastnici: lide(...vahy) });
    assert.equal(status, 200);
    return penize(id);
  };
  assert.deepEqual((await uloz(101)).priplatky, [[1, 50000, 21], [1, 50000, 21]]);
  assert.equal((await penize(id)).k_uhrade_hal, 570000);
  await nastav({ 'tandem.priplatek_nad_kc': 3000 });
  assert.equal((await uloz(101)).k_uhrade_hal, 570000);
  assert.equal((await uloz(80)).k_uhrade_hal, 470000);
});

test('sazba příplatku musí být celé nezáporné číslo', async () => {
  for (const spatne of ['', 'pět', 499.5, -1]) {
    const { status } = await admin.patch('/api/admin/nastaveni', { 'tandem.priplatek_od_kc': spatne });
    assert.equal(status, 400, String(spatne));
  }
});

// --------------------------------------------------------------- podmínky

test('souhlas je s podmínkami spolku, ukládá se i odkaz a tandem má vlastní zdravotní prohlášení', async () => {
  await nastav({ 'souhlasy.vop_odkaz': '/assets/dokumenty/nove.pdf' });
  for (const [p, zdravi] of [[tandem, /tandem/], [kurz, /výcviku/]]) {
    const termin = await vypisTermin(p.id);
    await web.post('/api/prihlasky', prihlaska(termin.id, { email: `p${p.id}@example.invalid` }));
    await web.post('/api/poukazy', objednavka({ slug: p.slug }));
    const [[r]] = await pool.query('SELECT souhlas_vop_text, souhlas_zdravi_text FROM rezervace ORDER BY id DESC LIMIT 1');
    const [[v]] = await pool.query('SELECT souhlas_vop_text FROM poukazy ORDER BY id DESC LIMIT 1');
    assert.match(r.souhlas_vop_text, /spolku.*nove\.pdf/);
    assert.match(r.souhlas_zdravi_text, zdravi);
    assert.match(v.souhlas_vop_text, /nove\.pdf/);
  }
});

test('nákup tandemu ukazuje příplatek a o Helitour nemluví', async () => {
  await vypisTermin(tandem.id);
  for (const cesta of ['/tandem', '/darkovy-poukaz']) {
    const html = await (await fetch(server.url + cesta)).text();
    assert.match(html, /nad 100 kg/);
    assert.match(html, /Prodává Letecká společnost dobrodruhů/);
    assert.doesNotMatch(html, /helitour/i);
  }
});

// ------------------------------------------------------------- prodávající

test('kurz i tandem prodává spolek s 21 % DPH', async () => {
  const naTandem = await prodej();
  const naKurz = await prodej({ slug: kurz.slug });
  const [rows] = await pool.query('SELECT id, prodavajici, dph_procento FROM poukazy ORDER BY id');
  assert.deepEqual(rows.map((r) => ({ ...r, dph_procento: Number(r.dph_procento) })), [
    { id: naTandem.id, prodavajici: 'spolek', dph_procento: 21 },
    { id: naKurz.id, prodavajici: 'spolek', dph_procento: 21 },
  ]);
});

test('přihláška na kurz i na tandem se platí spolku', async () => {
  await nastav({ 'spolek.bankovni_ucet': '111/0100', 'helitour.bankovni_ucet': '222/0100' });
  for (const produktId of [kurz.id, tandem.id]) {
    const termin = await vypisTermin(produktId);
    const { data } = await web.post('/api/prihlasky', prihlaska(termin.id, { email: `u${produktId}@example.invalid` }));
    const html = await (await fetch(server.url + data.odkaz)).text();
    assert.ok(html.includes('111/0100'));
    assert.ok(!html.includes('222/0100'));
  }
});

test('starší poukaz Helitour si nechá účet i podmínky a jde uplatnit na tandem', async () => {
  await nastav({ 'spolek.bankovni_ucet': '111/0100', 'helitour.bankovni_ucet': '222/0100' });
  const { data } = await web.post('/api/poukazy', objednavka());
  await pool.query("UPDATE poukazy SET prodavajici = 'helitour'");
  const html = await (await fetch(server.url + data.odkaz)).text();
  assert.ok(html.includes('222/0100'));
  assert.ok(!html.includes('111/0100'));
  assert.equal((await fetch(`${server.url}/assets/dokumenty/obchodni-podminky-helitour-2015-01.pdf`)).status, 200);

  const p = await prodej();
  await pool.query("UPDATE poukazy SET prodavajici = 'helitour' WHERE id = ?", [p.id]);
  const [[ulozeny]] = await pool.query('SELECT * FROM poukazy WHERE id = ?', [p.id]);
  const { odkazNaPoukaz } = await import('../src/poukazy.js');
  const zaplaceny = await (await fetch(server.url + odkazNaPoukaz(ulozeny))).text();
  assert.match(zaplaceny, /obchodni-podminky-helitour/);
  const termin = await vypisTermin(tandem.id);
  const { status } = await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod: p.kod }));
  assert.equal(status, 201);
});

// --------------------------------------------------------------- administrace

test('ruční prodej bez e-mailu je hned platný a má kód i platnost', async () => {
  const p = await prodej({ email: '' });
  assert.equal(p.stav, 'zaplaceny');
  assert.match(p.kod, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.ok(p.platnost_do > zaDni(360));
  assert.deepEqual(await pohyby(p.id), [
    { typ: 'objednavka', castka_hal: 0 }, { typ: 'platba', castka_hal: 470000 },
  ]);
  assert.equal(p.verejny_token, undefined);
});

test('zaplatit jde jen jednou, i když dva kliknou naráz', async () => {
  const p = await prodej({ zpusob_platby: '' });
  const vysledky = await Promise.all([1, 2].map(() =>
    admin.post(`/api/admin/poukazy/${p.id}/zaplaceno`, { zpusob_platby: 'hotove' })));
  assert.deepEqual(vysledky.map((v) => v.status).sort(), [200, 409]);
  assert.equal((await pohyby(p.id)).filter((h) => h.typ === 'platba').length, 1);
});

test('prodloužit jde jen dopředu, storno zapíše vratku a kód přestane platit', async () => {
  const p = await prodej();
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/prodlouzit`, { platnost_do: zaDni(5) })).status, 409);
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/prodlouzit`, { platnost_do: zaDni(500) })).status, 200);
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/storno`, { duvod: '' })).status, 400);
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/storno`, { duvod: 'rozmyslel si to' })).status, 200);
  assert.deepEqual((await pohyby(p.id)).at(-1), { typ: 'storno', castka_hal: -470000 });

  const termin = await vypisTermin(tandem.id);
  assert.equal((await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod: p.kod }))).status, 409);
});

test('ruční uplatnění jde vrátit, prošlý poukaz uplatnit nejde', async () => {
  const p = await prodej();
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/uplatnit`, {})).status, 200);
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/uplatnit`, {})).status, 409);
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/vratit`, {})).status, 200);
  await pool.query('UPDATE poukazy SET platnost_do = ? WHERE id = ?', [zaDni(-2), p.id]);
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/uplatnit`, {})).status, 409);
  const { data } = await admin.get('/api/admin/poukazy?stav=prosly');
  assert.equal(data.celkem, 1);
});

test('hledá se i podle kódu s pomlčkou', async () => {
  const p = await prodej();
  await prodej();
  const { data } = await admin.get(`/api/admin/poukazy?q=${p.kod.toLowerCase()}`);
  assert.deepEqual(data.data.map((v) => v.id), [p.id]);
});

test('bez přihlášení ani instruktor k poukazům nesmí', async () => {
  assert.equal((await web.get('/api/admin/poukazy')).status, 401);
  const instruktor = await prihlas('instruktor');
  assert.equal((await instruktor.get('/api/admin/poukazy')).status, 403);
  assert.equal((await instruktor.post('/api/admin/poukazy', { ...objednavka(), zpusob_platby: 'hotove' })).status, 403);
});

test('v auditu prodeje nejsou osobní údaje ani kód', async () => {
  const p = await prodej({ pro_koho: 'Babička' });
  const [zaznamy] = await pool.query("SELECT popis, pred, po FROM audit_log WHERE entita = 'poukaz'");
  assert.equal(zaznamy.length, 1);
  const text = JSON.stringify(zaznamy);
  for (const tajne of ['Karel', 'karel@', 'Babička', p.kod]) assert.ok(!text.includes(tajne), tajne);
});

// ---------------------------------------------------------------- uplatnění

test('poukaz v přihlášce zaplatí celou cenu a podruhé neplatí', async () => {
  const p = await prodej();
  const termin = await vypisTermin(tandem.id);
  const prvni = await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod: p.kod.toLowerCase() }));
  assert.equal(prvni.status, 201, JSON.stringify(prvni.data));

  const [[r]] = await pool.query('SELECT * FROM rezervace');
  assert.deepEqual([r.cena_hal, r.sleva_hal, r.k_uhrade_hal], [470000, 470000, 0]);
  const [polozky] = await pool.query('SELECT celkem_hal FROM rezervace_polozky WHERE rezervace_id = ?', [r.id]);
  assert.equal(polozky.reduce((a, b) => a + b.celkem_hal, 0), 0);

  const druhy = await web.post('/api/prihlasky', prihlaska(termin.id, {
    poukaz_kod: p.kod, email: 'jiny@example.invalid',
  }));
  assert.equal(druhy.status, 409);
  assert.ok(druhy.data.detaily.poukaz_kod);
  const [[{ pocet }]] = await pool.query('SELECT COUNT(*) AS pocet FROM rezervace');
  assert.equal(pocet, 1, 'odmítnutý poukaz nesmí nechat rozepsanou přihlášku');
});

test('jeden kód ve dvou přihláškách naráz projde jen jednou', async () => {
  const p = await prodej();
  const termin = await vypisTermin(tandem.id);
  const vysledky = await Promise.all(['a', 'b', 'c'].map((kdo) =>
    web.post('/api/prihlasky', prihlaska(termin.id, {
      poukaz_kod: p.kod, email: `${kdo}@example.invalid`, jmeno: `Zájemce ${kdo}`,
    }))));
  assert.deepEqual(vysledky.map((v) => v.status).sort(), [201, 409, 409]);
  assert.equal((await pohyby(p.id)).filter((h) => h.typ === 'uplatneni').length, 1);
});

test('neznámý, nezaplacený, prošlý i použitý kód mají stejnou odpověď', async () => {
  const termin = await vypisTermin(tandem.id);
  const prosly = await prodej();
  await pool.query('UPDATE poukazy SET platnost_do = ? WHERE id = ?', [zaDni(-2), prosly.id]);
  const pouzity = await prodej();
  await admin.post(`/api/admin/poukazy/${pouzity.id}/uplatnit`, {});

  const texty = [];
  for (const poukaz_kod of ['AAAA-AAAA', prosly.kod, pouzity.kod, '???']) {
    const { status, data } = await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod }));
    assert.equal(status, 409);
    texty.push(data.chyba);
  }
  assert.equal(new Set(texty).size, 1);
});

test('varianta tandemu sdílí termín a doplácí se jen rozdíl', async () => {
  const p = await prodej();
  const termin = await vypisTermin(tandem.id, 2);
  const { status } = await web.post('/api/prihlasky', prihlaska(termin.id, {
    varianta: kamera.slug, poukaz_kod: p.kod,
  }));
  assert.equal(status, 201);
  const [[r]] = await pool.query('SELECT * FROM rezervace');
  assert.deepEqual([r.produkt_id, r.cena_hal, r.k_uhrade_hal], [kamera.id, 650000, 180000]);
  const [[t]] = await pool.query('SELECT obsazeno_mist FROM terminy WHERE id = ?', [termin.id]);
  assert.equal(t.obsazeno_mist, 1);
});

test('jiná varianta z téhož e-mailu je nová přihláška, opakovaná s poukazem ne', async () => {
  const p = await prodej();
  const termin = await vypisTermin(tandem.id);
  const sPoukazem = prihlaska(termin.id, { poukaz_kod: p.kod });

  const prvni = await web.post('/api/prihlasky', sPoukazem);
  const opakovana = await web.post('/api/prihlasky', sPoukazem);
  const jinaVarianta = await web.post('/api/prihlasky', prihlaska(termin.id, { varianta: kamera.slug }));
  const bezPoukazu = await web.post('/api/prihlasky', prihlaska(termin.id));

  assert.deepEqual([prvni, opakovana, jinaVarianta, bezPoukazu].map((o) => o.status), [201, 201, 201, 201]);
  assert.equal(opakovana.data.kod, prvni.data.kod);
  assert.equal(new Set([prvni, jinaVarianta, bezPoukazu].map((o) => o.data.kod)).size, 3);
  assert.equal((await pohyby(p.id)).filter((h) => h.typ === 'uplatneni').length, 1);
});

test('variantu nejde použít u kurzu ani vymyslet', async () => {
  const naKurz = await vypisTermin(kurz.id);
  const naTandem = await vypisTermin(tandem.id);
  assert.equal((await web.post('/api/prihlasky', prihlaska(naKurz.id, { varianta: tandem.slug }))).status, 409);
  assert.equal((await web.post('/api/prihlasky', prihlaska(naTandem.id, { varianta: kurz.slug }))).status, 409);
});

test('poukaz na tandem neplatí na kurz a poukaz pro dva chce dva lidi', async () => {
  const p = await prodej({ pocet_osob: 2 });
  const naKurz = await vypisTermin(kurz.id);
  const naTandem = await vypisTermin(tandem.id);
  assert.equal((await web.post('/api/prihlasky', prihlaska(naKurz.id, { poukaz_kod: p.kod }))).status, 409);
  assert.equal((await web.post('/api/prihlasky', prihlaska(naTandem.id, { poukaz_kod: p.kod }))).status, 409);
  const [[v]] = await pool.query('SELECT stav FROM poukazy WHERE id = ?', [p.id]);
  assert.equal(v.stav, 'zaplaceny');
});

test('storno přihlášky poukaz vrátí a jde použít znovu', async () => {
  const p = await prodej();
  const termin = await vypisTermin(tandem.id);
  await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod: p.kod }));
  const [[{ id }]] = await pool.query('SELECT id FROM rezervace');
  assert.equal((await admin.post(`/api/admin/poukazy/${p.id}/vratit`, {})).status, 409);

  const { status } = await admin.post(`/api/admin/rezervace/${id}/storno`, { duvod: 'nemoc' });
  assert.equal(status, 200);
  const [[v]] = await pool.query('SELECT stav, rezervace_id FROM poukazy WHERE id = ?', [p.id]);
  assert.deepEqual({ ...v }, { stav: 'zaplaceny', rezervace_id: null });
  const [[r]] = await pool.query('SELECT sleva_hal, k_uhrade_hal FROM rezervace WHERE id = ?', [id]);
  assert.deepEqual({ ...r }, { sleva_hal: 0, k_uhrade_hal: 470000 });

  const znovu = await web.post('/api/prihlasky', prihlaska(termin.id, {
    poukaz_kod: p.kod, email: 'znovu@example.invalid',
  }));
  assert.equal(znovu.status, 201);
});

async function stornovanaSPoukazem(poukaz) {
  const termin = await vypisTermin(tandem.id, 3);
  await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod: poukaz.kod }));
  const [[{ id }]] = await pool.query('SELECT id FROM rezervace');
  await admin.post(`/api/admin/rezervace/${id}/storno`, { duvod: 'nemoc', poslat_email: false });
  return { id, termin };
}
const uhrada = async (id) => {
  const [[r]] = await pool.query('SELECT stav, sleva_hal, k_uhrade_hal FROM rezervace WHERE id = ?', [id]);
  return { ...r };
};

test('oživená přihláška si vezme svůj poukaz zpátky, i podruhé a naráz', async () => {
  const p = await prodej();
  const { id } = await stornovanaSPoukazem(p);

  const odpovedi = await Promise.all([1, 2].map(() =>
    admin.post(`/api/admin/rezervace/${id}/stav`, { stav: 'nova' })));
  assert.deepEqual(odpovedi.map((o) => o.status), [200, 200]);
  assert.deepEqual(await uhrada(id), { stav: 'nova', sleva_hal: 470000, k_uhrade_hal: 0 });
  assert.equal((await pohyby(p.id)).filter((h) => h.typ === 'uplatneni').length, 2);

  await admin.del(`/api/admin/rezervace/${id}`);
  assert.equal((await uhrada(id)).k_uhrade_hal, 470000);
  const obnoveni = await admin.post(`/api/admin/rezervace/${id}/obnovit`, {});
  assert.match(obnoveni.data.zprava, /znovu uplatněný/);
  assert.equal((await uhrada(id)).k_uhrade_hal, 0);
  const [polozky] = await pool.query('SELECT celkem_hal FROM rezervace_polozky WHERE rezervace_id = ?', [id]);
  assert.equal(polozky.reduce((a, b) => a + b.celkem_hal, 0), 0);
});

test('poukaz použitý jinde se oživené přihlášce nevrátí', async () => {
  const p = await prodej();
  const { id, termin } = await stornovanaSPoukazem(p);
  await web.post('/api/prihlasky', prihlaska(termin.id, { poukaz_kod: p.kod, email: 'jiny@example.invalid' }));
  const { status, data } = await admin.post(`/api/admin/rezervace/${id}/stav`, { stav: 'nova' });
  assert.equal(status, 200);
  assert.match(data.zprava_poukaz, /už použít nejde/);
  assert.deepEqual(await uhrada(id), { stav: 'nova', sleva_hal: 0, k_uhrade_hal: 470000 });
});

test('prošlý poukaz se oživené přihlášce nevrátí', async () => {
  const p = await prodej();
  const { id } = await stornovanaSPoukazem(p);
  await pool.query('UPDATE poukazy SET platnost_do = ? WHERE id = ?', [zaDni(-2), p.id]);
  await admin.post(`/api/admin/rezervace/${id}/stav`, { stav: 'nova' });
  assert.equal((await uhrada(id)).k_uhrade_hal, 470000);
});

test('smazaná stornovaná přihláška se obnoví bez poukazu', async () => {
  const p = await prodej();
  const { id } = await stornovanaSPoukazem(p);
  await admin.del(`/api/admin/rezervace/${id}`);
  await admin.post(`/api/admin/rezervace/${id}/obnovit`, {});
  const [[v]] = await pool.query('SELECT stav FROM poukazy WHERE id = ?', [p.id]);
  assert.equal(v.stav, 'zaplaceny');
});

// ---------------------------------------------------------------------- web

test('stránky nákupu ukazují nabídku a bez termínu nabídnou poptávku', async () => {
  const cti = async (cesta) => (await fetch(server.url + cesta)).text();
  const poukaz = await cti(`/darkovy-poukaz?na=${kurz.slug}`);
  assert.match(poukaz, new RegExp(`value="${kurz.slug}"[^>]*checked`));
  assert.match(await cti('/tandem'), /data-poptavka/);

  const termin = await vypisTermin(tandem.id);
  const html = await cti(`/tandem?termin=${termin.id}`);
  assert.match(html, /data-prihlaska/);
  assert.ok(html.includes(kamera.slug));
});

test('detail kurzu vede nejdřív ke koupi, až potom k dotazu nebo k přihlášce', async () => {
  const tlacitka = async () => {
    const html = await (await fetch(`${server.url}/kurz/${kurz.slug}`)).text();
    return [...html.match(/<aside class="panel panel--sticky">[\s\S]*?<\/aside>/)[0]
      .matchAll(/href="([^"]+)">([^<]+)</g)].map((m) => [m[1], m[2]]);
  };
  const koupe = [`/darkovy-poukaz?na=${kurz.slug}`, 'Koupit kurz'];
  assert.deepEqual(await tlacitka(), [koupe, ['#poptavka', 'Nejdřív se zeptat']]);

  await vypisTermin(kurz.id);
  assert.deepEqual(await tlacitka(), [koupe, ['#prihlaska', 'Přihlásit se']]);
});

test('tandemy a jejich termíny jsou ve veřejné nabídce', async () => {
  await vypisTermin(tandem.id);
  assert.equal((await web.get('/api/produkty?typ=tandem')).data.celkem, 2);
  assert.equal((await web.get('/api/terminy?typ=tandem')).data.data.length, 1);
  assert.equal((await web.get('/api/produkty?typ=poukaz')).data.celkem, 0);
});

test('anonymizace smaže i jméno a vzkaz z poukazu', async () => {
  const p = await prodej({ pro_koho: 'Babička', vzkaz: 'Všechno nejlepší' });
  await admin.post(`/api/admin/zakaznici/${p.zakaznik_id}/anonymizovat`, {});
  const [[v]] = await pool.query('SELECT pro_koho, vzkaz, cena_hal FROM poukazy WHERE id = ?', [p.id]);
  assert.deepEqual({ ...v }, { pro_koho: null, vzkaz: null, cena_hal: 470000 });
});

test('úvod ukáže tři nejbližší volné dny a držiteli voucheru se kód ptá jako první', async () => {
  const uvod = async () => (await (await fetch(`${server.url}/`)).text());
  assert.doesNotMatch(await uvod(), /Nejbližší volné dny/);
  const bezTerminu = await (await fetch(`${server.url}/tandem?poukaz=1`)).text();
  assert.match(bezTerminu, /napiš i kód svého voucheru/);
  assert.doesNotMatch(bezTerminu, /kup poukaz/);

  for (let i = 0; i < 4; i += 1) await vypisTermin(tandem.id, 6, { datum: zaDni(40 + i) });
  const html = await uvod();
  assert.match(html, /Nejbližší volné dny/);
  assert.equal(html.match(/href="\/tandem\?termin=\d+"/g).length, 3);

  const svoucherem = await (await fetch(`${server.url}/tandem?poukaz=1`)).text();
  assert.equal(svoucherem.match(/name="poukaz_kod"/g).length, 1);
  assert.ok(svoucherem.indexOf('name="poukaz_kod"') < svoucherem.indexOf('name="termin_id"'));
  const bezVoucheru = await (await fetch(`${server.url}/tandem`)).text();
  assert.ok(bezVoucheru.indexOf('name="poukaz_kod"') > bezVoucheru.indexOf('name="termin_id"'));
});
