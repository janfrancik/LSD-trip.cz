// Porovnání kódů od prodejce se starým webem. Kódy jsou vymyšlené.

import test from 'node:test';
import assert from 'node:assert/strict';
import './pomocnik.js';

const { porovnej, stavVoucheru, pocty } = await import('../scripts/porovnani-voucheru.js');

const KE_DNI = '2027-03-10';
const radek = (zmeny = {}) => ({
  kod: '1111-2222-33A-444', program: 4, prodejce: 'Slevomat', schvaleny: true,
  plati_do: '2027-12-31', ma_termin: false, termin_datum: null, termin_text: null, ...zmeny,
});
const stav = (zmeny) => stavVoucheru(radek(zmeny), KE_DNI).stav;
const srovnej = (kody, stare, historie = []) =>
  porovnej({ kody, stare, zHistorie: new Set(historie), keDni: KE_DNI });

test('voucher bez termínu je volný do konce platnosti včetně', () => {
  assert.equal(stav(), 'volny');
  assert.equal(stav({ plati_do: KE_DNI }), 'volny');
  assert.equal(stav({ plati_do: '2027-03-09' }), 'prosly');
});

test('termín v minulosti je použití, i když platnost ještě běží', () => {
  assert.equal(stav({ ma_termin: true, termin_datum: '2027-03-09' }), 'pouzity');
  assert.equal(stav({ ma_termin: true, termin_datum: KE_DNI }), 'rezervovany');
  assert.equal(stav({ ma_termin: true, termin_datum: '2027-06-01', plati_do: '2027-01-01' }), 'rezervovany');
});

test('termín bez data se rozhodne podle roku v textu, jinak zůstane nejasný', () => {
  assert.equal(stav({ ma_termin: true, termin_text: '3. - 4. 9. 2026' }), 'pouzity');
  assert.equal(stav({ ma_termin: true, termin_text: '3. - 4. 9. 2027' }), 'nejasny');
  assert.equal(stav({ ma_termin: true, termin_text: 'dle domluvy' }), 'nejasny');
});

test('neschválený voucher a voucher bez platnosti se nevydávají za volné', () => {
  assert.equal(stav({ schvaleny: false }), 'nejasny');
  assert.equal(stav({ plati_do: null }), 'nejasny');
});

test('kód se najde bez ohledu na pomlčky a neznámý se nepočítá za volný', () => {
  const v = srovnej(['1111222233A444', '9999222233A444'], [radek()]);
  assert.deepEqual(v.zeSouboru.map((r) => r.stav), ['volny', 'neznamy']);
  assert.equal(v.shodnych, 1);
  assert.deepEqual(v.neznameDruhy, []);
  assert.equal(pocty(v.zeSouboru).volny, 1);
});

test('smazaný kód z historie a kód uložený dvakrát jsou nejasné', () => {
  const v = srovnej(['1111222233A444', 'SMAZANY123'], [radek(), radek({ kod: '11112222-33A444' })], ['SMAZANY123']);
  assert.deepEqual(v.zeSouboru.map((r) => r.stav), ['nejasny', 'nejasny']);
});

test('jiný tvar kódů v souboru se ohlásí', () => {
  const v = srovnej(['ABCDE12345'], [radek()]);
  assert.equal(v.shodnych, 0);
  assert.deepEqual(v.neznameDruhy, ['10 znaků']);
});

test('živé vouchery, které v souboru chybí, se vypíšou k převodu', () => {
  const v = srovnej([], [
    radek({ kod: 'VOLNY1' }), radek({ kod: 'REZERV1', ma_termin: true, termin_datum: '2027-05-01' }),
    radek({ kod: 'PROSLY1', plati_do: '2026-01-01' }), radek({ kod: 'POUZITY1', ma_termin: true, termin_datum: '2026-05-01' }),
    radek({ kod: 'NEJASNY1', schvaleny: false, plati_do: '2026-01-01' }),
  ]);
  assert.deepEqual(v.jenVeStarem.map((r) => r.kod), ['VOLNY1', 'REZERV1']);
});
