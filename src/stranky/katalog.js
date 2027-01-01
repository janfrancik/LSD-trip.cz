// src/stranky/katalog.js
//
// Které stránky jde upravovat: pevné z registru a jedna za každý kurz.
// Stránka kurzu má klíč podle id, změna adresy ani názvu o obsah nepřipraví.

import pool from '../db.js';
import { chybaNenalezeno } from '../chyby.js';
import { STRANKY, STRANKA_KURZU } from './registr.js';

const KLIC_KURZU = /^kurz-([1-9]\d{0,8})$/;

export const klicKurzu = (id) => `kurz-${id}`;
export const idKurzu = (klic) => Number(KLIC_KURZU.exec(klic)?.[1]) || null;

function strankaKurzu({ id, slug, nazev, aktivni }) {
  return {
    ...STRANKA_KURZU,
    klic: klicKurzu(id),
    nazev,
    adresa: `/kurz/${slug}`,
    popis: aktivni ? 'Stránka kurzu.' : 'Kurz je v Nabídce skrytý, na webu ho zatím nikdo neuvidí.',
    kurz: { id, slug, aktivni: Boolean(aktivni) },
  };
}

const SQL_KURZY = "SELECT id, slug, nazev, aktivni FROM produkty WHERE typ = 'kurz' AND smazano_at IS NULL";

/** Popis stránky, nebo null, když taková není. */
export async function najdiStranku(klic) {
  if (Object.hasOwn(STRANKY, klic)) return { klic, ...STRANKY[klic] };
  const id = idKurzu(klic);
  if (!id) return null;
  const [[kurz]] = await pool.query(`${SQL_KURZY} AND id = ?`, [id]);
  return kurz ? strankaKurzu(kurz) : null;
}

export async function overStranku(klic) {
  const stranka = await najdiStranku(klic);
  if (!stranka) throw chybaNenalezeno('Tuhle stránku upravovat nejde.');
  return stranka;
}

export async function vsechnyStranky() {
  const [kurzy] = await pool.query(`${SQL_KURZY} ORDER BY poradi, nazev`);
  return [
    ...Object.entries(STRANKY).map(([klic, s]) => ({ klic, ...s })),
    ...kurzy.map(strankaKurzu),
  ];
}
