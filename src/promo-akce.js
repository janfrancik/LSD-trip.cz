// src/promo-akce.js
//
// Cenové akce spolku. Jediné místo, které rozhoduje, kolik co dnes stojí:
// web, přihláška i poukaz se ptají funkce sAkci().
//
// Rozběhlé akci už nejde měnit cena ani položky. Kvůli nejnižší ceně za
// posledních 30 dní musí být i zpětně jasné, za kolik se prodávalo.

import pool from './db.js';
import { chybaKonflikt, chybaNenalezeno, chybaSpatnyVstup } from './chyby.js';
import { datum as formatujDatum, isoDatum, oDniDal, proDb } from './cas.js';
import { koruny } from './castka.js';

const DNI_ZPETNE = 30;

const dnes = () => isoDatum(new Date());
const den = (hodnota) => String(hodnota).slice(0, 10);

export function stavAkce(akce) {
  if (akce.ukonceno_at || den(akce.plati_do) < dnes()) return 'skoncila';
  return den(akce.plati_od) > dnes() ? 'chysta_se' : 'bezi';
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

// ------------------------------------------------------------- platná cena

/** Akce, které platí právě teď: Map id produktu -> akce. */
export async function nactiPlatneAkce(spojeni = pool) {
  const [rows] = await spojeni.query(
    `SELECT a.id, a.nazev, a.text_web, a.darek, a.plati_od, a.plati_do,
            x.produkt_id, x.cena_hal, p.cena_hal AS bezna_hal
       FROM promo_akce a
       JOIN promo_akce_produkty x ON x.akce_id = a.id
       JOIN produkty p ON p.id = x.produkt_id
      WHERE a.smazano_at IS NULL AND a.ukonceno_at IS NULL
        AND a.plati_od <= ? AND a.plati_do >= ?
        AND p.cena_na_dotaz = 0 AND p.cena_hal > 0
      ORDER BY a.plati_od, a.id`,
    [dnes(), dnes()]
  );
  const akce = new Map();
  for (const radek of rows) {
    // Základ mohl mezitím klesnout pod akční cenu. Dražší než běžně akce být nesmí.
    const zlevnuje = radek.cena_hal != null && radek.cena_hal < radek.bezna_hal;
    if (!zlevnuje && !radek.darek) continue;
    akce.set(radek.produkt_id, { ...radek, cena_hal: zlevnuje ? radek.cena_hal : null });
  }
  return akce;
}

/** Cena produktu po započtení akce. `akce` je null, když žádná neplatí. */
export function sAkci(produkt, platne) {
  const akce = produkt.cena_na_dotaz ? null : platne.get(produkt.id) ?? null;
  return { cena_hal: akce?.cena_hal ?? produkt.cena_hal, akce };
}

/** Co se k nákupu uloží, aby bylo i za rok jasné, co měl zákazník slíbené. */
export function zaznamAkce(akce) {
  return akce
    ? { id: akce.id, text: akce.darek ? `${akce.nazev}, navíc ${akce.darek}` : akce.nazev }
    : { id: null, text: null };
}

/**
 * Akce v podobě pro web. `nejnizsi_hal` je vyplněná, jen když se za posledních
 * 30 dní prodávalo levněji než za dnešní běžnou cenu.
 */
export async function akceProWeb(akce) {
  if (!akce) return null;
  const nejnizsi = akce.cena_hal == null ? akce.bezna_hal : await nejnizsiCena(pool, {
    produktId: akce.produkt_id, bezna: akce.bezna_hal, od: den(akce.plati_od), krome: akce.id,
  });
  return {
    nazev: akce.nazev,
    darek: akce.darek,
    plati_do: den(akce.plati_do),
    bezna_hal: akce.cena_hal == null ? null : akce.bezna_hal,
    nejnizsi_hal: nejnizsi < akce.bezna_hal ? nejnizsi : null,
  };
}

/** Běžící akce pro úvodní stránku, jen s položkami, které jsou na webu. */
export async function nactiAkceNaUvod() {
  const platne = await nactiPlatneAkce();
  if (!platne.size) return [];
  const [produkty] = await pool.query(
    `SELECT id, slug, typ, nazev, cena_hal, cena_na_dotaz, poukaz_prodej FROM produkty
      WHERE id IN (?) AND aktivni = 1 AND smazano_at IS NULL
      ORDER BY FIELD(typ, 'tandem', 'poukaz', 'kurz'), poradi, nazev`,
    [[...platne.keys()]]
  );
  const podleAkce = new Map();
  for (const produkt of produkty) {
    const { cena_hal, akce } = sAkci(produkt, platne);
    const zaznam = podleAkce.get(akce.id)
      ?? { nazev: akce.nazev, text_web: akce.text_web, odkaz: kamNakoupit(produkt), polozky: [] };
    zaznam.polozky.push({ nazev: produkt.nazev, cena_hal, akce: await akceProWeb(akce) });
    podleAkce.set(akce.id, zaznam);
  }
  return [...podleAkce.values()];
}

function kamNakoupit({ slug, typ, poukaz_prodej: poukaz }) {
  if (poukaz) return `/darkovy-poukaz?na=${encodeURIComponent(slug)}`;
  return typ === 'tandem' ? `/tandem?varianta=${encodeURIComponent(slug)}` : `/kurz/${encodeURIComponent(slug)}`;
}

/** Zákazník měl na obrazovce jinou cenu, než jaká platí teď: akce skončila nebo začala. */
export function overOcekavanouCenu(ocekavana, skutecna) {
  if (ocekavana == null || ocekavana === skutecna) return;
  throw chybaKonflikt(
    `Cena se mezitím změnila na ${koruny(skutecna)} za osobu. Obnov prosím stránku a zkontroluj ji.`
  );
}

/** Nejnižší cena, za kterou se produkt nabízel v 30 dnech před `od`. */
export async function nejnizsiCena(spojeni, { produktId, bezna, od, krome }) {
  const zacatek = oDniDal(od, -DNI_ZPETNE);
  const [zmeny] = await spojeni.query(
    `SELECT cena_hal_pred, cena_hal_po, created_at FROM cenik_historie
      WHERE entita = 'produkt' AND entita_id = ? AND created_at >= ?
      ORDER BY created_at, id`,
    [produktId, zacatek]
  );
  const [akce] = await spojeni.query(
    `SELECT MIN(x.cena_hal) AS cena
       FROM promo_akce a JOIN promo_akce_produkty x ON x.akce_id = a.id
      WHERE x.produkt_id = ? AND a.id <> ? AND a.smazano_at IS NULL
        AND (a.plati_od < ? OR (a.plati_od = ? AND a.id < ?)) AND a.plati_do >= ?
        AND (a.ukonceno_at IS NULL OR a.ukonceno_at >= ?)`,
    [produktId, krome, od, od, krome, zacatek, zacatek]
  );
  const ceny = [
    // Cena na začátku okna: co bylo před první změnou, jinak dnešní.
    zmeny.length ? zmeny[0].cena_hal_pred : bezna,
    ...zmeny.filter((z) => isoDatum(z.created_at) < od).map((z) => z.cena_hal_po),
    akce[0].cena,
  ].filter((c) => c != null && c > 0);
  return ceny.length ? Math.min(...ceny) : bezna;
}

// ----------------------------------------------------------------- správa

/** Položky nabídky, které jde dát do akce. */
export async function nactiPolozkyProAkci() {
  const [rows] = await pool.query(
    `SELECT id, typ, nazev, cena_hal, aktivni FROM produkty
      WHERE smazano_at IS NULL AND cena_na_dotaz = 0 AND cena_hal > 0
      ORDER BY FIELD(typ, 'tandem', 'poukaz', 'kurz'), poradi, nazev`
  );
  return rows;
}

const VYBER = `
  SELECT a.*, u.jmeno AS vytvoril_jmeno,
         (SELECT COALESCE(SUM(v.pocet_osob), 0) FROM poukazy v
           WHERE v.promo_akce_id = a.id AND v.stav <> 'storno') AS osob_poukazy,
         (SELECT COALESCE(SUM(r.pocet_osob), 0) FROM rezervace r
           WHERE r.promo_akce_id = a.id AND r.stav <> 'storno' AND r.smazano_at IS NULL) AS osob_prihlasky
    FROM promo_akce a LEFT JOIN uzivatele u ON u.id = a.vytvoril_id
   WHERE a.smazano_at IS NULL`;

async function doplnPolozky(akce) {
  if (!akce.length) return [];
  const [polozky] = await pool.query(
    `SELECT x.akce_id, x.produkt_id, x.cena_hal, p.nazev, p.cena_hal AS bezna_hal
       FROM promo_akce_produkty x JOIN produkty p ON p.id = x.produkt_id
      WHERE x.akce_id IN (?) ORDER BY FIELD(p.typ, 'tandem', 'poukaz', 'kurz'), p.poradi, p.nazev`,
    [akce.map((a) => a.id)]
  );
  return Promise.all(akce.map(async (a) => ({
    ...a,
    stav: stavAkce(a),
    osob_poukazy: Number(a.osob_poukazy),
    osob_prihlasky: Number(a.osob_prihlasky),
    polozky: await Promise.all(polozky.filter((p) => p.akce_id === a.id).map(async (p) => ({
      ...p,
      nejnizsi_hal: await nejnizsiCena(pool, {
        produktId: p.produkt_id, bezna: p.bezna_hal, od: den(a.plati_od), krome: a.id,
      }),
    }))),
  })));
}

export async function nactiAkce() {
  const [rows] = await pool.query(`${VYBER} ORDER BY a.plati_od DESC, a.id DESC LIMIT 100`);
  return doplnPolozky(rows);
}

export async function nactiJednuAkci(id) {
  const [rows] = await pool.query(`${VYBER} AND a.id = ?`, [id]);
  if (!rows.length) throw chybaNenalezeno('Akce nenalezena.');
  return (await doplnPolozky(rows))[0];
}

async function zamkni(spojeni, id) {
  const [[akce]] = await spojeni.query(
    'SELECT * FROM promo_akce WHERE id = ? AND smazano_at IS NULL FOR UPDATE', [id]
  );
  if (!akce) throw chybaNenalezeno('Akce nenalezena.');
  return akce;
}

function overObdobi({ plati_od: od, plati_do: doKdy }, { noveOd }) {
  if (noveOd && od < dnes()) {
    throw chybaSpatnyVstup('Akce může začít nejdřív dnes.', { plati_od: 'Akce může začít nejdřív dnes.' });
  }
  if (doKdy < od) {
    const zprava = 'Konec akce je dřív než její začátek.';
    throw chybaSpatnyVstup(zprava, { plati_do: zprava });
  }
  if (doKdy < dnes()) {
    const zprava = 'Tenhle den už minul. Akci můžeš rovnou ukončit tlačítkem.';
    throw chybaSpatnyVstup(zprava, { plati_do: zprava });
  }
}

// Zámek na produktech drží dvě souběžná vypsání za sebou, takže se nemůžou
// přehlédnout a pustit na jednu věc dvě ceny.
async function overPolozky(spojeni, vstup, polozky, krome = 0) {
  if (!polozky.length) {
    throw chybaSpatnyVstup('Vyber, co je v akci.', { polozky: 'Vyber aspoň jednu položku.' });
  }
  const id = polozky.map((p) => p.produkt_id);
  const [produkty] = await spojeni.query(
    `SELECT id, nazev, cena_hal FROM produkty
      WHERE id IN (?) AND smazano_at IS NULL AND cena_na_dotaz = 0 AND cena_hal > 0
      ORDER BY id FOR UPDATE`,
    [id]
  );
  const podleId = new Map(produkty.map((p) => [p.id, p]));
  for (const { produkt_id: produktId, cena_hal: cena } of polozky) {
    const pole = `cena_${produktId}`;
    const produkt = podleId.get(produktId);
    if (!produkt) {
      throw chybaKonflikt('Jedna z položek už v nabídce není. Obnov stránku.', { polozky: 'Obnov stránku.' });
    }
    if (cena == null && !vstup.darek) {
      const zprava = `Napiš akční cenu za „${produkt.nazev}“, nebo vyplň, co je k nákupu navíc.`;
      throw chybaSpatnyVstup(zprava, { [pole]: zprava });
    }
    if (cena != null && cena >= produkt.cena_hal) {
      const zprava = `Akční cena musí být nižší než běžných ${koruny(produkt.cena_hal)}.`;
      throw chybaSpatnyVstup(zprava, { [pole]: zprava });
    }
  }
  const [[kolize]] = await spojeni.query(
    `SELECT a.nazev, a.plati_od, a.plati_do, p.nazev AS produkt
       FROM promo_akce a
       JOIN promo_akce_produkty x ON x.akce_id = a.id
       JOIN produkty p ON p.id = x.produkt_id
      WHERE x.produkt_id IN (?) AND a.id <> ? AND a.smazano_at IS NULL AND a.ukonceno_at IS NULL
        AND a.plati_od <= ? AND a.plati_do >= ? LIMIT 1`,
    [id, krome, vstup.plati_do, vstup.plati_od]
  );
  if (kolize) {
    throw chybaKonflikt(
      `„${kolize.produkt}“ už je v akci „${kolize.nazev}“ od ${formatujDatum(kolize.plati_od)} ` +
      `do ${formatujDatum(kolize.plati_do)}. Změň dny, nebo tu akci ukonči.`
    );
  }
}

async function ulozPolozky(spojeni, akceId, polozky) {
  await spojeni.query('DELETE FROM promo_akce_produkty WHERE akce_id = ?', [akceId]);
  await spojeni.query(
    'INSERT INTO promo_akce_produkty (akce_id, produkt_id, cena_hal) VALUES ?',
    [polozky.map((p) => [akceId, p.produkt_id, p.cena_hal])]
  );
}

export async function vypisAkci(vstup, uzivatelId) {
  overObdobi(vstup, { noveOd: true });
  return vTransakci(async (spojeni) => {
    await overPolozky(spojeni, vstup, vstup.polozky);
    const [{ insertId }] = await spojeni.query(
      `INSERT INTO promo_akce (nazev, text_web, darek, plati_od, plati_do, vytvoril_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [vstup.nazev, vstup.text_web, vstup.darek, vstup.plati_od, vstup.plati_do, uzivatelId]
    );
    await ulozPolozky(spojeni, insertId, vstup.polozky);
    return insertId;
  });
}

/** U rozběhlé akce se mění jen texty, dárek a konec; začátek a ceny ze vstupu se neberou. */
export async function upravAkci(id, vstup) {
  await vTransakci(async (spojeni) => {
    const akce = await zamkni(spojeni, id);
    const stav = stavAkce(akce);
    if (stav === 'skoncila') throw chybaKonflikt('Akce už skončila. Vypiš novou.');

    const bezi = stav === 'bezi';
    const [ulozene] = await spojeni.query(
      'SELECT produkt_id, cena_hal FROM promo_akce_produkty WHERE akce_id = ?', [id]
    );
    const nove = { ...vstup, plati_od: bezi ? den(akce.plati_od) : vstup.plati_od };
    overObdobi(nove, { noveOd: !bezi });
    const polozky = bezi ? ulozene : vstup.polozky;
    await overPolozky(spojeni, nove, polozky, id);
    await spojeni.query(
      `UPDATE promo_akce SET nazev = ?, text_web = ?, darek = ?, plati_od = ?, plati_do = ? WHERE id = ?`,
      [nove.nazev, nove.text_web, nove.darek, nove.plati_od, nove.plati_do, id]
    );
    if (!bezi) await ulozPolozky(spojeni, id, polozky);
  });
}

export async function ukonciAkci(id) {
  await vTransakci(async (spojeni) => {
    if (stavAkce(await zamkni(spojeni, id)) !== 'bezi') {
      throw chybaKonflikt('Ukončit jde jen akce, která právě běží.');
    }
    await spojeni.query('UPDATE promo_akce SET ukonceno_at = ? WHERE id = ?', [proDb(), id]);
  });
}

export async function smazAkci(id) {
  await vTransakci(async (spojeni) => {
    if (stavAkce(await zamkni(spojeni, id)) !== 'chysta_se') {
      throw chybaKonflikt('Smazat jde jen akce, která ještě nezačala.');
    }
    await spojeni.query('UPDATE promo_akce SET smazano_at = ? WHERE id = ?', [proDb(), id]);
  });
}
