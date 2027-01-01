// src/galerie.js
//
// Fotogalerie webu: jedno místo pro úvodní stránku, stránku /galerie
// i administraci, aby všechny ukazovaly totéž ve stejném pořadí.

import pool from './db.js';
import { chybaKonflikt, chybaNenalezeno } from './chyby.js';
import { zajistiNahled } from './soubory.js';

// Tolik fotek má místo na úvodní stránce (dvě řady po čtyřech), zbytek je v /galerie.
export const FOTEK_NA_UVODU = 8;
export const MAX_FOTEK = 100;

const VESTAVENE = '/assets/img/galerie';

const SQL_FOTKY = `
  SELECT g.id, g.soubor_id, g.vestavena, g.popis, s.kod
    FROM galerie g
    LEFT JOIN soubory s ON s.id = g.soubor_id AND s.smazano_at IS NULL
   WHERE g.smazano_at IS NULL AND (g.vestavena IS NOT NULL OR s.id IS NOT NULL)
   ORDER BY g.poradi, g.id`;

function prosit(f) {
  const adresy = f.vestavena
    ? { url: `${VESTAVENE}/${f.vestavena}.webp`, nahled: `${VESTAVENE}/${f.vestavena}-nahled.webp` }
    : { url: `/media/${f.kod}`, nahled: `/media/${f.kod}/nahled` };
  return { id: f.id, ...adresy, popis: f.popis };
}

export async function nactiGalerii() {
  const [rows] = await pool.query(SQL_FOTKY);
  return rows.map(prosit);
}

// Všechny úpravy jdou po jedné: galerie je malá a pořadí se týká všech fotek.
// Zámky řádků nestačí, v prázdné galerii by se dvě souběžná přidání zablokovala
// navzájem. Jméno zámku platí pro celý server, proto je v něm i databáze.
const ZAMEK = "CONCAT(DATABASE(), '.galerie')";
const CEKANI_NA_ZAMEK_S = 5;

async function vTransakci(prace) {
  const spojeni = await pool.getConnection();
  let zamceno = false;
  try {
    const [[zamek]] = await spojeni.query(`SELECT GET_LOCK(${ZAMEK}, ?) AS ziskan`, [CEKANI_NA_ZAMEK_S]);
    zamceno = zamek.ziskan === 1;
    if (!zamceno) throw chybaKonflikt('Galerii právě upravuje někdo jiný. Zkus to prosím za chvíli.');
    await spojeni.beginTransaction();
    const [fotky] = await spojeni.query(
      'SELECT * FROM galerie WHERE smazano_at IS NULL ORDER BY poradi, id FOR UPDATE'
    );
    const vysledek = await prace(spojeni, fotky);
    await spojeni.commit();
    return vysledek;
  } catch (chyba) {
    await spojeni.rollback();
    throw chyba;
  } finally {
    if (zamceno) await spojeni.query(`SELECT RELEASE_LOCK(${ZAMEK})`);
    spojeni.release();
  }
}

function najdi(fotky, id) {
  const fotka = fotky.find((f) => f.id === id);
  if (!fotka) throw chybaNenalezeno('Tahle fotka už v galerii není.');
  return fotka;
}

async function overSoubor(spojeni, fotky, souborId) {
  const [[soubor]] = await spojeni.query(
    'SELECT id, alt FROM soubory WHERE id = ? AND smazano_at IS NULL FOR UPDATE',
    [souborId]
  );
  if (!soubor) throw chybaNenalezeno('Nahraná fotka už neexistuje. Nahraj ji prosím znovu.');
  if (fotky.some((f) => f.soubor_id === souborId)) {
    throw chybaKonflikt('Tahle fotka už v galerii je.');
  }
  return soubor;
}

// Fotka odebraná z galerie nemá zůstat dostupná ani přes přímou adresu.
// Výjimkou je soubor, který zároveň používá některý kurz nebo stránka webu
// (i starší verze, jinak by po obnovení chyběl).
async function smazNepouzitySoubor(spojeni, souborId) {
  if (!souborId) return;
  await spojeni.query(
    `UPDATE soubory s SET s.smazano_at = NOW()
      WHERE s.id = ? AND s.smazano_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM produkt_fotky f WHERE f.soubor_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM stranky_fotky w WHERE w.soubor_id = s.id)
        AND NOT EXISTS (SELECT 1 FROM galerie g WHERE g.soubor_id = s.id AND g.smazano_at IS NULL)`,
    [souborId]
  );
}

export async function pridejFotku({ souborId, uzivatelId }) {
  await zajistiNahled(souborId);
  return vTransakci(async (spojeni, fotky) => {
    const soubor = await overSoubor(spojeni, fotky, souborId);
    if (fotky.length >= MAX_FOTEK) {
      throw chybaKonflikt(`V galerii může být nejvýš ${MAX_FOTEK} fotek. Nejdřív některou odeber.`);
    }
    const [vysledek] = await spojeni.query(
      'INSERT INTO galerie (soubor_id, popis, poradi, upravil_id) VALUES (?, ?, ?, ?)',
      [souborId, soubor.alt, (fotky.at(-1)?.poradi ?? 0) + 1, uzivatelId]
    );
    return vysledek.insertId;
  });
}

/** Nová fotka na stejném místě. Popis patřil k té staré, proto se nepřebírá. */
export async function vymenFotku({ id, souborId, uzivatelId }) {
  await zajistiNahled(souborId);
  return vTransakci(async (spojeni, fotky) => {
    const puvodni = najdi(fotky, id);
    const soubor = await overSoubor(spojeni, fotky, souborId);
    await spojeni.query(
      'UPDATE galerie SET soubor_id = ?, vestavena = NULL, popis = ?, upravil_id = ? WHERE id = ?',
      [souborId, soubor.alt, uzivatelId, id]
    );
    await smazNepouzitySoubor(spojeni, puvodni.soubor_id);
    return puvodni;
  });
}

export async function upravPopis({ id, popis, uzivatelId }) {
  return vTransakci(async (spojeni, fotky) => {
    const puvodni = najdi(fotky, id);
    await spojeni.query('UPDATE galerie SET popis = ?, upravil_id = ? WHERE id = ?', [popis, uzivatelId, id]);
    return puvodni;
  });
}

export async function seradFotky({ poradi, uzivatelId }) {
  return vTransakci(async (spojeni, fotky) => {
    const soucasne = new Set(fotky.map((f) => f.id));
    const jeUplne = poradi.length === soucasne.size
      && new Set(poradi).size === poradi.length
      && poradi.every((id) => soucasne.has(id));
    if (!jeUplne) {
      throw chybaKonflikt('Galerii mezitím upravil někdo jiný. Načetli jsme ji znovu, zkus to ještě jednou.');
    }
    for (const [i, id] of poradi.entries()) {
      await spojeni.query('UPDATE galerie SET poradi = ?, upravil_id = ? WHERE id = ?', [i + 1, uzivatelId, id]);
    }
    return fotky.map((f) => f.id);
  });
}

export async function odeberFotku({ id, uzivatelId }) {
  return vTransakci(async (spojeni, fotky) => {
    const puvodni = najdi(fotky, id);
    await spojeni.query('UPDATE galerie SET smazano_at = NOW(), upravil_id = ? WHERE id = ?', [uzivatelId, id]);
    await smazNepouzitySoubor(spojeni, puvodni.soubor_id);
    return puvodni;
  });
}
