// Převod ze starého webu. Jména, kontakty i kódy jsou vymyšlené.

import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  pripravDatabazi, vycistiData, spustServer, vytvorKlienta, vytvorUzivatele, testovaciHeslo,
} from './pomocnik.js';

const { sestavPrevod, posunData, nahradOsobniUdaje, SLUZBY, ESHOP } = await import('../scripts/prevod-stareho-webu.js');
const { nahrajPrevod, schemaPrevodu, overProstredi } = await import('../src/prevod-stareho-webu.js');

const KE_DNI = '2030-03-10';
let pool;
let server;
let admin;

const stary = (zmeny = {}) => ({
  id: 1, typ: '2', kod: '1111-2222-33A-444', program: 1, seskoku: 1, popis: 'Slevomat + handy 7/30',
  poznamka: null, produkt: null, schvaleny: 1, plati_do: '2030-12-31', ma_termin: 0, termin_id: null,
  rezervovano: null, termin_datum: null, termin_text: null, jmeno: null, prijmeni: null, telefon: null,
  email: null, kupujici_jmeno: null, kupujici_telefon: null, kupujici_email: null, ...zmeny,
});
const rezervovany = (zmeny = {}) => stary({
  id: 2, kod: '5555-6666-77A-888', ma_termin: 1, termin_id: 70, termin_datum: '2030-05-02',
  rezervovano: '2030-03-01', jmeno: 'Eva', prijmeni: 'Zkušební', telefon: '+420 000 000 001',
  email: 'Eva@example.invalid', ...zmeny,
});
const den = (zmeny = {}) => ({ id: 70, program: 1, datum: '2030-05-02', kapacita: 20, blokovano: 1, ...zmeny });
const soubor = (vouchery = [stary(), rezervovany()], terminy = [den()]) => {
  const { vynechane, ...data } = sestavPrevod({ vouchery, terminy, keDni: KE_DNI });
  return schemaPrevodu.parse({ ke_dni: KE_DNI, zkouska: false, smyslene: false, ...data });
};
const pocet = async (tabulka) => (await pool.query(`SELECT COUNT(*) AS n FROM ${tabulka}`))[0][0].n;
const stavTabulek = async () => {
  const stav = {};
  for (const t of ['vouchery', 'voucher_importy', 'voucher_pohyby', 'terminy', 'rezervace', 'zakaznici', 'emaily', 'prevod_stareho_webu']) {
    stav[t] = await pocet(t);
  }
  return stav;
};

before(async () => {
  await pripravDatabazi();
  pool = (await import('../src/db.js')).default;
  server = await spustServer();
});
after(async () => { await server.zavri(); await pool.end(); });

beforeEach(async () => {
  await vycistiData(pool);
  await pool.query("DELETE FROM voucher_prodejci WHERE nazev <> 'Slevomat'");
  const { vynulujLimity } = await import('../src/auth/limit.js');
  await vynulujLimity();
  await pool.query('INSERT INTO produkty (typ, slug, nazev, cena_hal, aktivni) VALUES ?', [
    SLUZBY.map((slug) => [/tandem/.test(slug) ? 'tandem' : 'kurz', slug, `Služba ${slug}`, 590000, 1]),
  ]);
  const heslo = testovaciHeslo();
  await vytvorUzivatele(pool, { email: 'admin@example.invalid', role: 'admin', heslo });
  admin = vytvorKlienta(server.url);
  await admin.get('/api/admin/ja');
  await admin.post('/api/admin/prihlaseni', { email: 'admin@example.invalid', heslo });
});

// ------------------------------------------------------------------ pravidla

test('převádí se jen platné a rezervované vouchery, nejasné jdou k ruční kontrole', () => {
  const v = sestavPrevod({
    keDni: KE_DNI,
    terminy: [den(), den({ id: 71, program: 86 })],
    vouchery: [
      stary(), rezervovany(),
      stary({ id: 3, kod: 'POUZITY', ma_termin: 1, termin_datum: '2029-05-01' }),
      stary({ id: 4, kod: 'PROSLY', plati_do: '2030-03-09' }),
      stary({ id: 5, kod: 'NEZAPLACENY', schvaleny: 0 }),
      rezervovany({ id: 6, kod: 'NACIZITERMIN', termin_id: 71 }),
      stary({ id: 7, kod: 'DVA-KRAT' }), stary({ id: 8, kod: 'DVAKRAT' }),
      stary({ id: 9, kod: 'HELITOUR1', program: 30 }),
    ],
  });
  assert.deepEqual(v.vouchery.map((x) => x.stare_id), [1, 2]);
  assert.deepEqual(v.vynechane.map((x) => x.stare_id), [71, 5, 6, 7, 8, 9]);
  assert.equal(v.terminy[0].kapacita, 19);
});

test('prodejce a služba se poznají z popisu a z objednávky', () => {
  const prevod = (zmeny) => {
    const [v] = sestavPrevod({ vouchery: [stary(zmeny)], terminy: [], keDni: KE_DNI }).vouchery;
    return [v.prodejce, v.prodavajici, v.slug];
  };
  assert.deepEqual(prevod({}), ['Slevomat', 'helitour', 'tandem-s-handy-kamerou']);
  assert.deepEqual(prevod({ popis: 'Slevomat 7/30', program: 4 }), ['Slevomat', 'helitour', 'vycvik-s-1-seskokem']);
  assert.deepEqual(prevod({ popis: 'adrop exterka' }), ['Adrop', 'spolek', 'tandem-s-kamerou-a-foto']);
  assert.deepEqual(prevod({ popis: 'Ráj zážitků + ext + handy' }), ['Ráj zážitků', 'spolek', 'tandem-s-handy-a-externi-kamerou']);
  assert.deepEqual(prevod({ typ: '1', popis: null, program: 4, produkt: 'Parašutistický výcvik se 2 seskoky' }),
    [ESHOP, 'spolek', 'vycvik-se-2-seskoky']);
});

test('u poukazu z e-shopu bez jména je kontakt na kupujícího a je to poznat', () => {
  const [v] = sestavPrevod({ terminy: [], keDni: KE_DNI, vouchery: [stary({
    typ: '1', popis: null, poznamka: 'A &amp; B', kupujici_jmeno: 'Jan Kupující', kupujici_email: 'KUPEC@example.invalid', kupujici_telefon: '123',
  })] }).vouchery;
  assert.equal(v.jmeno, 'Jan Kupující');
  assert.equal(v.email, 'kupec@example.invalid');
  assert.equal(v.poznamka, 'A & B; kontakt je na kupujícího');
});

test('smyšlený soubor neobsahuje nic skutečného', () => {
  const data = soubor([stary({ poznamka: 'citlivé' }), rezervovany()]);
  const v = nahradOsobniUdaje(data);
  const text = JSON.stringify(v);
  for (const udaj of ['Eva', 'eva@', 'citlivé', '1111222233A444', '5555666677A888', 'Slevomat + handy']) {
    assert.ok(!text.includes(udaj), udaj);
  }
  assert.match(v.vouchery[0].kod, /^\d{10}[A-Z]\d{3}$/);
});

test('posun o celé roky po 52 týdnech drží den v týdnu', () => {
  const { terminy } = posunData({ terminy: [{ datum: '2026-05-02' }], vouchery: [] }, 364);
  assert.equal(terminy[0].datum, '2027-05-01');
});

test('na test jen smyšlené údaje, do produkce jen skutečné a výslovně', () => {
  const skutecna = { zkouska: false, smyslene: false };
  assert.throws(() => overProstredi(skutecna, 'test'), /smyšlenými/);
  assert.throws(() => overProstredi({ zkouska: true, smyslene: true }, 'produkce', { povolitProdukci: true }), /nesmí/);
  assert.throws(() => overProstredi(skutecna, 'produkce'), /--produkce/);
  overProstredi({ zkouska: true, smyslene: true }, 'test');
  overProstredi(skutecna, 'produkce', { povolitProdukci: true });
});

// ------------------------------------------------------------------- zápis

test('náhled nic nezapíše, zápis založí všechno a druhý běh nic nepřidá', async () => {
  const pred = await stavTabulek();
  const nahled = await nahrajPrevod(soubor(), { zapis: false });
  assert.deepEqual(await stavTabulek(), pred);

  const zapsano = await nahrajPrevod(soubor(), { zapis: true });
  assert.deepEqual(zapsano, nahled);
  assert.equal(zapsano.vouchery.zalozeno, 2);
  assert.equal(zapsano.rezervace.zalozeno, 1);
  const po = await stavTabulek();
  assert.equal(po.emaily, 0);

  const znovu = await nahrajPrevod(soubor(), { zapis: true });
  assert.deepEqual(znovu.vouchery, { zalozeno: 0, uz_v_systemu: 0, uz_prevedeno: 2 });
  assert.equal(znovu.terminy.uz_prevedeno, 1);
  assert.deepEqual(await stavTabulek(), po);
});

test('rezervace drží místo, nic nedluží a nevydává se za ni souhlas', async () => {
  await nahrajPrevod(soubor(), { zapis: true });
  const [[r]] = await pool.query(
    `SELECT r.*, t.obsazeno_mist, t.kapacita_mist, z.gdpr_souhlas_at, z.email
       FROM rezervace r JOIN terminy t ON t.id = r.termin_id JOIN zakaznici z ON z.id = r.zakaznik_id`);
  assert.equal(r.stav, 'potvrzena');
  assert.equal(r.k_uhrade_hal, 0);
  assert.equal(r.sleva_hal, r.cena_hal);
  assert.equal(r.obsazeno_mist, 1);
  assert.equal(r.kapacita_mist, 19);
  assert.equal(r.gdpr_souhlas_at, null);
  assert.equal(r.souhlas_vop_at, null);
  assert.ok(!r.interni_poznamka.includes('5555666677A888'));
  const { status, data } = await admin.get(`/api/admin/rezervace/${r.id}`);
  assert.equal(status, 200);
  assert.equal(data.k_uhrade_hal, 0);
});

test('převedený voucher jde uplatnit jen jednou, rezervovaný už je uplatněný', async () => {
  await nahrajPrevod(soubor(), { zapis: true });
  const [vouchery] = await pool.query('SELECT id, stav FROM vouchery ORDER BY id');
  assert.deepEqual(vouchery.map((v) => v.stav), ['neuplatneny', 'uplatneny']);
  assert.equal((await admin.post(`/api/admin/vouchery/${vouchery[0].id}/uplatnit`, {})).status, 200);
  assert.equal((await admin.post(`/api/admin/vouchery/${vouchery[0].id}/uplatnit`, {})).status, 409);
  assert.equal((await admin.post(`/api/admin/vouchery/${vouchery[1].id}/uplatnit`, {})).status, 409);
});

test('dva souběžné běhy založí všechno jen jednou', async () => {
  const vysledky = await Promise.allSettled([
    nahrajPrevod(soubor(), { zapis: true }), nahrajPrevod(soubor(), { zapis: true }),
  ]);
  assert.ok(vysledky.some((v) => v.status === 'fulfilled'));
  assert.equal(await pocet('vouchery'), 2);
  assert.equal(await pocet('rezervace'), 1);
  assert.equal(await pocet('terminy'), 1);
});

test('chyba uprostřed nenechá v databázi nic', async () => {
  const pred = await stavTabulek();
  const data = soubor();
  data.vouchery[1].termin_stare_id = 999;
  await assert.rejects(nahrajPrevod(data, { zapis: true }), /termín/);
  assert.deepEqual(await stavTabulek(), pred);

  await pool.query("UPDATE produkty SET smazano_at = NOW() WHERE slug = 'tandem-s-handy-kamerou'");
  await assert.rejects(nahrajPrevod(soubor(), { zapis: true }), /chybí služby/);
  assert.deepEqual(await stavTabulek(), pred);
});

test('termín a kód, které už v systému jsou, se nezdvojí ani nepřepíšou', async () => {
  const [[tandem]] = await pool.query("SELECT id FROM produkty WHERE slug = 'tandemovy-seskok'");
  await pool.query("INSERT INTO terminy (produkt_id, datum, kapacita_mist) VALUES (?, '2030-05-02', 8)", [tandem.id]);
  const [[slevomat]] = await pool.query("SELECT id FROM voucher_prodejci WHERE nazev = 'Slevomat'");
  const { status } = await admin.post('/api/admin/vouchery/import', {
    prodejce_id: slevomat.id, produkt_id: tandem.id, nazev_souboru: 'x.csv', obsah: '"1111222233A444"',
  });
  assert.equal(status, 201);

  const v = await nahrajPrevod(soubor(), { zapis: true });
  assert.equal(v.terminy.sparovano, 1);
  assert.equal(v.vouchery.uz_v_systemu, 1);
  assert.equal(await pocet('terminy'), 1);
  assert.equal(await pocet('vouchery'), 2);
});

test('výcvik se najde i pod starším slugem, který má test', async () => {
  await pool.query("UPDATE produkty SET slug = 'skok-dolu' WHERE slug = 'vycvik-s-1-seskokem'");
  const v = await nahrajPrevod(soubor([stary({ program: 4 })], []), { zapis: true });
  assert.equal(v.vouchery.zalozeno, 1);
  const [[voucher]] = await pool.query(
    'SELECT p.slug FROM vouchery v JOIN produkty p ON p.id = v.produkt_id');
  assert.equal(voucher.slug, 'skok-dolu');
});

test('vadný soubor neprojde schématem', () => {
  const data = soubor();
  assert.equal(schemaPrevodu.safeParse({ ...data, vouchery: [{ ...data.vouchery[0], kod: 'a b' }] }).success, false);
  assert.equal(schemaPrevodu.safeParse({ ...data, terminy: [{ ...data.terminy[0], datum: '2. 5. 2030' }] }).success, false);
});
