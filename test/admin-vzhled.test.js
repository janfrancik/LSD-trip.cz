// Administrace má barvy webu opsané, ne naimportované (viz začátek admin.css).
// Tyhle testy hlídají, že se nerozešly a že žádná obrazovka nesahá po barvě,
// která už neexistuje - prohlížeč by ji mlčky vynechal.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const verejne = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const nacti = (...cesta) => readFileSync(path.join(verejne, ...cesta), 'utf8');

const web = nacti('assets', 'css', 'zaklad.css');
const admin = nacti('admin', 'assets', 'css', 'admin.css');
const slozkaJs = path.join(verejne, 'admin', 'assets', 'js');
const moduly = readdirSync(slozkaJs, { recursive: true }).filter((jmeno) => jmeno.endsWith('.js'));

function barvy(css, zacatekBloku) {
  const od = css.indexOf(zacatekBloku);
  assert.notEqual(od, -1, `v CSS chybí blok ${zacatekBloku}`);
  const blok = css.slice(od, css.indexOf('}', od));
  return new Map([...blok.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((nalez) => [nalez[1], nalez[2]]));
}

for (const [rezim, zacatek] of [['den', ':root {'], ['noc', ':root[data-rezim="noc"] {']]) {
  test(`společné barvy (${rezim}) jsou na webu i v administraci stejné`, () => {
    const naWebu = barvy(web, zacatek);
    const spolecne = [...barvy(admin, zacatek)].filter(([jmeno]) => naWebu.has(jmeno));
    assert.ok(spolecne.length > 10, 'společné barvy se nenašly');
    for (const [jmeno, hodnota] of spolecne) assert.equal(hodnota, naWebu.get(jmeno), jmeno);
  });
}

test('každá použitá proměnná je v admin.css založená', () => {
  const zalozene = new Set([...admin.matchAll(/(--[\w-]+):/g)].map((nalez) => nalez[1]));
  const zdroje = [['admin.css', admin], ...moduly.map((jmeno) => [jmeno, readFileSync(path.join(slozkaJs, jmeno), 'utf8')])];
  for (const [soubor, obsah] of zdroje) {
    for (const [, jmeno] of obsah.matchAll(/var\((--[\w-]+)/g)) {
      assert.ok(zalozene.has(jmeno), `${soubor} používá neznámou proměnnou ${jmeno}`);
    }
  }
});

test('každá položka menu má nakreslenou ikonu', () => {
  const ikony = readFileSync(path.join(slozkaJs, 'ikony.js'), 'utf8');
  const kostra = readFileSync(path.join(slozkaJs, 'admin.js'), 'utf8');
  const pouzite = [...kostra.matchAll(/ikona(?:: |\()'(\w+)'/g)].map((nalez) => nalez[1]);
  assert.ok(pouzite.length > 12, 'ikony v menu se nenašly');
  for (const nazev of pouzite) assert.match(ikony, new RegExp(`^  ${nazev}: '`, 'm'), nazev);
});

// .seznam se na širokém displeji schová ve prospěch tabulky. Bez ní zůstala
// obrazovka prázdná: tak zmizely šablony e-mailů, místa i poptávky na přehledu.
test('seznam, který se na počítači schovává, má vedle sebe tabulku', () => {
  for (const jmeno of moduly) {
    const obsah = readFileSync(path.join(slozkaJs, jmeno), 'utf8');
    const pocet = (trida) => obsah.split(`class="${trida}"`).length - 1;
    assert.equal(pocet('seznam'), pocet('tabulka'), `${jmeno}: použij .seznam-karty`);
  }
});

test('každá akce a entita z auditu má český název', () => {
  const src = path.join(verejne, '..', 'src');
  const nazvy = nacti('admin', 'assets', 'js', 'popis-akce.js');
  const zdroje = readdirSync(src, { recursive: true }).filter((jmeno) => jmeno.endsWith('.js'))
    .map((jmeno) => readFileSync(path.join(src, jmeno), 'utf8')).join('\n');
  const maNazev = (klic) => new RegExp(`^  '?${klic}'?: '`, 'm').test(nazvy);

  for (const [, klic] of zdroje.matchAll(/\bakce: '(\w+)'/g)) {
    assert.ok(maNazev(klic), `akce ${klic} nemá název v popis-akce.js`);
  }
  // Entita je vidět jen u obecných akcí ("úprava termínu"), ostatní mají celý název.
  for (const [, klic] of zdroje.matchAll(/akce: '(?:vytvoreni|zmena|smazani|obnoveni)', entita: '(\w+)'/g)) {
    assert.ok(maNazev(klic), `entita ${klic} nemá název v popis-akce.js`);
  }
});

test('e-maily mají denní barvy webu', async () => {
  const { obalka, tlacitko } = await import('../src/email/sablona.js');
  const html = obalka({ titulek: 'Zkouška', obsahHtml: tlacitko('Dál', 'https://example.invalid') });
  const webove = nacti('assets', 'css', 'zaklad.css').toLowerCase();
  for (const [barva] of html.matchAll(/#[0-9a-f]{6}/gi)) {
    if (barva === '#ffffff') continue;
    assert.ok(webove.includes(barva.toLowerCase()), `${barva} není v zaklad.css`);
  }
});
