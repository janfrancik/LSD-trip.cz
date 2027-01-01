// Společné texty kurzů, upozornění na chybějící fotky a texty stránky s poukazem.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

const SPOLECNE = '/api/admin/stranky/kurzy-spolecne';
const POUKAZ = '/api/admin/stranky/poukaz';
const FOTKA_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

async function zalozKurz(klient, zmeny = {}) {
  const { status, data } = await klient.post('/api/admin/produkty', {
    typ: 'kurz', nazev: 'Základní výcvik', perex: 'Krátký popis kurzu.', cena_hal: 490000, min_vek: 15, aktivni: true, ...zmeny,
  });
  assert.equal(status, 201);
  return { ...data, api: `/api/admin/stranky/kurz-${data.id}`, web: `/kurz/${data.slug}` };
}

const html = async (cesta) => (await fetch(server.url + cesta)).text();
const podleTypu = (obsah, typ) => obsah.sekce.find((s) => s.typ === typ);
const texty = (upozorneni) => upozorneni.map((u) => u.text).join('\n');

async function uprav(klient, adresa, zmena) {
  const { data } = await klient.get(adresa);
  zmena(data.obsah);
  return klient.put(`${adresa}/koncept`, { revize: data.revize, obsah: data.obsah });
}

async function zverejni(klient, adresa) {
  const { data } = await klient.get(adresa);
  return klient.post(`${adresa}/zverejnit`, { revize: data.revize });
}

async function nahrajFotku(klient, alt) {
  const { data } = await klient.post('/api/admin/soubory', { obsah: `data:image/png;base64,${FOTKA_PNG}`, alt });
  return data.id;
}

test('společný text se změní u všech kurzů kromě toho s vlastním zněním', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const vlastni = await zalozKurz(klient, { nazev: 'Druhý kurz', min_vek: 18 });
  await uprav(klient, vlastni.api, (o) => { podleTypu(o, 'kurz_terminy').data.bez_text = 'Zavolej nám.'; });
  await zverejni(klient, vlastni.api);

  assert.equal((await uprav(klient, SPOLECNE, (o) => {
    podleTypu(o, 'spolecne_terminy').data.bez_text = 'Termíny vypíšeme na jaře. Skáčeš od {nejnižší věk} let.';
    podleTypu(o, 'spolecne_prihlaseni').data.tlacitko_dotaz = 'Chci na kurz';
  })).status, 200);
  assert.doesNotMatch(await html(kurz.web), /Chci na kurz/);
  assert.equal((await zverejni(klient, SPOLECNE)).status, 200);

  const prvni = await html(kurz.web);
  assert.match(prvni, /Termíny vypíšeme na jaře\. Skáčeš od 15 let\./);
  assert.match(prvni, />Chci na kurz</);
  const druhy = await html(vlastni.web);
  assert.match(druhy, /Zavolej nám\./);
  assert.doesNotMatch(druhy, /na jaře/);
  assert.match(druhy, />Chci na kurz</);

  await uprav(klient, vlastni.api, (o) => { podleTypu(o, 'kurz_terminy').data.bez_text = ''; });
  await zverejni(klient, vlastni.api);
  assert.match(await html(vlastni.web), /Skáčeš od 18 let\./);
});

test('editor kurzu ukáže společný text místo prázdného pole', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const { data } = await klient.get(kurz.api);
  assert.equal(podleTypu(data.obsah, 'kurz_prihlaseni').data.tlacitko_koupit, '');
  assert.equal(data.typy.kurz_prihlaseni.pole.tlacitko_koupit.zastupny, 'Koupit kurz');
});

test('společné texty: náhled na kurzu, prázdné povinné pole se nezveřejní', async () => {
  const klient = await prihlas();
  assert.match((await klient.get('/admin/nahled/kurzy-spolecne')).data, /až bude v Nabídce aspoň jeden kurz/);

  await zalozKurz(klient);
  await uprav(klient, SPOLECNE, (o) => { podleTypu(o, 'spolecne_prihlaseni').data.tlacitko_dotaz = 'Jen v náhledu'; });
  assert.match((await klient.get('/admin/nahled/kurzy-spolecne')).data, />Jen v náhledu</);

  await uprav(klient, SPOLECNE, (o) => { podleTypu(o, 'spolecne_prihlaseni').data.tlacitko_dotaz = ''; });
  const odmitnuti = await zverejni(klient, SPOLECNE);
  assert.equal(odmitnuti.status, 400);
  assert.ok(odmitnuti.data.detaily['sekce.prihlaseni.tlacitko_dotaz']);
  assert.equal((await uprav(klient, SPOLECNE, (o) => o.sekce.pop())).status, 400);
});

test('kurz bez fotky a fotka bez popisu se hlásí, zveřejnit jde', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  for (const [adresa, hlaska] of [
    [kurz.api, /Kurz nemá žádnou fotku/], ['/api/admin/stranky/kurzy', /„Základní výcvik“ je bez fotky/],
  ]) {
    const { upozorneni } = (await klient.get(adresa)).data;
    assert.equal(upozorneni.length, 1);
    assert.match(upozorneni[0].text, hlaska);
    assert.equal(upozorneni[0].kurz_id, kurz.id);
  }

  await klient.put(`/api/admin/produkty/${kurz.id}/fotky`, { fotky: [await nahrajFotku(klient, '')] });
  assert.match(texty((await klient.get(kurz.api)).data.upozorneni), /Fotka kurzu v Nabídce nemá popis/);

  const koncept = await uprav(klient, kurz.api, (o) => o.sekce.splice(1, 0, {
    id: 'nova', typ: 'text', skryta: false, data: { nadpis: '', text: 'Text', velikost: 'bezna' },
  }));
  assert.match(texty(koncept.data.upozorneni), /nemá popis/);
  assert.equal((await zverejni(klient, kurz.api)).status, 200);
});

test('kurz s popsanou fotkou je bez upozornění', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  await klient.put(`/api/admin/produkty/${kurz.id}/fotky`, { fotky: [await nahrajFotku(klient, 'Výcvik na letišti')] });
  const { data } = await klient.get('/api/admin/stranky');
  for (const klic of [`kurz-${kurz.id}`, 'kurzy', 'tandem', 'poukaz', 'kurzy-spolecne']) {
    assert.deepEqual(data.data.find((s) => s.klic === klic).upozorneni, [], klic);
  }
});

test('fotka bez popisu v konceptu se hlásí u své sekce, ve skryté ne', async () => {
  const klient = await prihlas();
  const adresa = '/api/admin/stranky/tandem';
  const fotka = await nahrajFotku(klient, '');
  const sFotkou = (skryta) => (o) => {
    o.sekce = o.sekce.filter((s) => s.id !== 'nova');
    o.sekce.splice(1, 0, {
      id: 'nova', typ: 'fotky', skryta, data: { nadpis: '', fotky: [{ fotka: { soubor_id: fotka, alt: '' } }] },
    });
  };
  const videt = await uprav(klient, adresa, sFotkou(false));
  assert.deepEqual(videt.data.upozorneni, [{ text: 'Sekce „Fotky“: fotka nemá popis.', sekce: 'nova' }]);
  assert.deepEqual((await uprav(klient, adresa, sFotkou(true))).data.upozorneni, []);

  const bezUvodni = await uprav(klient, adresa, (o) => { podleTypu(o, 'uvod').data.fotka = null; });
  assert.match(texty(bezUvodni.data.upozorneni), /Nahoře na stránce chybí fotka/);
});

test('texty stránky s poukazem se mění ve Stránkách, v Nastavení už nejsou', async () => {
  const klient = await prihlas();
  await klient.patch('/api/admin/nastaveni', { 'web.poukaz_uvod': 'Náš vlastní úvod.' });
  assert.match(await html('/darkovy-poukaz'), /<p class="lead">Náš vlastní úvod\.<\/p>/);
  assert.doesNotMatch(JSON.stringify((await klient.get('/api/admin/nastaveni')).data), /poukaz_uvod/);

  await zalozKurz(klient, { prodej_poukazu: true });
  await uprav(klient, POUKAZ, (o) => {
    podleTypu(o, 'poukaz_uvod').data.nadpis = 'Daruj <zážitek>';
    podleTypu(o, 'poukaz_bez_nabidky').data.text = 'Poukazy chystáme.';
  });
  assert.doesNotMatch(await html('/darkovy-poukaz'), /Daruj/);
  assert.equal((await zverejni(klient, POUKAZ)).status, 200);
  assert.match(await html('/darkovy-poukaz'), /Daruj &lt;zážitek&gt;<\/h1>/);
  assert.match((await klient.get('/admin/nahled/poukaz?podoba=bez-nabidky')).data, /Poukazy chystáme\./);
});

test('společné texty ani poukaz nemění provoz', async () => {
  const provoz = await prihlas('provoz');
  for (const adresa of [SPOLECNE, POUKAZ]) {
    assert.equal((await provoz.get(adresa)).status, 403, adresa);
    assert.equal((await provoz.put(`${adresa}/koncept`, { revize: 0, obsah: {} })).status, 403, adresa);
    assert.equal((await provoz.post(`${adresa}/zverejnit`, { revize: 0 })).status, 403, adresa);
  }
});
