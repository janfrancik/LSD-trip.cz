// src/priplatky.js
//
// Příplatek k tandemu podle hmotnosti účastníka. Hranice i částky jsou
// v nastavení, stejné pro všechny varianty tandemu. Dárkový poukaz ho nekryje.

import { nactiNastaveni } from './nastaveni.js';
import { koruny } from './castka.js';

export async function nactiSazbyPriplatku() {
  const n = await nactiNastaveni();
  return {
    odKg: n['tandem.priplatek_od_kg'],
    odHal: n['tandem.priplatek_od_kc'] * 100,
    nadKg: n['tandem.priplatek_nad_kg'],
    nadHal: n['tandem.priplatek_nad_kc'] * 100,
  };
}

export function priplatekZaVahu(vahaKg, sazby) {
  if (!vahaKg) return 0;
  if (vahaKg > sazby.nadKg) return sazby.nadHal;
  return vahaKg >= sazby.odKg ? sazby.odHal : 0;
}

/** Řádky do rozpisu přihlášky: kolik lidí spadá do kterého pásma. */
export function polozkyPriplatku(ucastnici, sazby) {
  const pasma = [
    { nazev: `Příplatek za hmotnost od ${sazby.odKg} kg`, cenaHal: sazby.odHal,
      patri: (kg) => kg >= sazby.odKg && kg <= sazby.nadKg },
    { nazev: `Příplatek za hmotnost nad ${sazby.nadKg} kg`, cenaHal: sazby.nadHal,
      patri: (kg) => kg > sazby.nadKg },
  ];
  return pasma
    .map(({ nazev, cenaHal, patri }) => ({
      nazev, cenaHal, mnozstvi: ucastnici.filter((u) => u.vaha_kg && patri(u.vaha_kg)).length,
    }))
    .filter((p) => p.mnozstvi > 0 && p.cenaHal > 0);
}

export function vetaOPriplatku(sazby) {
  const casti = [];
  if (sazby.odHal > 0) casti.push(`od ${sazby.odKg} kg ${koruny(sazby.odHal)}`);
  if (sazby.nadHal > 0) casti.push(`nad ${sazby.nadKg} kg ${koruny(sazby.nadHal)}`);
  return casti.length ? `Podle hmotnosti se k tandemu připlácí: ${casti.join(', ')}.` : '';
}

/**
 * Srovná příplatek s hmotnostmi, které provoz právě uložil. Rozdíl se zapíše
 * novým řádkem, původní se nemění. Beze změny hmotností se nepřepočítává nic,
 * aby novější sazby nezměnily cenu staré přihlášky.
 *
 * Volá se v transakci, dřív než se přepíšou účastníci.
 */
export async function prepocitejPriplatek(spojeni, rezervaceId, noviUcastnici, sazby) {
  const [[rezervace]] = await spojeni.query(
    `SELECT r.stav, p.typ FROM rezervace r JOIN produkty p ON p.id = r.produkt_id
      WHERE r.id = ? FOR UPDATE`,
    [rezervaceId]
  );
  if (rezervace.typ !== 'tandem' || rezervace.stav === 'storno') return;

  const [puvodni] = await spojeni.query(
    'SELECT vaha_kg FROM rezervace_ucastnici WHERE rezervace_id = ?', [rezervaceId]
  );
  const otisk = (lide) => lide.map((u) => u.vaha_kg ?? 0).sort((a, b) => a - b).join();
  if (otisk(puvodni) === otisk(noviUcastnici)) return;

  const ma = noviUcastnici.reduce((soucet, u) => soucet + priplatekZaVahu(u.vaha_kg, sazby), 0);
  const [[{ rozdil }]] = await spojeni.query(
    `SELECT CAST(? - COALESCE(SUM(celkem_hal), 0) AS SIGNED) AS rozdil
       FROM rezervace_polozky WHERE rezervace_id = ? AND typ = 'priplatek'`,
    [ma, rezervaceId]
  );
  if (Number(rozdil) === 0) return;

  await spojeni.query(
    `INSERT INTO rezervace_polozky
       (rezervace_id, typ, nazev_snapshot, mnozstvi, cena_jed_hal, dph_procento, celkem_hal)
     SELECT rezervace_id, 'priplatek', 'Změna příplatku za hmotnost', 1, ?, dph_procento, ?
       FROM rezervace_polozky WHERE rezervace_id = ? AND typ = 'produkt' LIMIT 1`,
    [rozdil, rozdil, rezervaceId]
  );
  const [zmena] = await spojeni.query(
    `UPDATE rezervace SET cena_hal = cena_hal + ?, k_uhrade_hal = k_uhrade_hal + ? WHERE id = ?`,
    [rozdil, rozdil, rezervaceId]
  );
  if (zmena.affectedRows !== 1) throw new Error(`Příplatek se nezapsal k přihlášce ${rezervaceId}.`);
}
