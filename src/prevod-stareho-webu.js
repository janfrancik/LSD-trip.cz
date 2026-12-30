// src/prevod-stareho-webu.js
//
// Jednorázový převod ze starého webu do databáze. Běží celý v jedné
// transakci: buď se převede všechno, nebo nic.

import crypto from 'node:crypto';
import { z } from 'zod';
import pool from './db.js';
import { isoDatum } from './cas.js';
import { prepocitejObsazenost } from './prihlasky.js';

const id = z.number().int().positive();
const den = z.iso.date();
const text = (max) => z.string().min(1).max(max).nullable();

export const schemaPrevodu = z.object({
  ke_dni: den,
  zkouska: z.boolean(),
  smyslene: z.boolean(),
  terminy: z.array(z.object({
    stare_id: id, slug: z.string().min(1), datum: den, kapacita: z.number().int().min(0).max(1000),
  })),
  vouchery: z.array(z.object({
    stare_id: id,
    kod: z.string().regex(/^[A-Z0-9]{1,40}$/),
    prodejce: z.string().min(1).max(120),
    prodavajici: z.enum(['spolek', 'helitour']),
    slug: z.string().min(1),
    platnost_do: den.nullable(),
    jmeno: text(160), telefon: text(40), email: text(255), poznamka: text(500),
    termin_stare_id: id.nullable(),
    rezervovano: text(40),
  })),
});

/** Na test jen smyšlené údaje, do produkce jen skutečné a čerstvé. */
export function overProstredi({ zkouska, smyslene }, prostredi, { povolitProdukci = false } = {}) {
  if (prostredi === 'test' && !smyslene) {
    throw new Error('Na test smí jen soubor se smyšlenými údaji (--smyslene).');
  }
  if (prostredi === 'produkce') {
    if (zkouska || smyslene) throw new Error('Zkušební soubor do produkce nesmí.');
    if (!povolitProdukci) throw new Error('Převod do produkce potřebuje přepínač --produkce.');
  }
}

// Test má výcvik založený dřív než nabídka ze starého webu, pod jiným slugem.
const STARSI_SLUG = { 'vycvik-s-1-seskokem': 'skok-dolu' };

async function nactiSluzby(spojeni, slugy) {
  const [rows] = await spojeni.query(
    `SELECT p.id, p.slug, p.nazev, p.typ, p.cena_hal, s.procento AS dph_procento
       FROM produkty p LEFT JOIN dph_sazby s ON s.id = p.dph_sazba_id
      WHERE p.slug IN (?) AND p.smazano_at IS NULL`,
    [slugy.flatMap((s) => [s, STARSI_SLUG[s] ?? s])]
  );
  const podleSlugu = new Map(rows.map((r) => [r.slug, r]));
  const sluzby = new Map(slugy
    .map((s) => [s, podleSlugu.get(s) ?? podleSlugu.get(STARSI_SLUG[s])])
    .filter(([, sluzba]) => sluzba));
  const chybi = slugy.filter((s) => !sluzby.has(s));
  if (chybi.length) throw new Error(`V nabídce chybí služby: ${chybi.join(', ')}.`);
  return sluzby;
}

async function nactiPrevedene(spojeni) {
  const [rows] = await spojeni.query('SELECT entita, stare_id, nove_id FROM prevod_stareho_webu FOR UPDATE');
  return new Map(rows.map((r) => [`${r.entita}:${r.stare_id}`, r.nove_id]));
}

const zapisPrevod = (spojeni, entita, stareId, noveId) => spojeni.query(
  'INSERT INTO prevod_stareho_webu (entita, stare_id, nove_id) VALUES (?, ?, ?)',
  [entita, stareId, noveId]
);

async function prevedTermin(spojeni, termin, sluzba) {
  // Termín, který už někdo v novém systému vypsal, se nezakládá podruhé.
  const [[stavajici]] = await spojeni.query(
    `SELECT t.id FROM terminy t JOIN produkty p ON p.id = t.produkt_id
      WHERE t.datum = ? AND p.typ = ? AND (p.typ = 'tandem' OR p.id = ?)
        AND t.smazano_at IS NULL AND t.stav IN ('otevreno','plno')
      ORDER BY t.id LIMIT 1 FOR UPDATE`,
    [termin.datum, sluzba.typ, sluzba.id]
  );
  if (stavajici) return { noveId: stavajici.id, zalozen: false };
  const [vlozeno] = await spojeni.query(
    'INSERT INTO terminy (produkt_id, datum, misto_id, kapacita_mist) VALUES (?, ?, ?, ?)',
    [sluzba.id, termin.datum, await mistoTerminu(spojeni), termin.kapacita]
  );
  return { noveId: vlozeno.insertId, zalozen: true };
}

/** Všechny převáděné termíny jsou v Jihlavě - Henčově. */
async function mistoTerminu(spojeni) {
  const [[misto]] = await spojeni.query(
    `SELECT id FROM mista WHERE nazev LIKE '%Henčov%' AND aktivni = 1 AND smazano_at IS NULL
      ORDER BY id LIMIT 1`
  );
  return misto?.id ?? null;
}

async function najdiNeboZalozProdejce(spojeni, { prodejce, prodavajici }) {
  const [[stavajici]] = await spojeni.query(
    'SELECT id, prodavajici FROM voucher_prodejci WHERE nazev = ? FOR UPDATE', [prodejce]
  );
  if (stavajici) return stavajici;
  const [vlozeno] = await spojeni.query(
    'INSERT INTO voucher_prodejci (nazev, prodavajici) VALUES (?, ?)', [prodejce, prodavajici]
  );
  return { id: vlozeno.insertId, prodavajici };
}

/** Souhlasy se nepřebírají: starý web je u rezervace neukládal. */
async function najdiNeboZalozZakaznika(spojeni, voucher) {
  const [[stavajici]] = await spojeni.query(
    'SELECT id FROM zakaznici WHERE email = ? AND smazano_at IS NULL LIMIT 1', [voucher.email]
  );
  if (stavajici) return stavajici.id;
  const [vlozeno] = await spojeni.query(
    'INSERT INTO zakaznici (email, jmeno, telefon) VALUES (?, ?, ?)',
    [voucher.email, voucher.jmeno ?? 'Neuvedeno', voucher.telefon]
  );
  return vlozeno.insertId;
}

async function zalozRezervaci(spojeni, { voucher, voucherId, prodejce, sluzba, terminId, datum }) {
  const cena = sluzba.cena_hal ?? 0;
  const [vlozeno] = await spojeni.query(
    `INSERT INTO rezervace
       (kod, verejny_token, zakaznik_id, termin_id, produkt_id, pocet_osob, zdroj, stav,
        cena_hal, sleva_hal, k_uhrade_hal, prodavajici, interni_poznamka)
     VALUES ('', ?, ?, ?, ?, 1, 'admin', 'potvrzena', ?, ?, 0, ?, ?)`,
    [
      crypto.randomBytes(16).toString('hex'), await najdiNeboZalozZakaznika(spojeni, voucher),
      terminId, sluzba.id, cena, cena, prodejce.prodavajici,
      `Převedeno ze starého webu, rezervováno ${voucher.rezervovano ?? 'neznámo kdy'}. `
        + `Kryje voucher ${voucher.prodejce}, v administraci pod číslem ${voucherId}. `
        + 'Případný doplatek je v poznámce voucheru. Chybí hmotnost a datum narození.',
    ]
  );
  const rezervaceId = vlozeno.insertId;
  await spojeni.query('UPDATE rezervace SET kod = ? WHERE id = ?',
    [`LSD-${isoDatum(new Date()).slice(0, 4)}-${String(rezervaceId).padStart(4, '0')}`, rezervaceId]);
  await spojeni.query(
    `INSERT INTO rezervace_polozky
       (rezervace_id, typ, entita_id, nazev_snapshot, mnozstvi, cena_jed_hal, dph_procento, celkem_hal)
     VALUES (?, 'produkt', ?, ?, 1, ?, ?, ?), (?, 'sleva', NULL, ?, 1, ?, NULL, ?)`,
    [
      rezervaceId, sluzba.id, `${sluzba.nazev} — ${datum}`, cena, sluzba.dph_procento, cena,
      rezervaceId, `Voucher ${voucher.prodejce}`, -cena, -cena,
    ]
  );
  await spojeni.query(
    'INSERT INTO rezervace_ucastnici (rezervace_id, jmeno, telefon, email) VALUES (?, ?, ?, ?)',
    [rezervaceId, voucher.jmeno ?? 'Neuvedeno', voucher.telefon, voucher.email]
  );
  return rezervaceId;
}

async function zalozVoucher(spojeni, { voucher, prodejce, sluzba, importId }) {
  const uplatneny = voucher.termin_stare_id !== null;
  const [vlozeno] = await spojeni.query(
    `INSERT INTO vouchery
       (prodejce_id, import_id, kod, produkt_id, nazev_snapshot, prodavajici, stav, uplatneno_at,
        platnost_do, jmeno, email, telefon, poznamka)
     VALUES (?, ?, ?, ?, ?, ?, ?, ${uplatneny ? 'NOW()' : 'NULL'}, ?, ?, ?, ?, ?)`,
    [
      prodejce.id, importId, voucher.kod, sluzba.id, sluzba.nazev, prodejce.prodavajici,
      uplatneny ? 'uplatneny' : 'neuplatneny',
      voucher.platnost_do, voucher.jmeno, voucher.email, voucher.telefon, voucher.poznamka,
    ]
  );
  return vlozeno.insertId;
}

/**
 * @param {object} data       obsah souboru z priprav-prevod.js, ověřený schématem
 * @param {boolean} p.zapis   false = všechno se zkusí a vrátí zpět
 */
export async function nahrajPrevod(data, { zapis }) {
  const souhrn = {
    terminy: { zalozeno: 0, sparovano: 0, uz_prevedeno: 0 },
    vouchery: { zalozeno: 0, uz_v_systemu: 0, uz_prevedeno: 0 },
    rezervace: { zalozeno: 0 },
  };
  const spojeni = await pool.getConnection();
  try {
    await spojeni.beginTransaction();
    const slugy = [...new Set([...data.terminy, ...data.vouchery].map((x) => x.slug))];
    const sluzby = slugy.length ? await nactiSluzby(spojeni, slugy) : new Map();
    const prevedene = await nactiPrevedene(spojeni);

    const terminy = new Map();
    for (const t of data.terminy) {
      let noveId = prevedene.get(`termin:${t.stare_id}`);
      if (noveId) souhrn.terminy.uz_prevedeno += 1;
      else {
        const vysledek = await prevedTermin(spojeni, t, sluzby.get(t.slug));
        noveId = vysledek.noveId;
        await zapisPrevod(spojeni, 'termin', t.stare_id, noveId);
        souhrn.terminy[vysledek.zalozen ? 'zalozeno' : 'sparovano'] += 1;
      }
      terminy.set(t.stare_id, { id: noveId, datum: t.datum });
    }

    const importy = new Map();
    const dotceneTerminy = new Set();
    for (const v of data.vouchery) {
      if (prevedene.has(`voucher:${v.stare_id}`)) { souhrn.vouchery.uz_prevedeno += 1; continue; }
      const sluzba = sluzby.get(v.slug);
      const prodejce = await najdiNeboZalozProdejce(spojeni, v);
      const [[stejny]] = await spojeni.query(
        'SELECT id FROM vouchery WHERE prodejce_id = ? AND kod = ? FOR UPDATE', [prodejce.id, v.kod]
      );
      // Kód nahraný dřív ze souboru prodejce: rozhodne člověk, nic se nepřepisuje.
      if (stejny) { souhrn.vouchery.uz_v_systemu += 1; continue; }

      const klicImportu = `${prodejce.id}:${sluzba.id}`;
      if (!importy.has(klicImportu)) {
        const [vlozeno] = await spojeni.query(
          `INSERT INTO voucher_importy (prodejce_id, produkt_id, nazev_souboru, pocet_novych, pocet_preskocenych)
           VALUES (?, ?, ?, 0, 0)`,
          [prodejce.id, sluzba.id, `Starý web, stav k ${data.ke_dni}`]
        );
        importy.set(klicImportu, vlozeno.insertId);
      }
      const importId = importy.get(klicImportu);
      const voucherId = await zalozVoucher(spojeni, { voucher: v, prodejce, sluzba, importId });
      await spojeni.query('UPDATE voucher_importy SET pocet_novych = pocet_novych + 1 WHERE id = ?', [importId]);
      await spojeni.query(
        "INSERT INTO voucher_pohyby (voucher_id, typ, poznamka) VALUES (?, 'import', 'převod ze starého webu')",
        [voucherId]
      );
      await zapisPrevod(spojeni, 'voucher', v.stare_id, voucherId);
      souhrn.vouchery.zalozeno += 1;

      if (v.termin_stare_id !== null) {
        const termin = terminy.get(v.termin_stare_id);
        if (!termin) throw new Error(`Voucher ${v.stare_id} odkazuje na termín, který v souboru není.`);
        const rezervaceId = await zalozRezervaci(spojeni, {
          voucher: v, voucherId, prodejce, sluzba, terminId: termin.id, datum: termin.datum,
        });
        await zapisPrevod(spojeni, 'rezervace', v.stare_id, rezervaceId);
        await spojeni.query(
          "INSERT INTO voucher_pohyby (voucher_id, typ, poznamka) SELECT ?, 'uplatneni', CONCAT('rezervace ', kod) FROM rezervace WHERE id = ?",
          [voucherId, rezervaceId]
        );
        dotceneTerminy.add(termin.id);
        souhrn.rezervace.zalozeno += 1;
      }
    }
    for (const terminId of dotceneTerminy) await prepocitejObsazenost(spojeni, terminId);

    if (zapis) {
      await spojeni.query(
        "INSERT INTO audit_log (akce, entita, popis, po) VALUES ('vytvoreni', 'prevod_stareho_webu', ?, ?)",
        [`převod ze starého webu, stav k ${data.ke_dni}`, JSON.stringify(souhrn)]
      );
      await spojeni.commit();
    } else await spojeni.rollback();
    return souhrn;
  } catch (chyba) {
    await spojeni.rollback();
    throw chyba;
  } finally {
    spojeni.release();
  }
}
