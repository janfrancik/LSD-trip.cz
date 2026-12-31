// Vzhled podle denní doby: rezim.js běží v prohlížeči, tady nad náhradním
// dokumentem, úložištěm a hodinami.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const kod = readFileSync(new URL('../public/assets/js/rezim.js', import.meta.url), 'utf8');

function uloziste(ulozeno) {
  const data = new Map(ulozeno ? [['lsd-rezim', ulozeno]] : []);
  return { getItem: (klic) => data.get(klic) ?? null, setItem: (klic, hodnota) => data.set(klic, hodnota) };
}

// Čas je místní: rok, měsíc, den, hodina, minuta.
function otevri(cas, localStorage = uloziste()) {
  const ted = new Date(cas).getTime();
  class Hodiny extends Date {
    constructor(...argumenty) { super(...(argumenty.length ? argumenty : [ted])); }
  }
  const lista = {};
  const window = {};
  const document = { documentElement: { dataset: {} }, querySelector: () => lista };
  vm.runInNewContext(kod, { window, document, localStorage, Date: Hodiny });
  return { ...window.lsdRezim, lista };
}

test('od 7:00 do 20:00 je den, jinak noc', () => {
  for (const [hodiny, rezim] of [
    ['00:00', 'noc'], ['06:59', 'noc'], ['07:00', 'den'], ['12:00', 'den'],
    ['19:59', 'den'], ['20:00', 'noc'], ['23:59', 'noc'],
  ]) {
    assert.equal(otevri(`2026-12-31T${hodiny}`).aktualni(), rezim, hodiny);
  }
  assert.equal(otevri('2026-12-31T21:00').lista.content, '#0A1833');
});

test('ruční volba platí do nejbližší změny a pak se vrátí automatika', () => {
  for (const [prepnuto, volba, jesteplati, uzNe, potom] of [
    ['2026-12-31T10:00', 'noc', '2026-12-31T19:59', '2026-12-31T20:00', 'noc'],
    ['2026-12-31T10:00', 'noc', '2026-12-31T19:59', '2027-01-01T07:00', 'den'],
    ['2026-12-31T21:00', 'den', '2027-01-01T06:59', '2027-01-01T20:00', 'noc'],
    ['2027-01-01T02:00', 'den', '2027-01-01T06:59', '2027-01-01T20:00', 'noc'],
    ['2027-03-27T21:00', 'den', '2027-03-28T06:59', '2027-03-28T20:00', 'noc'],
    ['2027-10-30T21:00', 'den', '2027-10-31T06:59', '2027-10-31T20:00', 'noc'],
  ]) {
    const pamet = uloziste();
    otevri(prepnuto, pamet).uloz(volba);
    assert.equal(otevri(jesteplati, pamet).aktualni(), volba, `${prepnuto} → ${jesteplati}`);
    assert.equal(otevri(uzNe, pamet).aktualni(), potom, `${prepnuto} → ${uzNe}`);
  }
});

test('stará trvalá volba, nesmysl ani zakázané úložiště automatiku nerozbijí', () => {
  const zakazane = { getItem() { throw new Error('zakázáno'); }, setItem() { throw new Error('zakázáno'); } };
  for (const pamet of [uloziste('noc'), uloziste('den'), uloziste('noc:'), uloziste('x:9999999999999'), zakazane]) {
    assert.equal(otevri('2026-12-31T12:00', pamet).aktualni(), 'den');
    assert.equal(otevri('2026-12-31T22:00', pamet).aktualni(), 'noc');
  }
  assert.doesNotThrow(() => otevri('2026-12-31T12:00', zakazane).uloz('noc'));
});
