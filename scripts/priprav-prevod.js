// scripts/priprav-prevod.js
//
// Krok 1 převodu ze starého webu: ze zálohy vybere platné vouchery, budoucí
// termíny a rezervace a uloží je do souboru pro scripts/nahraj-prevod.js.
//
// Použití:
//   node scripts/priprav-prevod.js <zaloha.sql.gz> <složka výsledku> [--zkouska] [--smyslene]
//
// --zkouska   dovolí starou zálohu a posune data do budoucna
// --smyslene  nahradí jména, kontakty, poznámky a kódy smyšlenými (jen takový
//             soubor smí na test)

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sOtevrenouZalohou, denZalohy, overStari, mimoRepozitar, doCsv } from './stara-zaloha.js';
import { sestavPrevod, posunData, nahradOsobniUdaje } from './prevod-stareho-webu.js';

const TYDNU_V_ROCE = 52;
const DNI_POSUNU = TYDNU_V_ROCE * 7;

const DOTAZ_VOUCHERY = `
  SELECT JSON_OBJECT(
    'id', o.id, 'typ', o.type, 'kod', o.code, 'program', o.program, 'seskoku', o.jumps,
    'popis', o.description, 'poznamka', o.note, 'produkt', i.p_n,
    'schvaleny', o.approval = 1, 'plati_do', o.active_to,
    'ma_termin', o.term IS NOT NULL, 'termin_id', o.term, 'rezervovano', DATE(o.term_date),
    'termin_datum', c.date_order, 'termin_text', c.date,
    'jmeno', o.first_name, 'prijmeni', o.surname, 'telefon', o.phone, 'email', o.email,
    'kupujici_jmeno', e.invoice_fullname, 'kupujici_telefon', e.telephone, 'kupujici_email', e.email)
  FROM callendar_order o
  LEFT JOIN callendar c ON c.id = o.term
  LEFT JOIN eshop_order_items i ON i.id = o.order_item_id
  LEFT JOIN eshop_order e ON e.id = i.order_id
  WHERE o.code IS NOT NULL
  ORDER BY o.id`;
const dotazTerminy = (keDni) => `
  SELECT JSON_OBJECT('id', id, 'program', program, 'datum', date_order,
    'kapacita', \`count\`, 'blokovano', blocked)
  FROM callendar WHERE date_order >= '${keDni}' AND active = '1' ORDER BY id`;

const pocetPodle = (radky, klic) =>
  radky.reduce((s, r) => ({ ...s, [r[klic]]: (s[r[klic]] ?? 0) + 1 }), {});

async function run() {
  const prepinace = process.argv.slice(2).filter((a) => a.startsWith('--'));
  const [zaloha, slozka] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!slozka || prepinace.some((p) => !['--zkouska', '--smyslene'].includes(p))) {
    throw new Error('Použití: node scripts/priprav-prevod.js <zaloha.sql.gz> <složka výsledku> [--zkouska] [--smyslene]');
  }
  const zkouska = prepinace.includes('--zkouska');
  const smyslene = prepinace.includes('--smyslene');
  const cil = mimoRepozitar(slozka);
  const keDni = await denZalohy(zaloha);
  const stari = overStari(keDni, { zkouska });

  const zdroj = await sOtevrenouZalohou(zaloha, async (dotaz) => ({
    vouchery: await dotaz(DOTAZ_VOUCHERY), terminy: await dotaz(dotazTerminy(keDni)),
  }));
  const { vynechane, ...vybrane } = sestavPrevod({ ...zdroj, keDni });
  const posunDni = zkouska ? Math.ceil(Math.max(stari, 0) / DNI_POSUNU) * DNI_POSUNU : 0;
  const posunute = posunData(vybrane, posunDni);
  const vysledek = smyslene ? nahradOsobniUdaje(posunute) : posunute;

  await mkdir(cil, { recursive: true, mode: 0o700 });
  await writeFile(path.join(cil, 'prevod.json'),
    JSON.stringify({ ke_dni: keDni, zkouska, smyslene, ...vysledek }), { mode: 0o600 });
  await writeFile(path.join(cil, 'vynechane.csv'),
    doCsv(['co', 'stare_id', 'kod', 'duvod'], vynechane), { mode: 0o600 });

  const rezervace = vysledek.vouchery.filter((v) => v.termin_stare_id);
  console.log(`Stav ke dni zálohy ${keDni}${posunDni ? `, data posunutá o ${posunDni} dní` : ''}`
    + `${smyslene ? ', osobní údaje a kódy smyšlené' : ', SKUTEČNÉ osobní údaje'}`);
  console.log(`Ve starém webu: voucherů ${zdroj.vouchery.length}, termínů ode dne zálohy ${zdroj.terminy.length}`);
  console.log(`K převodu: termínů ${vysledek.terminy.length}, voucherů ${vysledek.vouchery.length}, z toho s rezervací ${rezervace.length}`);
  console.log('Vouchery podle prodejce:', pocetPodle(vysledek.vouchery, 'prodejce'));
  console.log('Vouchery podle služby:', pocetPodle(vysledek.vouchery, 'slug'));
  console.log(`S kontaktem: ${vysledek.vouchery.filter((v) => v.telefon || v.email).length}`);
  console.log(`Vynecháno k ruční kontrole (${vynechane.length}):`, pocetPodle(vynechane, 'duvod'));
  console.log(`Soubory: ${cil}`);
}

run().catch((chyba) => {
  console.error(chyba.message);
  process.exit(1);
});
