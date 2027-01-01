// Heslo zadané správcem: komu jde zadat a že bez jeho změny nejde nic dalšího.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

let server;
let pool;
let hesloSpravce;
let spravce;
let idSpravce;

before(async () => {
  await pripravDatabazi();
  pool = (await import('../src/db.js')).default;
  server = await spustServer();
});

after(async () => {
  await server.zavri();
  await pool.end();
});

async function prihlas(email, heslo) {
  const klient = vytvorKlienta(server.url);
  await klient.get('/api/admin/ja');
  const odpoved = await klient.post('/api/admin/prihlaseni', { email, heslo });
  return { klient, odpoved };
}

beforeEach(async () => {
  await vycistiData(pool);
  const { vynulujLimity } = await import('../src/auth/limit.js');
  await vynulujLimity();
  hesloSpravce = testovaciHeslo();
  idSpravce = await vytvorUzivatele(pool, { email: 'sef@example.invalid', heslo: hesloSpravce });
  spravce = (await prihlas('sef@example.invalid', hesloSpravce)).klient;
});

const novy = { email: 'novy@example.invalid', jmeno: 'Nový člověk', role: 'provoz' };

test('účet se zadaným heslem se založí bez pozvánky a heslo není v odpovědi ani v auditu', async () => {
  const heslo = testovaciHeslo();
  const odpoved = await spravce.post('/api/admin/uzivatele', { ...novy, heslo });
  assert.equal(odpoved.status, 201);
  assert.equal(odpoved.data.zmenit_heslo, 1);
  assert.equal(odpoved.data.odkaz_na_heslo, undefined);
  assert.ok(!JSON.stringify(odpoved.data).includes(heslo));

  const [[{ emailu }]] = await pool.query('SELECT COUNT(*) AS emailu FROM emaily');
  assert.equal(emailu, 0);
  const [audit] = await pool.query('SELECT * FROM audit_log');
  assert.ok(audit.some((a) => a.akce === 'heslo_zadano'));
  assert.ok(!JSON.stringify(audit).includes(heslo));
});

test('bez zadaného hesla chodí pozvánka jako dřív', async () => {
  const odpoved = await spravce.post('/api/admin/uzivatele', novy);
  assert.equal(odpoved.status, 201);
  assert.equal(odpoved.data.ma_heslo, 0);
  assert.equal(odpoved.data.zmenit_heslo, 0);
  const [[{ odkazu }]] = await pool.query('SELECT COUNT(*) AS odkazu FROM reset_hesla');
  assert.equal(odkazu, 1);
});

test('dokud si člověk heslo nezmění, nedostane se k ničemu jinému', async () => {
  const heslo = testovaciHeslo();
  await spravce.post('/api/admin/uzivatele', { ...novy, role: 'admin', heslo });
  const { klient, odpoved } = await prihlas(novy.email, heslo);
  assert.equal(odpoved.status, 200);
  assert.equal(odpoved.data.zmenit_heslo, true);
  assert.equal((await klient.get('/api/admin/ja')).data.zmenit_heslo, true);

  for (const cesta of ['/poptavky', '/uzivatele', '/dashboard', '/nastaveni', '/rezervace']) {
    assert.equal((await klient.get('/api/admin' + cesta)).status, 403, cesta);
  }
  assert.equal((await klient.post('/api/admin/2fa/zapnout')).status, 403);
  assert.equal(
    (await klient.post(`/api/admin/uzivatele/${idSpravce}/heslo`, { heslo: testovaciHeslo() })).status,
    403
  );

  const stejne = await klient.post('/api/admin/zmena-hesla', { stare: heslo, nove: heslo });
  assert.equal(stejne.status, 400);
  assert.equal((await klient.get('/api/admin/poptavky')).status, 403);

  const vlastni = testovaciHeslo();
  assert.equal(
    (await klient.post('/api/admin/zmena-hesla', { stare: heslo, nove: vlastni })).status,
    200
  );
  assert.equal((await klient.get('/api/admin/ja')).data.zmenit_heslo, false);
  assert.equal((await klient.get('/api/admin/poptavky')).status, 200);

  assert.equal((await prihlas(novy.email, heslo)).odpoved.status, 400);
  assert.equal((await prihlas(novy.email, vlastni)).odpoved.data.zmenit_heslo, false);
});

test('zadání hesla odhlásí zařízení, odemkne účet a zneplatní starý odkaz', async () => {
  const puvodni = testovaciHeslo();
  const id = await vytvorUzivatele(pool, { ...novy, heslo: puvodni });
  const { klient } = await prihlas(novy.email, puvodni);
  const reset = await spravce.post(`/api/admin/uzivatele/${id}/reset-hesla`);
  const token = reset.data.odkaz_na_heslo?.split('/').pop();
  assert.ok(token, 'odkaz na heslo se nenašel');
  await pool.query('UPDATE uzivatele SET zamceno_do = DATE_ADD(NOW(), INTERVAL 15 MINUTE) WHERE id = ?', [id]);

  const zadane = testovaciHeslo();
  assert.equal(
    (await spravce.post(`/api/admin/uzivatele/${id}/heslo`, { heslo: `  ${zadane} ` })).status,
    200
  );

  assert.equal((await klient.get('/api/admin/poptavky')).status, 401);
  assert.equal(
    (await klient.post(`/api/admin/reset-hesla/${token}`, { heslo: testovaciHeslo() })).status,
    400
  );
  assert.equal((await prihlas(novy.email, puvodni)).odpoved.status, 400);
  assert.equal((await prihlas(novy.email, zadane)).odpoved.data.zmenit_heslo, true);
});

test('vlastní heslo z odkazu povinnou změnu zruší', async () => {
  const id = await vytvorUzivatele(pool, { ...novy, heslo: testovaciHeslo() });
  await spravce.post(`/api/admin/uzivatele/${id}/heslo`, { heslo: testovaciHeslo() });
  const { posliOdkazNaHeslo } = await import('../src/api/admin/auth.js');
  const { token } = await posliOdkazNaHeslo({ id, ...novy }, 'reset');
  const vlastni = testovaciHeslo();
  assert.equal((await spravce.post(`/api/admin/reset-hesla/${token}`, { heslo: vlastni })).status, 200);
  assert.equal((await prihlas(novy.email, vlastni)).odpoved.data.zmenit_heslo, false);
});

test('heslo nejde zadat bez práva, sobě, smazanému, vypnutému ani krátké', async () => {
  const heslo = testovaciHeslo();
  const id = await vytvorUzivatele(pool, { ...novy, heslo });
  const provoz = (await prihlas(novy.email, heslo)).klient;
  const zadej = (klient, komu, h = testovaciHeslo()) =>
    klient.post(`/api/admin/uzivatele/${komu}/heslo`, { heslo: h });

  assert.equal((await zadej(vytvorKlienta(server.url), id)).status, 403); // chybí CSRF
  assert.equal((await zadej(provoz, idSpravce)).status, 403);
  assert.equal((await zadej(spravce, idSpravce)).status, 400);
  assert.equal((await zadej(spravce, id, 'kratke')).status, 400);
  assert.equal((await zadej(spravce, id, ' kratke     ')).status, 400);
  assert.equal((await zadej(spravce, id, 'x'.repeat(201))).status, 400);
  assert.equal((await spravce.post(`/api/admin/uzivatele/${id}/heslo`)).status, 400);
  assert.equal((await zadej(spravce, 999999)).status, 404);

  await pool.query('UPDATE uzivatele SET aktivni = 0 WHERE id = ?', [id]);
  assert.equal((await zadej(spravce, id)).status, 404);
  await pool.query('UPDATE uzivatele SET aktivni = 1, smazano_at = NOW() WHERE id = ?', [id]);
  assert.equal((await zadej(spravce, id)).status, 404);

  const [[u]] = await pool.query('SELECT zmenit_heslo FROM uzivatele WHERE id = ?', [id]);
  assert.equal(u.zmenit_heslo, 0);
});
