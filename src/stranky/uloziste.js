// src/stranky/uloziste.js
//
// Koncept, zveřejnění a historie upravovaných stránek.

import pool from '../db.js';
import { datumCas } from '../cas.js';
import { chybaKonflikt, chybaNenalezeno, chybaSpatnyVstup } from '../chyby.js';
import { zajistiNahled } from '../soubory.js';
import { najdiStranku, overStranku } from './katalog.js';
import { vychoziObsah } from './vychozi.js';
import { zkontrolujObsah, fotkyObsahu, bezSmazanychFotek } from './kontrola.js';

// Původní podoba z kódu nemá řádek v databázi, v historii má číslo 0.
export const PUVODNI_VERZE = 0;
const KONCEPT = 0;

const SQL_STRANKA = `
  SELECT s.*, v.cislo AS verze_cislo, v.obsah AS verze_obsah, v.created_at AS zverejneno_at,
         z.jmeno AS zverejnil, k.jmeno AS koncept_upravil
    FROM stranky s
    LEFT JOIN stranky_verze v ON v.id = s.zverejnena_verze_id
    LEFT JOIN uzivatele z ON z.id = v.zverejnil_id
    LEFT JOIN uzivatele k ON k.id = s.koncept_upravil_id
   WHERE s.klic = ?`;

async function nactiRadek(klic, spojeni = pool) {
  const [[radek]] = await spojeni.query(SQL_STRANKA, [klic]);
  return radek ?? null;
}

/** To, co má být na webu. `kurz` ušetří další načítání, když ho volající už má. */
export async function nactiZverejneny(klic, kurz) {
  const radek = await nactiRadek(klic);
  return radek?.verze_obsah ? JSON.parse(radek.verze_obsah) : vychoziObsah(klic, kurz);
}

/** Koncept, a když žádný není, to, co je na webu. */
export async function nactiRozdelany(klic) {
  const radek = await nactiRadek(klic);
  return radek?.koncept ? JSON.parse(radek.koncept) : nactiZverejneny(klic);
}

export async function stavStranky(klic) {
  const radek = await nactiRadek(klic);
  return {
    klic,
    revize: radek?.revize ?? 0,
    ma_koncept: Boolean(radek?.koncept),
    koncept_upravil: radek?.koncept ? radek.koncept_upravil : null,
    koncept_at: radek?.koncept ? radek.koncept_at : null,
    verze: radek?.verze_cislo ?? PUVODNI_VERZE,
    zverejnil: radek?.zverejnil ?? null,
    zverejneno_at: radek?.zverejneno_at ?? null,
  };
}

// --------------------------------------------------------------- zápisy

/**
 * Zápis nad zamčenou stránkou. `revize` je číslo, které měl správce před
 * sebou; když mezitím ukládal někdo jiný, nic se nezapíše.
 */
async function upravStranku({ klic, revize }, prace) {
  const spojeni = await pool.getConnection();
  try {
    await spojeni.query('INSERT IGNORE INTO stranky (klic) VALUES (?)', [klic]);
    await spojeni.beginTransaction();
    const [[radek]] = await spojeni.query('SELECT * FROM stranky WHERE klic = ? FOR UPDATE', [klic]);
    if (radek.revize !== revize) throw await chybaCizihoZapisu(klic, spojeni);
    const vysledek = await prace(spojeni, radek);
    await spojeni.query('UPDATE stranky SET revize = revize + 1 WHERE id = ?', [radek.id]);
    await spojeni.commit();
    return vysledek;
  } catch (chyba) {
    await spojeni.rollback();
    throw chyba;
  } finally {
    spojeni.release();
  }
}

async function chybaCizihoZapisu(klic, spojeni) {
  const s = await nactiRadek(klic, spojeni);
  const [kdo, kdy] = s.koncept ? [s.koncept_upravil, s.koncept_at] : [s.zverejnil, s.zverejneno_at];
  const podpis = [kdo, kdy && datumCas(kdy)].filter(Boolean).join(', ');
  return chybaKonflikt(
    `Stránka se mezitím změnila jinde${podpis ? ` (${podpis})` : ''}. Tvoje poslední úprava se neuložila. Načti novou podobu a doplň ji znovu.`
  );
}

/** Fotky se zamknou, aby je mezi kontrolou a zápisem nikdo nesmazal. */
async function zapisFotky(spojeni, strankaId, verzeId, obsah) {
  const fotky = fotkyObsahu(obsah);
  const ids = [...fotky.keys()];
  const [existujici] = ids.length
    ? await spojeni.query('SELECT id FROM soubory WHERE id IN (?) AND smazano_at IS NULL FOR UPDATE', [ids])
    : [[]];
  const nalezene = new Set(existujici.map((f) => f.id));
  const chybi = ids.filter((id) => !nalezene.has(id));
  if (chybi.length) {
    throw chybaSpatnyVstup('Některá fotka už neexistuje. Nahraj ji prosím znovu.',
      Object.fromEntries(chybi.map((id) => [fotky.get(id), 'Tahle fotka už neexistuje. Nahraj ji znovu.'])));
  }
  await spojeni.query('DELETE FROM stranky_fotky WHERE stranka_id = ? AND verze_id = ?', [strankaId, verzeId]);
  if (ids.length) {
    await spojeni.query('INSERT INTO stranky_fotky (stranka_id, verze_id, soubor_id) VALUES ?',
      [ids.map((id) => [strankaId, verzeId, id])]);
  }
}

async function zapisKoncept(spojeni, strankaId, obsah, uzivatelId) {
  await zapisFotky(spojeni, strankaId, KONCEPT, obsah);
  await spojeni.query(
    'UPDATE stranky SET koncept = ?, koncept_upravil_id = ?, koncept_at = NOW() WHERE id = ?',
    [JSON.stringify(obsah), uzivatelId, strankaId]
  );
}

async function smazKoncept(spojeni, strankaId) {
  await spojeni.query('DELETE FROM stranky_fotky WHERE stranka_id = ? AND verze_id = ?', [strankaId, KONCEPT]);
  await spojeni.query(
    'UPDATE stranky SET koncept = NULL, koncept_upravil_id = NULL, koncept_at = NULL WHERE id = ?', [strankaId]
  );
}

export async function ulozKoncept({ klic, revize, obsah: vstup, uzivatelId }) {
  const obsah = zkontrolujObsah(await overStranku(klic), vstup);
  await upravStranku({ klic, revize }, (spojeni, radek) => zapisKoncept(spojeni, radek.id, obsah, uzivatelId));
  for (const id of fotkyObsahu(obsah).keys()) await zajistiNahled(id);
}

export async function zahodKoncept({ klic, revize }) {
  await upravStranku({ klic, revize }, (spojeni, radek) => smazKoncept(spojeni, radek.id));
}

/** Koncept se stane novou verzí a je hned na webu. Vrací číslo verze. */
export async function zverejniKoncept({ klic, revize, uzivatelId }) {
  const stranka = await overStranku(klic);
  return upravStranku({ klic, revize }, async (spojeni, radek) => {
    if (!radek.koncept) throw chybaKonflikt('Není co zveřejnit, na webu je všechno aktuální.');
    const obsah = zkontrolujObsah(stranka, JSON.parse(radek.koncept), { prisne: true });

    const [[{ posledni }]] = await spojeni.query(
      'SELECT COALESCE(MAX(cislo), ?) AS posledni FROM stranky_verze WHERE stranka_id = ?', [PUVODNI_VERZE, radek.id]
    );
    const cislo = Number(posledni) + 1;
    const [verze] = await spojeni.query(
      'INSERT INTO stranky_verze (stranka_id, cislo, obsah, zverejnil_id) VALUES (?, ?, ?, ?)',
      [radek.id, cislo, JSON.stringify(obsah), uzivatelId]
    );
    await zapisFotky(spojeni, radek.id, verze.insertId, obsah);
    await smazKoncept(spojeni, radek.id);
    await spojeni.query('UPDATE stranky SET zverejnena_verze_id = ? WHERE id = ?', [verze.insertId, radek.id]);
    return cislo;
  });
}

// -------------------------------------------------------------- historie

export async function seznamVerzi(klic) {
  const [verze] = await pool.query(
    `SELECT v.cislo, v.created_at AS zverejneno_at, u.jmeno AS zverejnil, v.id = s.zverejnena_verze_id AS na_webu
       FROM stranky s
       JOIN stranky_verze v ON v.stranka_id = s.id
       LEFT JOIN uzivatele u ON u.id = v.zverejnil_id
      WHERE s.klic = ?
      ORDER BY v.cislo DESC`,
    [klic]
  );
  return [
    ...verze.map((v) => ({ ...v, na_webu: Boolean(v.na_webu) })),
    { cislo: PUVODNI_VERZE, zverejneno_at: null, zverejnil: null, na_webu: verze.length === 0 },
  ];
}

export async function nactiVerzi(klic, cislo) {
  if (cislo === PUVODNI_VERZE) return vychoziObsah(klic);
  const [[verze]] = await pool.query(
    'SELECT v.obsah FROM stranky_verze v JOIN stranky s ON s.id = v.stranka_id WHERE s.klic = ? AND v.cislo = ?',
    [klic, cislo]
  );
  if (!verze) throw chybaNenalezeno('Tahle verze stránky neexistuje.');
  return JSON.parse(verze.obsah);
}

/**
 * Starší podoba se vrátí do konceptu, na web jde až po zveřejnění. Fotka, kterou
 * mezitím někdo smazal, se vynechá, aby kvůli ní nešla vrátit celá stránka.
 */
export async function obnovVerzi({ klic, cislo, revize, uzivatelId }) {
  const verze = await nactiVerzi(klic, cislo);
  const ids = [...fotkyObsahu(verze).keys()];
  const [existujici] = ids.length
    ? await pool.query('SELECT id FROM soubory WHERE id IN (?) AND smazano_at IS NULL', [ids])
    : [[]];
  const obsah = zkontrolujObsah(await overStranku(klic), bezSmazanychFotek(verze, new Set(existujici.map((f) => f.id))));
  await upravStranku({ klic, revize }, (spojeni, radek) => zapisKoncept(spojeni, radek.id, obsah, uzivatelId));
}

// ----------------------------------------------------------------- fotky

/** Stránky, kde je fotka teď vidět nebo je v rozdělaném konceptu. */
export async function strankySFotkou(spojeni, souborId) {
  const [rows] = await spojeni.query(
    `SELECT DISTINCT s.klic FROM stranky_fotky f JOIN stranky s ON s.id = f.stranka_id
      WHERE f.soubor_id = ? AND (f.verze_id = ? OR f.verze_id = s.zverejnena_verze_id)`,
    [souborId, KONCEPT]
  );
  return Promise.all(rows.map(async (r) => (await najdiStranku(r.klic))?.nazev ?? 'smazaný kurz'));
}
