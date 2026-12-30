// src/vouchery.js
//
// Vouchery prodané přes jiné prodejce (Slevomat a další). Stav se mění pod
// zámkem řádku a vedle něj vzniká pohyb, který se už nepřepisuje.

import pool from './db.js';
import { chybaKonflikt, chybaNenalezeno, chybaSpatnyVstup } from './chyby.js';
import { isoDatum, datum as formatujDatum } from './cas.js';
import { prectiKody } from './vouchery-csv.js';

export const STAVY_VOUCHERU = ['neuplatneny', 'uplatneny', 'storno'];
const DAVKA = 500;

export function jeProslyVoucher(v) {
  return v.stav === 'neuplatneny' && v.platnost_do != null
    && String(v.platnost_do).slice(0, 10) < isoDatum(new Date());
}

async function vTransakci(prace) {
  const spojeni = await pool.getConnection();
  try {
    await spojeni.beginTransaction();
    const vysledek = await prace(spojeni);
    await spojeni.commit();
    return vysledek;
  } catch (chyba) {
    await spojeni.rollback();
    throw chyba;
  } finally {
    spojeni.release();
  }
}

async function zapisPohyb(spojeni, voucherId, typ, { poznamka = null, uzivatelId }) {
  await spojeni.query(
    'INSERT INTO voucher_pohyby (voucher_id, typ, poznamka, uzivatel_id) VALUES (?, ?, ?, ?)',
    [voucherId, typ, poznamka, uzivatelId]
  );
}

async function zamkni(spojeni, id) {
  const [[voucher]] = await spojeni.query('SELECT * FROM vouchery WHERE id = ? FOR UPDATE', [id]);
  if (!voucher) throw chybaNenalezeno('Voucher nenalezen.');
  return voucher;
}

// ----------------------------------------------------------------- prodejci

export async function nactiProdejce() {
  const [rows] = await pool.query(
    'SELECT id, nazev, prodavajici, email, telefon FROM voucher_prodejci ORDER BY nazev'
  );
  return rows;
}

export async function zalozProdejce({ nazev, prodavajici, email, telefon }) {
  try {
    const [vlozeno] = await pool.query(
      'INSERT INTO voucher_prodejci (nazev, prodavajici, email, telefon) VALUES (?, ?, ?, ?)',
      [nazev, prodavajici, email, telefon]
    );
    return vlozeno.insertId;
  } catch (chyba) {
    if (chyba.code !== 'ER_DUP_ENTRY') throw chyba;
    const zprava = 'Prodejce s tímhle názvem už v seznamu je.';
    throw chybaKonflikt(zprava, { nazev: zprava });
  }
}

/** Služby, na které může voucher být. I skryté: prodejce mohl prodávat dřív. */
export async function nactiSluzby() {
  const [rows] = await pool.query(
    `SELECT id, slug, nazev FROM produkty
      WHERE smazano_at IS NULL AND typ IN ('tandem','kurz','poukaz')
      ORDER BY FIELD(typ, 'tandem', 'kurz', 'poukaz'), poradi, nazev`
  );
  return rows;
}

async function najdiSluzbu(spojeni, produktId) {
  const [[produkt]] = await spojeni.query(
    `SELECT id, nazev FROM produkty
      WHERE id = ? AND smazano_at IS NULL AND typ IN ('tandem','kurz','poukaz')`,
    [produktId]
  );
  if (!produkt) {
    const zprava = 'Tahle služba už v nabídce není. Vyber jinou.';
    throw chybaSpatnyVstup(zprava, { produkt_id: zprava });
  }
  return produkt;
}

// ------------------------------------------------------------------- import

async function existujiciKody(spojeni, prodejceId, kody) {
  const nalezene = new Set();
  for (let i = 0; i < kody.length; i += DAVKA) {
    const [rows] = await spojeni.query(
      'SELECT kod FROM vouchery WHERE prodejce_id = ? AND kod IN (?)',
      [prodejceId, kody.slice(i, i + DAVKA)]
    );
    rows.forEach((r) => nalezene.add(r.kod));
  }
  return nalezene;
}

/**
 * Nahraje kódy ze souboru. Co už u prodejce je, přeskočí, takže tentýž soubor
 * nahraný podruhé nic nezmění. Vadný řádek zastaví celý import.
 *
 * @param {boolean} p.nahled  jen spočítá, co by se stalo
 */
export async function importujVouchery({
  prodejceId, produktId, platnostDo, nazevSouboru, obsah, nahled, uzivatelId,
}) {
  const { kody, opakovane, ruznaDelka } = prectiKody(obsah);

  return vTransakci(async (spojeni) => {
    // Zámek prodejce řadí souběžné importy za sebe.
    const [[prodejce]] = await spojeni.query(
      'SELECT * FROM voucher_prodejci WHERE id = ? FOR UPDATE', [prodejceId]
    );
    if (!prodejce) {
      const zprava = 'Vyber, kdo vouchery prodává.';
      throw chybaSpatnyVstup(zprava, { prodejce_id: zprava });
    }
    const produkt = await najdiSluzbu(spojeni, produktId);
    const znama = await existujiciKody(spojeni, prodejceId, kody);
    const nove = kody.filter((k) => !znama.has(k));
    const souhrn = {
      prodejce: prodejce.nazev,
      prodavajici: prodejce.prodavajici,
      sluzba: produkt.nazev,
      novych: nove.length,
      uz_v_seznamu: znama.size,
      opakovane,
      ruzna_delka: ruznaDelka,
      ukazka: kody.slice(0, 3),
    };
    if (nahled || !nove.length) return { ...souhrn, import_id: null };

    const [{ insertId: importId }] = await spojeni.query(
      `INSERT INTO voucher_importy
         (prodejce_id, produkt_id, nazev_souboru, pocet_novych, pocet_preskocenych, uzivatel_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [prodejceId, produktId, nazevSouboru, nove.length, znama.size + opakovane, uzivatelId]
    );
    for (let i = 0; i < nove.length; i += DAVKA) {
      await spojeni.query(
        `INSERT INTO vouchery
           (prodejce_id, import_id, kod, produkt_id, nazev_snapshot, prodavajici, platnost_do)
         VALUES ?`,
        [nove.slice(i, i + DAVKA).map((kod) =>
          [prodejceId, importId, kod, produktId, produkt.nazev, prodejce.prodavajici, platnostDo])]
      );
    }
    await spojeni.query(
      `INSERT INTO voucher_pohyby (voucher_id, typ, poznamka, uzivatel_id)
       SELECT id, 'import', ?, ? FROM vouchery WHERE import_id = ?`,
      [nazevSouboru, uzivatelId, importId]
    );
    return { ...souhrn, import_id: importId };
  });
}

export async function nactiImporty() {
  const [rows] = await pool.query(
    `SELECT i.id, i.nazev_souboru, i.pocet_novych, i.pocet_preskocenych, i.created_at,
            i.produkt_id, p.nazev AS sluzba, d.nazev AS prodejce, u.jmeno AS uzivatel_jmeno
       FROM voucher_importy i
       JOIN produkty p ON p.id = i.produkt_id
       JOIN voucher_prodejci d ON d.id = i.prodejce_id
       LEFT JOIN uzivatele u ON u.id = i.uzivatel_id
      ORDER BY i.id DESC LIMIT 20`
  );
  return rows;
}

/** Špatně vybraná služba při importu. Uplatněných a stornovaných se netýká. */
export async function opravSluzbuImportu(importId, { produktId, uzivatelId }) {
  return vTransakci(async (spojeni) => {
    const [[davka]] = await spojeni.query(
      'SELECT id, produkt_id FROM voucher_importy WHERE id = ? FOR UPDATE', [importId]
    );
    if (!davka) throw chybaNenalezeno('Import nenalezen.');
    const produkt = await najdiSluzbu(spojeni, produktId);
    const [vouchery] = await spojeni.query(
      `SELECT id, nazev_snapshot FROM vouchery
        WHERE import_id = ? AND stav = 'neuplatneny' AND produkt_id <> ? FOR UPDATE`,
      [importId, produktId]
    );
    await spojeni.query('UPDATE voucher_importy SET produkt_id = ? WHERE id = ?', [produktId, importId]);
    if (!vouchery.length) return { zmeneno: 0, sluzba: produkt.nazev };

    await spojeni.query(
      'UPDATE vouchery SET produkt_id = ?, nazev_snapshot = ? WHERE id IN (?)',
      [produktId, produkt.nazev, vouchery.map((v) => v.id)]
    );
    await spojeni.query(
      'INSERT INTO voucher_pohyby (voucher_id, typ, poznamka, uzivatel_id) VALUES ?',
      [vouchery.map((v) =>
        [v.id, 'oprava_sluzby', `${v.nazev_snapshot} → ${produkt.nazev}`, uzivatelId])]
    );
    return { zmeneno: vouchery.length, sluzba: produkt.nazev };
  });
}

// -------------------------------------------------------------- jeden voucher

const NAZVY_POLI = {
  jmeno: 'jméno', email: 'e-mail', telefon: 'telefon', poznamka: 'poznámka', platnost_do: 'platnost',
};

export async function upravVoucher(id, zmeny, { uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const voucher = await zamkni(spojeni, id);
    const dosud = { ...voucher, platnost_do: voucher.platnost_do && String(voucher.platnost_do).slice(0, 10) };
    const klice = Object.keys(NAZVY_POLI)
      .filter((k) => zmeny[k] !== undefined && (zmeny[k] ?? null) !== (dosud[k] ?? null));
    if (!klice.length) return;
    await spojeni.query(
      `UPDATE vouchery SET ${klice.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
      [...klice.map((k) => zmeny[k]), id]
    );
    // Osobní údaje se do historie neopisují, jen co se měnilo.
    await zapisPohyb(spojeni, id, 'uprava', {
      poznamka: klice.map((k) => (k === 'platnost_do'
        ? `platnost: ${zmeny[k] ? formatujDatum(zmeny[k]) : 'neuvedena'}` : NAZVY_POLI[k])).join(', '),
      uzivatelId,
    });
  });
}

export async function uplatniVoucher(id, { poznamka, uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const voucher = await zamkni(spojeni, id);
    if (voucher.stav === 'uplatneny') throw chybaKonflikt('Voucher už je uplatněný.');
    if (voucher.stav === 'storno') throw chybaKonflikt('Voucher je stornovaný, uplatnit nejde.');
    if (jeProslyVoucher(voucher)) {
      throw chybaKonflikt('Voucher už neplatí. Když ho chceš uznat, nejdřív mu uprav platnost.');
    }
    await spojeni.query("UPDATE vouchery SET stav = 'uplatneny', uplatneno_at = NOW() WHERE id = ?", [id]);
    await zapisPohyb(spojeni, id, 'uplatneni', { poznamka, uzivatelId });
  });
}

export async function vratVoucher(id, { uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const voucher = await zamkni(spojeni, id);
    if (voucher.stav !== 'uplatneny') throw chybaKonflikt('Voucher není uplatněný.');
    await spojeni.query("UPDATE vouchery SET stav = 'neuplatneny', uplatneno_at = NULL WHERE id = ?", [id]);
    await zapisPohyb(spojeni, id, 'vraceni', { uzivatelId });
  });
}

export async function stornujVoucher(id, { duvod, uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const voucher = await zamkni(spojeni, id);
    if (voucher.stav !== 'neuplatneny') throw chybaKonflikt('Stornovat jde jen neuplatněný voucher.');
    await spojeni.query("UPDATE vouchery SET stav = 'storno' WHERE id = ?", [id]);
    await zapisPohyb(spojeni, id, 'storno', { poznamka: duvod, uzivatelId });
  });
}

export async function nactiVoucher(id) {
  const [[voucher]] = await pool.query(
    `SELECT v.*, d.nazev AS prodejce, d.email AS prodejce_email, d.telefon AS prodejce_telefon,
            i.nazev_souboru
       FROM vouchery v
       JOIN voucher_prodejci d ON d.id = v.prodejce_id
       JOIN voucher_importy i ON i.id = v.import_id
      WHERE v.id = ?`,
    [id]
  );
  if (!voucher) throw chybaNenalezeno('Voucher nenalezen.');
  const [pohyby] = await pool.query(
    `SELECT h.id, h.typ, h.poznamka, h.created_at, u.jmeno AS uzivatel_jmeno
       FROM voucher_pohyby h LEFT JOIN uzivatele u ON u.id = h.uzivatel_id
      WHERE h.voucher_id = ? ORDER BY h.id`,
    [id]
  );
  return { ...voucher, prosly: jeProslyVoucher(voucher), pohyby };
}
