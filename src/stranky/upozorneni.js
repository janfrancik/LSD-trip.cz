// src/stranky/upozorneni.js
//
// Na co správce upozornit, i když to zveřejnění nebrání: chybějící fotky
// a jejich popisy. Povinné věci hlídá kontrola.js.

import pool from '../db.js';
import { nactiKurzProEditor } from '../kurzy.js';
import { SEKCE } from './registr.js';
import { projdiFotky } from './kontrola.js';

function fotkySekci(obsah) {
  const nalezena = [];
  projdiFotky(obsah, ({ sekce, pole, hodnota }) => {
    if (sekce.skryta) return;
    const kde = `Sekce „${SEKCE[sekce.typ].nazev}“`;
    if (!hodnota && pole.povinne) nalezena.push({ text: `${kde}: chybí fotka.`, sekce: sekce.id });
    if (hodnota && !hodnota.alt) nalezena.push({ text: `${kde}: fotka nemá popis.`, sekce: sekce.id });
  });
  return nalezena;
}

function fotkyKurzu(id, kurz, obsah) {
  const nalezena = [];
  const uvod = obsah.sekce.find((s) => s.typ === 'kurz_uvod');
  if (!kurz.foto) {
    nalezena.push({
      text: uvod.data.fotka
        ? 'Karta kurzu v přehledu je bez fotky. Nahraj ji v Nabídce.'
        : 'Kurz nemá žádnou fotku. Nahraj ji v Nabídce, ukáže se na kartě kurzu i nahoře na stránce.',
      kurz_id: id,
    });
  }
  const bezPopisu = kurz.fotky.filter((f) => !f.alt).length;
  if (bezPopisu) {
    nalezena.push({
      text: kurz.fotky.length === 1
        ? 'Fotka kurzu v Nabídce nemá popis.'
        : `Fotky kurzu v Nabídce bez popisu: ${bezPopisu} z ${kurz.fotky.length}.`,
      kurz_id: id,
    });
  }
  if (!obsah.popis && !kurz.perex) {
    nalezena.push({ text: 'Chybí popis pro vyhledávače i krátký popis kurzu v Nabídce.', sekce: 'stranka' });
  }
  return nalezena;
}

async function kartyBezFotky() {
  const [kurzy] = await pool.query(
    `SELECT p.id, p.nazev FROM produkty p
      WHERE p.typ = 'kurz' AND p.aktivni = 1 AND p.smazano_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM produkt_fotky f JOIN soubory s ON s.id = f.soubor_id
                         WHERE f.produkt_id = p.id AND f.titulni = 1 AND s.smazano_at IS NULL)
      ORDER BY p.poradi, p.nazev`
  );
  return kurzy.map((k) => ({
    text: `Karta kurzu „${k.nazev}“ je bez fotky. Nahraj ji v Nabídce.`, kurz_id: k.id,
  }));
}

/** Seznam { text, sekce | kurz_id }: kde se věc dá napravit. */
export async function upozorneniStranky(stranka, obsah) {
  const nalezena = fotkySekci(obsah);
  const uvod = obsah.sekce.find((s) => s.typ === 'uvod');
  if (uvod && !uvod.data.fotka) {
    nalezena.unshift({ text: 'Nahoře na stránce chybí fotka.', sekce: uvod.id });
  }
  if (stranka.kurz) {
    const { id } = stranka.kurz;
    nalezena.push(...fotkyKurzu(id, await nactiKurzProEditor(id), obsah));
  }
  if (obsah.sekce.some((s) => s.typ === 'kurzy_karty' && !s.skryta)) nalezena.push(...await kartyBezFotky());
  return nalezena;
}
