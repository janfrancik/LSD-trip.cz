// src/adresy-kurzu.js
//
// Adresa kurzu na webu (/kurz/<slug>) a přesměrování ze starých adres.

import pool from './db.js';
import { chybaKonflikt, chybaNenalezeno, chybaSpatnyVstup } from './chyby.js';

const MAX_SLUG = 160;

/** Název na adresu: diakritika pryč, mezery na pomlčky, aby šla přečíst i z papíru. */
export function naSlug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, '');
}

/** Adresu má, nebo dřív měl jiný produkt než `id`. */
export async function jeObsazeny(slug, id = null, spojeni = pool) {
  const [rows] = await spojeni.query(
    `SELECT id FROM produkty WHERE slug = ? AND NOT (id <=> ?)
      UNION ALL
     SELECT produkt_id FROM produkty_adresy WHERE slug = ? AND NOT (produkt_id <=> ?)`,
    [slug, id, slug, id]
  );
  return rows.length > 0;
}

/** Zapamatuje si opuštěnou adresu. Volá se ve stejné transakci jako změna produktu. */
export async function zapisStarouAdresu(spojeni, { id, stara, nova }) {
  // DELETE bez nalezeného řádku by v InnoDB zamkl mezeru a dvě souběžné změny by se zablokovaly.
  const [drivejsi] = await spojeni.query('SELECT slug FROM produkty_adresy WHERE slug = ?', [nova]);
  if (drivejsi.length) await spojeni.query('DELETE FROM produkty_adresy WHERE slug = ?', [nova]);
  await spojeni.query(
    'INSERT INTO produkty_adresy (slug, produkt_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE produkt_id = VALUES(produkt_id)',
    [stara, id]
  );
}

/** Vrátí { stara, nova }. Obsazenou adresu odmítne, nepřidá k ní číslo. */
export async function zmenAdresu({ id, adresa, uzivatelId }) {
  const nova = naSlug(adresa);
  const chyba = (text) => ({ slug: text });
  if (!nova) throw chybaSpatnyVstup('Adresa musí obsahovat aspoň jedno písmeno nebo číslici.', chyba('Napiš novou adresu.'));

  const spojeni = await pool.getConnection();
  try {
    await spojeni.beginTransaction();
    const [[produkt]] = await spojeni.query(
      'SELECT slug FROM produkty WHERE id = ? AND smazano_at IS NULL FOR UPDATE', [id]
    );
    if (!produkt) throw chybaNenalezeno('Kurz nenalezen.');
    if (produkt.slug !== nova) {
      if (await jeObsazeny(nova, id, spojeni)) throw obsazenaAdresa(chyba);
      await zapisStarouAdresu(spojeni, { id, stara: produkt.slug, nova });
      await spojeni.query('UPDATE produkty SET slug = ?, upravil_id = ? WHERE id = ?', [nova, uzivatelId, id]);
    }
    await spojeni.commit();
    return { stara: produkt.slug, nova };
  } catch (e) {
    await spojeni.rollback();
    throw e.code === 'ER_DUP_ENTRY' ? obsazenaAdresa(chyba) : e;
  } finally {
    spojeni.release();
  }
}

const obsazenaAdresa = (detail) => chybaKonflikt(
  'Tuhle adresu už má, nebo dřív měl jiný kurz. Vyber prosím jinou.', detail('Adresa je obsazená.')
);

/** Dnešní slug zveřejněného produktu podle dřívějšího, nebo null. */
export async function dnesniSlug(stary) {
  const [[radek]] = await pool.query(
    `SELECT p.slug FROM produkty_adresy a JOIN produkty p ON p.id = a.produkt_id
      WHERE a.slug = ? AND p.aktivni = 1 AND p.smazano_at IS NULL`,
    [stary]
  );
  return radek?.slug ?? null;
}
