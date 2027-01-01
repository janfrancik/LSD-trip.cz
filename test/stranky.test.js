// Stránky webu vykreslené serverem: obsah z databáze, bublina s dotazem,
// staré adresy a chybová stránka.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

const STRANKY = [
  '/', '/tandemovy-seskok', '/tandem', '/kurzy', '/darkovy-poukaz', '/kalendar',
  '/galerie', '/o-nas', '/caste-dotazy', '/kontakt',
];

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

beforeEach(async () => {
  await vycistiData(pool);
  const { zapomenCache } = await import('../src/nastaveni.js');
  zapomenCache();
  const { vynulujLimity } = await import('../src/auth/limit.js');
  await vynulujLimity();
});

async function prihlas() {
  const heslo = testovaciHeslo();
  const email = 'admin@example.invalid';
  await vytvorUzivatele(pool, { email, heslo });
  const klient = vytvorKlienta(server.url);
  await klient.get('/api/admin/ja');
  await klient.post('/api/admin/prihlaseni', { email, heslo });
  return klient;
}

async function nacti(cesta) {
  const odpoved = await fetch(server.url + cesta);
  return { stav: odpoved.status, html: await odpoved.text() };
}

test('každá stránka z mapy webu existuje, má nadpis a všechny její soubory i odkazy fungují', async () => {
  const { html: mapa } = await nacti('/sitemap.xml');
  const overene = new Set();

  for (const cesta of STRANKY) {
    assert.ok(mapa.includes(`${cesta}</loc>`), `v mapě chybí ${cesta}`);
    const { stav, html } = await nacti(cesta);
    assert.equal(stav, 200, cesta);
    assert.equal(html.match(/<h1[ >]/g)?.length, 1, `${cesta}: právě jeden hlavní nadpis`);
    assert.doesNotMatch(html, /\{\{|undefined|\[object|modra-design|#\//, cesta);
    assert.ok(html.includes(`rel="canonical"`), cesta);

    for (const [, adresa] of html.matchAll(/(?:src|href)="(\/[^"#]*)"/g)) {
      if (overene.has(adresa)) continue;
      overene.add(adresa);
      const odpoved = await fetch(server.url + adresa);
      await odpoved.arrayBuffer();
      assert.equal(odpoved.status, 200, `${cesta} odkazuje na ${adresa}`);
    }
  }
});

test('barevný režim se nastaví před styly a přepínač je přístupný', async () => {
  const { html } = await nacti('/');
  const skript = html.indexOf('/assets/js/rezim.js');
  assert.ok(skript > 0 && skript < html.indexOf('rel="stylesheet"'));
  assert.match(html, /<button class="prepinac" type="button" role="switch" aria-checked="false" aria-label="Noční režim">/);
});

test('neznámá adresa vrátí 404 s cestou zpátky, neznámé API zůstává JSON', async () => {
  const { stav, html } = await nacti('/neexistuje');
  assert.equal(stav, 404);
  assert.match(html, /href="\/">Na úvodní stránku/);

  const api = await fetch(server.url + '/api/neexistuje');
  assert.equal(api.status, 404);
  assert.match(api.headers.get('content-type'), /json/);
});

test('staré adresy za křížkem vedou na nové stránky, kotvy zůstávají', async () => {
  const kod = await readFile(new URL('../public/assets/js/stare-odkazy.js', import.meta.url), 'utf8');
  const kam = (hash) => {
    let cil = null;
    vm.runInNewContext(kod, {
      location: { hash, replace: (adresa) => { cil = adresa; } },
      window: { addEventListener() {} },
    });
    return cil;
  };

  for (const stranka of ['tandem', 'kurzy', 'kalendar', 'galerie', 'onas', 'faq', 'kontakt', 'poukaz', 'booking']) {
    const cil = kam(`#/${stranka}`);
    assert.equal((await nacti(cil)).stav, 200, stranka);
    assert.notEqual(cil, '/', stranka);
  }
  assert.equal(kam('#/termin/12'), '/tandem');
  assert.equal(kam('#/'), '/');
  assert.equal(kam('#/neznama'), '/');
  assert.equal(kam('#/constructor'), '/');
  assert.equal(kam('#prihlaska'), null);
  assert.equal(kam(''), null);
});

test('bublina s dotazem je na každé stránce kromě kontaktu, text i lhůta jdou z nastavení', async () => {
  for (const cesta of STRANKY) {
    const { html } = await nacti(cesta);
    assert.equal(html.includes('class="bublina"'), cesta !== '/kontakt', cesta);
    assert.equal(html.match(/data-dotaz /g)?.length, 1, cesta);
    assert.match(html, /Odpovíme do 24 hodin/, cesta);
  }

  const klient = await prihlas();
  const ulozeno = await klient.patch('/api/admin/nastaveni', { 'web.dotaz_vyzva': 'Zeptejte se <nás>', 'web.odpoved_do_hodin': 48 });
  assert.equal(ulozeno.status, 200);
  const { html } = await nacti('/');
  assert.match(html, /Zeptejte se &lt;nás&gt;/);
  assert.match(html, /Odpovíme do 48 hodin/);
});

test('dotaz z bubliny skončí mezi poptávkami a odpověď slíbí stejnou lhůtu', async () => {
  const odpoved = await fetch(server.url + '/api/poptavky', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jmeno: 'Jana Nová', email: 'jana@example.invalid', zprava: 'Můžu skákat v brýlích?', web: '' }),
  });
  assert.equal(odpoved.status, 201);
  assert.match((await odpoved.json()).zprava, /do 24 hodin/);
  const [[poptavka]] = await pool.query('SELECT zprava FROM poptavky');
  assert.equal(poptavka.zprava, 'Můžu skákat v brýlích?');
});

test('kalendář ukazuje volné i obsazené tandemy a filtr nechá jen volné', async () => {
  const klient = await prihlas();
  const { data: tandem } = await klient.post('/api/admin/produkty', {
    typ: 'tandem', nazev: 'Tandem na zkoušku', cena_hal: 490000, aktivni: true,
  });
  const zaDni = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const { data: volny } = await klient.post('/api/admin/terminy', { produkt_id: tandem.id, datum: zaDni(10), kapacita_mist: 4 });
  const { data: plny } = await klient.post('/api/admin/terminy', { produkt_id: tandem.id, datum: zaDni(20), kapacita_mist: 2 });
  await pool.query('UPDATE terminy SET obsazeno_mist = 2 WHERE id = ?', [plny.id]);

  const { html } = await nacti('/kalendar');
  assert.equal(html.match(/class="table__row"/g).length, 2);
  assert.ok(html.includes(`href="/tandem?termin=${volny.id}"`));
  assert.ok(!html.includes(`href="/tandem?termin=${plny.id}"`));
  assert.deepEqual([...html.matchAll(/class="cell__spots">([^<]+)</g)].map((m) => m[1]), ['volno 4', 'obsazeno']);

  const { html: jenVolne } = await nacti('/kalendar?volne=1');
  assert.equal(jenVolne.match(/class="table__row"/g).length, 1);
  assert.match((await nacti('/tandemovy-seskok')).html, /Tandem na zkoušku/);
});

test('kontakt bere e-mail z nastavení a prázdný neukáže', async () => {
  assert.doesNotMatch((await nacti('/kontakt')).html, /mailto:/);
  const klient = await prihlas();
  await klient.patch('/api/admin/nastaveni', { 'web.email': 'verejny@example.invalid' });
  assert.match((await nacti('/kontakt')).html, /href="mailto:verejny@example\.invalid"/);
});

test('prohlížení fotek má na každé stránce šipky vpřed a vzad i zavření', async () => {
  for (const cesta of ['/', '/galerie']) {
    const html = await (await fetch(server.url + cesta)).text();
    const okno = html.match(/<dialog class="nahled"[\s\S]*?<\/dialog>/)[0];
    assert.match(okno, /data-posun="-1" aria-label="Předchozí fotografie"/);
    assert.match(okno, /data-posun="1" aria-label="Další fotografie"/);
    assert.match(okno, /aria-label="Zavřít fotografie"/);
  }
});

test('výškoměr a dráhy příběhu nejsou na mobilu vypnuté', async () => {
  const html = await (await fetch(`${server.url}/`)).text();
  assert.equal(html.match(/class="kroky__draha"/g).length, 4);
  const css = await readFile(new URL('../public/assets/css/uvod.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.vyskomer\s*\{[^}]*display:\s*none/);
});

test('z úvodu se jde rovnou koupit, rezervovat i na kurz, z tandemu na termín a karty ukazují cenu z nabídky', async () => {
  const klient = await prihlas();
  await klient.post('/api/admin/produkty', { typ: 'tandem', nazev: 'Levnější', cena_hal: 490000, aktivni: true });
  await klient.post('/api/admin/produkty', { typ: 'tandem', nazev: 'Dražší', cena_hal: 780000, aktivni: true });
  const { html: uvod } = await nacti('/');
  assert.match(uvod, /href="\/darkovy-poukaz">Kup seskok/);
  assert.match(uvod, /href="\/tandem\?poukaz=1">Rezervuj si termín/);
  assert.deepEqual([...uvod.match(/class="cesta"[\s\S]*?<\/ol>/)[0].matchAll(/<\/svg>([^<]+)/g)].map((m) => m[1]),
    ['Kup si kurz', 'Prohlídka u leteckého lékaře', 'Rezervace termínu', 'Trénink', 'Seskok', 'Přistání']);
  assert.match(uvod, /href="\/kurzy">Nebo si skoč sám, naučíme tě vše/);
  assert.match(uvod, /karta__cena">od 4\s900\s/);
  const { html: tandem } = await nacti('/tandemovy-seskok');
  const nahore = tandem.indexOf('rychly-nakup');
  assert.ok(nahore > 0 && nahore < tandem.indexOf('Jak to proběhne'));
});

test('menu nahoře má kalendář a zůstává vidět, kontakt je v patičce', async () => {
  const { html } = await nacti('/');
  const horni = html.match(/<nav class="menu"[\s\S]*?<\/nav>/)[0];
  assert.match(horni, /href="\/kalendar">Kalendář/);
  assert.doesNotMatch(horni, /kontakt/);
  assert.match(html.match(/<nav class="paticka__menu"[\s\S]*?<\/nav>/)[0], /href="\/kontakt">Kontakt/);
  const css = await readFile(new URL('../public/assets/css/zaklad.css', import.meta.url), 'utf8');
  assert.match(css, /\.hlavicka \{[^}]*position: sticky/);
});
