// Editor stránek: správce mění stránku Tandem sám a na web se nic nedostane,
// dokud to nezveřejní.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

const FOTKA_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TANDEM = '/api/admin/stranky/tandem';
const WEB = '/tandemovy-seskok';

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

async function prihlas(role = 'admin', email = `${role}@example.invalid`) {
  await vytvorUzivatele(pool, { email, role, heslo });
  const klient = vytvorKlienta(server.url);
  await klient.get('/api/admin/ja');
  await klient.post('/api/admin/prihlaseni', { email, heslo });
  return klient;
}

const html = async (cesta) => (await fetch(server.url + cesta)).text();
const sekce = (obsah, id) => obsah.sekce.find((s) => s.id === id);

/** Načte stránku, upraví obsah a uloží koncept. */
async function uprav(klient, zmena, adresa = TANDEM) {
  const { data } = await klient.get(adresa);
  zmena(data.obsah);
  return klient.put(`${adresa}/koncept`, { revize: data.revize, obsah: data.obsah });
}

async function zverejni(klient, adresa = TANDEM) {
  const { data } = await klient.get(adresa);
  return klient.post(`${adresa}/zverejnit`, { revize: data.revize });
}

async function nahrajFotku(klient) {
  const { data } = await klient.post('/api/admin/soubory', {
    obsah: `data:image/png;base64,${FOTKA_PNG}`, nazev: 'fotka.png',
  });
  return data.id;
}

async function pridejTandem() {
  await pool.query(
    `INSERT INTO produkty (typ, slug, nazev, cena_hal, aktivni, cena_na_dotaz, min_vek, max_vaha_kg, souhlas_zastupce_do_let)
     VALUES ('tandem', 'tandem-zkouska', 'Zkušební tandem', 490000, 1, 0, 9, 105, 18)`
  );
}

test('správce přidá krok, schová ceník a vrátí předchozí podobu', async () => {
  const klient = await prihlas();
  const puvodni = await html(WEB);

  const ulozeni = await uprav(klient, (o) => {
    sekce(o, 'prubeh').data.kroky.push({ nadpis: 'Šestý krok', text: 'Diplom na památku.' });
    sekce(o, 'cenik').skryta = true;
  });
  assert.equal(ulozeni.status, 200);
  assert.equal(ulozeni.data.ma_koncept, true);
  assert.equal(await html(WEB), puvodni, 'koncept nesmí být na webu vidět');

  assert.equal((await zverejni(klient)).status, 200);
  const nova = await html(WEB);
  assert.match(nova, /Šestý krok/);
  assert.match(puvodni, /Varianty a ceny/);
  assert.doesNotMatch(nova, /Varianty a ceny/);

  const { data: stav } = await klient.get(TANDEM);
  const navrat = await klient.post(`${TANDEM}/verze/0/obnovit`, { revize: stav.revize });
  assert.equal(navrat.status, 200);
  assert.match(await html(WEB), /Šestý krok/, 'návrat jde nejdřív do konceptu');
  assert.equal((await zverejni(klient)).status, 200);
  assert.equal(await html(WEB), puvodni);

  const { data: historie } = await klient.get(`${TANDEM}/verze`);
  assert.deepEqual(historie.data.map((v) => v.cislo), [2, 1, 0]);
  const [akce] = await pool.query("SELECT akce FROM audit_log WHERE entita = 'stranka' ORDER BY id");
  assert.deepEqual(akce.map((a) => a.akce), ['stranka_zverejneni', 'stranka_navrat', 'stranka_zverejneni']);
});

test('stránky mění jen správce a nepřihlášený náhled neuvidí', async () => {
  const nahled = (klient) => klient.get('/admin/nahled/tandem');
  for (const role of ['provoz', 'instruktor', 'tester']) {
    const klient = await prihlas(role);
    assert.equal((await klient.get('/api/admin/stranky')).status, 403, role);
    assert.equal((await klient.get(TANDEM)).status, 403, role);
    assert.equal((await klient.put(`${TANDEM}/koncept`, { revize: 0, obsah: {} })).status, 403, role);
    assert.equal((await klient.post(`${TANDEM}/zverejnit`, { revize: 0 })).status, 403, role);
    assert.equal((await klient.post(`${TANDEM}/verze/0/obnovit`, { revize: 0 })).status, 403, role);
    assert.doesNotMatch(String((await nahled(klient)).data), /Náhled:/, role);
  }
  const bezPrihlaseni = await fetch(`${server.url}/admin/nahled/tandem`, { redirect: 'manual' });
  assert.equal(bezPrihlaseni.status, 302);
  assert.equal((await fetch(server.url + TANDEM)).status, 401);
});

test('náhled ukáže koncept, smí do rámu administrace a neukládá se', async () => {
  const klient = await prihlas();
  await uprav(klient, (o) => { sekce(o, 'uvod').data.nadpis = 'Nový nadpis'; });
  const nahled = await klient.get('/admin/nahled/tandem');
  assert.equal(nahled.status, 200);
  assert.match(nahled.data, /Nový nadpis/);
  assert.match(nahled.data, /<title>Náhled: /);
  assert.match(nahled.hlavicky.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.equal(nahled.hlavicky.get('cache-control'), 'no-store');
  assert.doesNotMatch((await klient.get('/admin/nahled/tandem?verze=0')).data, /Nový nadpis/);

  const bezny = await fetch(server.url + WEB);
  assert.match(bezny.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.doesNotMatch(await bezny.text(), /Nový nadpis/);
});

test('souběžná úprava se nepřepíše', async () => {
  const prvni = await prihlas('admin', 'prvni@example.invalid');
  const druhy = await prihlas('admin', 'druhy@example.invalid');
  const { data } = await prvni.get(TANDEM);
  const posli = (klient, nadpis) => {
    const obsah = structuredClone(data.obsah);
    sekce(obsah, 'uvod').data.nadpis = nadpis;
    return klient.put(`${TANDEM}/koncept`, { revize: data.revize, obsah });
  };

  const odpovedi = await Promise.all([posli(prvni, 'Od prvního'), posli(druhy, 'Od druhého')]);
  assert.deepEqual(odpovedi.map((o) => o.status).sort(), [200, 409]);

  const vitez = odpovedi[0].status === 200 ? 'Od prvního' : 'Od druhého';
  const { data: po } = await prvni.get(TANDEM);
  assert.equal(sekce(po.obsah, 'uvod').data.nadpis, vitez);
  assert.equal((await druhy.post(`${TANDEM}/zverejnit`, { revize: data.revize })).status, 409);
});

test('nedodělaný koncept se uloží, ale nezveřejní', async () => {
  const klient = await prihlas();
  const fotka = await nahrajFotku(klient);
  const ulozeni = await uprav(klient, (o) => {
    sekce(o, 'uvod').data.nadpis = '';
    sekce(o, 'uvod').data.fotka = { soubor_id: fotka, alt: '' };
    sekce(o, 'podminky').data.text = 'Od {vymyšlený údaj} let. [Odkaz](javascript:alert(1))';
  });
  assert.equal(ulozeni.status, 200);

  const { status, data } = await zverejni(klient);
  assert.equal(status, 400);
  assert.ok(data.detaily['sekce.uvod.nadpis']);
  assert.ok(Object.keys(data.detaily).some((k) => k.startsWith('sekce.uvod.fotka')));
  assert.ok(data.detaily['sekce.podminky.text']);
  const [[{ pocet }]] = await pool.query('SELECT COUNT(*) AS pocet FROM stranky_verze');
  assert.equal(pocet, 0);
});

test('nesmyslný obsah se neuloží', async () => {
  const klient = await prihlas();
  const zkousky = {
    'chybí úvod': (o) => o.sekce.shift(),
    'úvod není první': (o) => o.sekce.push(o.sekce.shift()),
    'neznámá sekce': (o) => o.sekce.push({ id: 'x', typ: 'html', skryta: false, data: {} }),
    'sekce z jiné stránky': (o) => o.sekce.push({ id: 'x', typ: 'rezervace_dole', skryta: false, data: { text: 'x' } }),
    'dvakrát totéž id': (o) => o.sekce.push(structuredClone(sekce(o, 'podminky'))),
    'moc dlouhý nadpis': (o) => { sekce(o, 'uvod').data.nadpis = 'x'.repeat(5000); },
    'neexistující fotka': (o) => { sekce(o, 'uvod').data.fotka = { soubor_id: 999999, alt: 'Nic' }; },
  };
  for (const [nazev, zmena] of Object.entries(zkousky)) {
    assert.equal((await uprav(klient, zmena)).status, 400, nazev);
  }
  assert.equal((await klient.put(`${TANDEM}/koncept`, { revize: 0 })).status, 400);
  assert.equal((await klient.get('/api/admin/stranky/neexistuje')).status, 404);
  assert.equal((await klient.post(`${TANDEM}/verze/55/obnovit`, { revize: 0 })).status, 404);
});

test('HTML v textu se vypíše jako text, značky textu fungují', async () => {
  const klient = await prihlas();
  await uprav(klient, (o) => {
    sekce(o, 'podminky').data.text = '<img src=x onerror=alert(1)> **tučně** a [kontakt](/kontakt)\n- první\n- druhá';
  });
  assert.equal((await zverejni(klient)).status, 200);
  const stranka = await html(WEB);
  assert.doesNotMatch(stranka, /<img src=x/);
  assert.match(stranka, /&lt;img src=x/);
  assert.match(stranka, /<strong>tučně<\/strong>/);
  assert.match(stranka, /<a href="\/kontakt">kontakt<\/a>/);
  assert.match(stranka, /<li>první<\/li>/);
});

test('limity v textu se berou z Nabídky a věta bez údaje se vynechá', async () => {
  const bez = await html(WEB);
  assert.doesNotMatch(bez, /\{[^}]*věk[^}]*\}/);
  assert.doesNotMatch(bez, /Skákat můžeš od/);

  await pridejTandem();
  const s = await html(WEB);
  assert.match(s, /Pro každého od 9 let/);
  assert.match(s, /do 105 kg/);
});

test('fotka použitá na stránce nejde smazat, po výměně a zahození ano', async () => {
  const klient = await prihlas();
  const fotka = await nahrajFotku(klient);
  await uprav(klient, (o) => { sekce(o, 'uvod').data.fotka = { soubor_id: fotka, alt: 'Zkouška' }; });

  const odmitnuti = await klient.del(`/api/admin/soubory/${fotka}`);
  assert.equal(odmitnuti.status, 409);
  assert.match(odmitnuti.data.chyba, /Tandem/);

  const { data } = await klient.get(TANDEM);
  assert.equal((await klient.post(`${TANDEM}/koncept/zahodit`, { revize: data.revize })).status, 200);
  assert.ok((await klient.del(`/api/admin/soubory/${fotka}`)).status < 300);
});

test('starší verze se vrátí i bez fotky, kterou mezitím někdo smazal', async () => {
  const klient = await prihlas();
  const fotka = await nahrajFotku(klient);
  await uprav(klient, (o) => {
    sekce(o, 'uvod').data.fotka = { soubor_id: fotka, alt: 'Zkouška' };
    sekce(o, 'uvod').data.nadpis = 'S fotkou';
  });
  await zverejni(klient);
  await uprav(klient, (o) => { sekce(o, 'uvod').data.fotka = null; });
  await zverejni(klient);
  assert.ok((await klient.del(`/api/admin/soubory/${fotka}`)).status < 300);

  const { data } = await klient.get(TANDEM);
  const navrat = await klient.post(`${TANDEM}/verze/1/obnovit`, { revize: data.revize });
  assert.equal(navrat.status, 200);
  assert.equal(sekce(navrat.data.obsah, 'uvod').data.fotka, null);
  assert.equal(sekce(navrat.data.obsah, 'uvod').data.nadpis, 'S fotkou');
});

test('fotka odebraná z galerie zůstane, když je na stránce', async () => {
  const klient = await prihlas();
  const fotka = await nahrajFotku(klient);
  const { data: galerie } = await klient.post('/api/admin/galerie', { soubor_id: fotka });
  await uprav(klient, (o) => { sekce(o, 'uvod').data.fotka = { soubor_id: fotka, alt: 'Zkouška' }; });
  await zverejni(klient);
  await klient.del(`/api/admin/galerie/${galerie.data[0].id}`);

  const adresa = (await html(WEB)).match(/\/media\/[\w-]+/)[0];
  assert.equal((await fetch(server.url + adresa)).status, 200);
});

test('texty rezervace se mění, rozvržení stránky ne', async () => {
  const klient = await prihlas();
  const adresa = '/api/admin/stranky/tandem-rezervace';
  const posun = await uprav(klient, (o) => o.sekce.reverse(), adresa);
  assert.equal(posun.status, 400);

  assert.equal((await uprav(klient, (o) => {
    o.sekce.find((s) => s.typ === 'rezervace_bez_terminu').data.nadpis = 'Termíny brzy';
  }, adresa)).status, 200);
  assert.doesNotMatch(await html('/tandem'), /Termíny brzy/);
  assert.equal((await zverejni(klient, adresa)).status, 200);
  const stranka = await html('/tandem');
  assert.match(stranka, /Termíny brzy/);
  assert.match(stranka, /data-poptavka/);
});

test('úvod rezervace z Nastavení zůstává výchozím textem, v Nastavení už není', async () => {
  const klient = await prihlas();
  await klient.patch('/api/admin/nastaveni', { 'web.tandem_uvod': 'Náš vlastní úvod.' });
  const { data } = await klient.get('/api/admin/stranky/tandem-rezervace');
  assert.match(JSON.stringify(data.obsah), /Náš vlastní úvod\./);
  assert.doesNotMatch(JSON.stringify((await klient.get('/api/admin/nastaveni')).data), /tandem_uvod/);
});
