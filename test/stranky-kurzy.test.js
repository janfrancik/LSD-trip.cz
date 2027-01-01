// Editor stránek kurzů: přehled i každý kurz si správce skládá sám a změna
// adresy nerozbije staré odkazy.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

const PREHLED = '/api/admin/stranky/kurzy';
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
    typ: 'kurz', nazev: 'Základní výcvik', stitek: 'Pro začátečníky', perex: 'Krátký popis kurzu.',
    popis: 'Podrobný popis kurzu.', co_je_v_cene: 'Teorie a výstroj.', cena_hal: 490000, min_vek: 15,
    max_vaha_kg: 95, aktivni: true, ...zmeny,
  });
  assert.equal(status, 201);
  return { ...data, api: `/api/admin/stranky/kurz-${data.id}`, web: `/kurz/${data.slug}` };
}

const nacti = (cesta) => fetch(server.url + cesta, { redirect: 'manual' });
const html = async (cesta) => (await nacti(cesta)).text();
const podleTypu = (obsah, typ) => obsah.sekce.find((s) => s.typ === typ);
const textova = (id, text) => ({ id, typ: 'text', skryta: false, data: { nadpis: '', text, velikost: 'bezna' } });

async function uprav(klient, adresa, zmena) {
  const { data } = await klient.get(adresa);
  zmena(data.obsah);
  return klient.put(`${adresa}/koncept`, { revize: data.revize, obsah: data.obsah });
}

async function zverejni(klient, adresa) {
  const { data } = await klient.get(adresa);
  return klient.post(`${adresa}/zverejnit`, { revize: data.revize });
}

async function pridejTermin(klient, kurz) {
  const datum = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const { status } = await klient.post('/api/admin/terminy', { produkt_id: kurz.id, datum, kapacita_mist: 6 });
  assert.equal(status, 201);
}

test('seznam nabízí přehled i každý kurz, smazaný ne', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const skryty = await zalozKurz(klient, { nazev: 'Chystaný kurz', aktivni: false });
  const smazany = await zalozKurz(klient, { nazev: 'Zrušený kurz' });
  await klient.del(`/api/admin/produkty/${smazany.id}`);

  const { data } = await klient.get('/api/admin/stranky');
  const klice = data.data.map((s) => s.klic);
  assert.ok(klice.includes('kurzy'));
  assert.ok(klice.includes(`kurz-${kurz.id}`));
  assert.equal(data.data.find((s) => s.klic === `kurz-${skryty.id}`).kurz.aktivni, false);
  assert.ok(!klice.includes(`kurz-${smazany.id}`));
  for (const klic of [`kurz-${smazany.id}`, 'kurz-999999', 'kurz-0', 'kurz-1x', 'kurz-']) {
    assert.equal((await klient.get(`/api/admin/stranky/${klic}`)).status, 404, klic);
  }
});

test('vlastní sekce kurzu jde na web až po zveřejnění a jen k tomu kurzu', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const druhy = await zalozKurz(klient, { nazev: 'Druhý kurz' });

  assert.equal((await uprav(klient, kurz.api, (o) => {
    o.sekce.splice(2, 0, textova('ubytovani', 'Ubytování zařídíme.'));
    podleTypu(o, 'kurz_uvod').data.podtitul = 'Od {nejnižší věk} let';
    podleTypu(o, 'kurz_prihlaseni').data.tlacitko_koupit = 'Chci kurz';
  })).status, 200);
  assert.doesNotMatch(await html(kurz.web), /Ubytování zařídíme/);
  assert.match((await klient.get(`/admin/nahled/kurz-${kurz.id}`)).data, /Ubytování zařídíme/);

  assert.equal((await zverejni(klient, kurz.api)).status, 200);
  const stranka = await html(kurz.web);
  assert.match(stranka, /Ubytování zařídíme/);
  assert.match(stranka, /Od 15 let<\/p>/);
  assert.match(stranka, />Chci kurz</);
  assert.match(stranka, /<h1 class="hero__title">Základní výcvik<\/h1>/);
  assert.match(stranka, /Pro začátečníky/);
  assert.doesNotMatch(await html(druhy.web), /Ubytování zařídíme/);
});

test('název, cena a limity se po zveřejnění stránky dál berou z Nabídky', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  await uprav(klient, kurz.api, (o) => o.sekce.splice(1, 0, textova('nova', 'Nová část.')));
  await zverejni(klient, kurz.api);

  await klient.patch(`/api/admin/produkty/${kurz.id}`, { nazev: 'Přejmenovaný kurz', cena_hal: 550000, max_vaha_kg: 100 });
  const stranka = await html(kurz.web);
  assert.match(stranka, /<title>Přejmenovaný kurz — LSD<\/title>/);
  assert.match(stranka, /5\s500\sKč/);
  assert.match(stranka, /Hmotnost do 100 kg/);
});

test('texty podle toho, jestli je vypsaný termín', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  await uprav(klient, kurz.api, (o) => {
    Object.assign(podleTypu(o, 'kurz_terminy').data, { bez_text: 'Zavolej nám.', text: 'Místo ti podržíme.' });
  });
  await zverejni(klient, kurz.api);
  assert.match(await html(kurz.web), /Zavolej nám\./);

  await pridejTermin(klient, kurz);
  const sTerminem = await html(kurz.web);
  assert.match(sTerminem, /Místo ti podržíme\./);
  assert.match(sTerminem, /id="prihlaska"/);
  assert.doesNotMatch(sTerminem, /Zavolej nám\./);
  const bez = (await klient.get(`/admin/nahled/kurz-${kurz.id}?podoba=bez-terminu`)).data;
  assert.match(bez, /Zavolej nám\./);
});

test('cena a přihláška jsou vždycky na konci a nejdou skrýt ani smazat', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const zkousky = {
    'chybí přihláška': (o) => o.sekce.pop(),
    'sekce za přihláškou': (o) => o.sekce.push(textova('za', 'x')),
    'chybí úvod': (o) => o.sekce.shift(),
    'dvakrát termíny': (o) => o.sekce.splice(1, 0, { ...podleTypu(o, 'kurz_terminy'), id: 'dvakrat' }),
    'sekce tandemu': (o) => o.sekce.splice(1, 0, { id: 'x', typ: 'cenik', skryta: false, data: {} }),
  };
  for (const [nazev, zmena] of Object.entries(zkousky)) {
    assert.equal((await uprav(klient, kurz.api, zmena)).status, 400, nazev);
  }
  await uprav(klient, kurz.api, (o) => { podleTypu(o, 'kurz_prihlaseni').skryta = true; });
  const { data } = await klient.get(kurz.api);
  assert.equal(podleTypu(data.obsah, 'kurz_prihlaseni').skryta, false);
});

test('skrytý kurz má náhled pro správce, na webu dál není', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient, { nazev: 'Tajný kurz', aktivni: false });
  await uprav(klient, kurz.api, (o) => o.sekce.splice(1, 0, textova('nova', 'Připravujeme.')));
  assert.equal((await zverejni(klient, kurz.api)).status, 200);
  assert.match((await klient.get(`/admin/nahled/kurz-${kurz.id}`)).data, /Tajný kurz/);
  assert.equal((await nacti(kurz.web)).status, 404);
  assert.equal((await nacti(`/admin/nahled/kurz-${kurz.id}`)).status, 302);
});

test('přehled kurzů: úvod se mění, karty zůstávají z Nabídky', async () => {
  const klient = await prihlas();
  await klient.patch('/api/admin/nastaveni', { 'web.kurzy_nadpis': 'Náš nadpis kurzů' });
  assert.match(await html('/kurzy'), /<h1 class="display">Náš nadpis kurzů<\/h1>/);
  assert.match(await html('/kurzy'), /Kurzy právě chystáme/);
  assert.doesNotMatch(JSON.stringify((await klient.get('/api/admin/nastaveni')).data), /kurzy_(nadpis|uvod)/);

  await zalozKurz(klient);
  await uprav(klient, PREHLED, (o) => {
    podleTypu(o, 'kurzy_uvod').data.nadtitulek = 'Nauč se skákat';
    o.sekce.push(textova('dole', 'Poradíme s výběrem.'));
  });
  assert.equal((await zverejni(klient, PREHLED)).status, 200);
  const stranka = await html('/kurzy');
  assert.match(stranka, /Nauč se skákat/);
  assert.match(stranka, /<h2 class="card__title">Základní výcvik<\/h2>/);
  assert.match(stranka, /Poradíme s výběrem/);
  assert.match((await klient.get('/admin/nahled/kurzy?podoba=bez-kurzu')).data, /Kurzy právě chystáme/);
});

test('fotka ze stránky kurzu nejde smazat a hláška řekne, kde je', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const { data: fotka } = await klient.post('/api/admin/soubory', { obsah: `data:image/png;base64,${FOTKA_PNG}` });
  await uprav(klient, kurz.api, (o) => {
    podleTypu(o, 'kurz_uvod').data.fotka = { soubor_id: fotka.id, alt: 'Výcvik' };
  });
  const odmitnuti = await klient.del(`/api/admin/soubory/${fotka.id}`);
  assert.equal(odmitnuti.status, 409);
  assert.match(odmitnuti.data.chyba, /Základní výcvik/);
});

test('po změně adresy stará přesměruje, obsah zůstane a návrat nezacyklí', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  await uprav(klient, kurz.api, (o) => o.sekce.splice(1, 0, textova('nova', 'Vlastní část.')));
  await zverejni(klient, kurz.api);

  const zmena = await klient.post(`${kurz.api}/adresa`, { slug: 'Výcvik pro Začátečníky' });
  assert.equal(zmena.status, 200);
  assert.equal(zmena.data.adresa, '/kurz/vycvik-pro-zacatecniky');

  const stara = await nacti(`${kurz.web}?zdroj=letak`);
  assert.equal(stara.status, 301);
  assert.equal(stara.headers.get('location'), '/kurz/vycvik-pro-zacatecniky?zdroj=letak');
  assert.equal(stara.headers.get('cache-control'), 'no-cache');
  assert.match(await html('/kurz/vycvik-pro-zacatecniky'), /Vlastní část\./);
  assert.match(await html(`/darkovy-poukaz?na=${kurz.slug}`), /value="vycvik-pro-zacatecniky"[^>]*checked/);

  await klient.post(`${kurz.api}/adresa`, { slug: 'treti' });
  assert.equal((await nacti(kurz.web)).headers.get('location'), '/kurz/treti', 'rovnou na dnešní adresu');

  assert.equal((await klient.post(`${kurz.api}/adresa`, { slug: kurz.slug })).status, 200);
  assert.equal((await nacti(kurz.web)).status, 200);
  assert.equal((await nacti('/kurz/treti')).headers.get('location'), kurz.web);

  const [audit] = await pool.query("SELECT popis FROM audit_log WHERE popis LIKE '%adresa na webu'");
  assert.equal(audit.length, 3);
});

test('adresa jiného kurzu se nedá vzít, ani dřívější', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  const druhy = await zalozKurz(klient, { nazev: 'Druhý kurz' });
  await klient.post(`${kurz.api}/adresa`, { slug: 'nova' });

  for (const slug of ['nova', kurz.slug]) {
    assert.equal((await klient.post(`${druhy.api}/adresa`, { slug })).status, 409, slug);
  }
  for (const slug of ['', '!!!', 'x'.repeat(161), null]) {
    assert.equal((await klient.post(`${druhy.api}/adresa`, { slug })).status, 400, String(slug));
  }
  assert.equal((await klient.post(`${PREHLED}/adresa`, { slug: 'jinam' })).status, 404);

  const treti = await zalozKurz(klient);
  assert.equal(treti.slug, `${kurz.slug}-2`, 'nový kurz nesmí zdědit cizí starou adresu');
});

test('dvě souběžné změny na tutéž adresu: uspěje jedna', async () => {
  const klient = await prihlas();
  const kurzy = [await zalozKurz(klient), await zalozKurz(klient, { nazev: 'Druhý kurz' })];
  const odpovedi = await Promise.all(kurzy.map((k) => klient.post(`${k.api}/adresa`, { slug: 'spolecna' })));
  assert.deepEqual(odpovedi.map((o) => o.status).sort(), [200, 409]);
});

test('stará adresa skrytého kurzu ho neprozradí', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  await klient.post(`${kurz.api}/adresa`, { slug: 'nova' });
  await klient.patch(`/api/admin/produkty/${kurz.id}`, { aktivni: false });
  assert.equal((await nacti(kurz.web)).status, 404);
});

test('změna adresy přes kartu kurzu si starou také pamatuje', async () => {
  const klient = await prihlas();
  const kurz = await zalozKurz(klient);
  assert.equal((await klient.patch(`/api/admin/produkty/${kurz.id}`, { slug: 'pres-kartu' })).status, 200);
  assert.equal((await nacti(kurz.web)).headers.get('location'), '/kurz/pres-kartu');
});

test('provoz stránky kurzů ani adresu nemění', async () => {
  const spravce = await prihlas();
  const kurz = await zalozKurz(spravce);
  const provoz = await prihlas('provoz');
  assert.equal((await provoz.get(kurz.api)).status, 403);
  assert.equal((await provoz.put(`${kurz.api}/koncept`, { revize: 0, obsah: {} })).status, 403);
  assert.equal((await provoz.post(`${kurz.api}/zverejnit`, { revize: 0 })).status, 403);
  assert.equal((await provoz.post(`${kurz.api}/adresa`, { slug: 'jinam' })).status, 403);
});
