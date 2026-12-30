// scripts/prevod-stareho-webu.js
//
// Pravidla převodu ze starého webu: co se převádí, na jakou službu a pod
// kterého prodejce. Bez databáze a souborů, ať jdou otestovat.

import crypto from 'node:crypto';
import { prectiKod } from '../src/poukazy.js';
import { datum as formatujDatum, oDniDal } from '../src/cas.js';
import { stavVoucheru } from './porovnani-voucheru.js';

const PROGRAM_TANDEM = 1;
const PROGRAM_VYCVIK = 4;
const MAX_POZNAMKA = 500;
export const ESHOP = 'E-shop starého webu';

const SLUZBY_ESHOPU = {
  'Tandemový seskok': 'tandemovy-seskok',
  'Tandemový seskok s externí kamerou': 'tandem-s-kamerou-a-foto',
  'Tandemový seskok s handy kamerou': 'tandem-s-handy-kamerou',
  'Tandemový seskok s handy a externí kamerou': 'tandem-s-handy-a-externi-kamerou',
  'Parašutistický seskok s 1 seskokem': 'vycvik-s-1-seskokem',
  'Parašutistický výcvik se 2 seskoky': 'vycvik-se-2-seskoky',
};
export const SLUZBY = [...new Set(Object.values(SLUZBY_ESHOPU))];

// Přes Slevomat prodává Helitour, všechno ostatní spolek.
const PRODEJCI = [
  [/slevomat/i, 'Slevomat', 'helitour'],
  [/adrop/i, 'Adrop', 'spolek'],
  [/allegria/i, 'Allegria', 'spolek'],
  [/essence/i, 'Essence', 'spolek'],
  [/r[áa]j z[áa]žitk/i, 'Ráj zážitků', 'spolek'],
  [/dokonal[ýy] z[áa]žitek/i, 'Dokonalý zážitek', 'spolek'],
  [/leteck[ée] z[áa]ž/i, 'Letecké zážitky', 'spolek'],
];

function prodejce(radek) {
  if (radek.typ === '1') return [ESHOP, 'spolek'];
  const nalez = PRODEJCI.find(([vzor]) => vzor.test(radek.popis ?? ''));
  return nalez ? nalez.slice(1) : ['Zapsané ručně na starém webu', 'spolek'];
}

function sluzba(radek) {
  if (radek.produkt && SLUZBY_ESHOPU[radek.produkt]) return SLUZBY_ESHOPU[radek.produkt];
  if (radek.program === PROGRAM_VYCVIK) return radek.seskoku === 2 ? 'vycvik-se-2-seskoky' : 'vycvik-s-1-seskokem';
  if (radek.program !== PROGRAM_TANDEM) return null;
  const handy = /handy/i.test(radek.popis ?? '');
  const externi = /\bext/i.test(radek.popis ?? '');
  if (handy && externi) return 'tandem-s-handy-a-externi-kamerou';
  if (handy) return 'tandem-s-handy-kamerou';
  return externi ? 'tandem-s-kamerou-a-foto' : 'tandemovy-seskok';
}

const ENTITY = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ', '#039': "'" };
const cisty = (text) =>
  String(text ?? '').replace(/&(amp|quot|lt|gt|nbsp|#039);/g, (_, e) => ENTITY[e]).trim() || null;

const poznamka = (radek, kupujici) =>
  [cisty(radek.popis), cisty(radek.poznamka), kupujici && 'kontakt je na kupujícího']
    .filter(Boolean).join('; ').slice(0, MAX_POZNAMKA) || null;

/**
 * @param {object[]} p.vouchery  řádky callendar_order s termínem a objednávkou
 * @param {object[]} p.terminy   řádky callendar s termínem ode dne zálohy dál
 * @param {string} p.keDni       den zálohy
 */
export function sestavPrevod({ vouchery, terminy, keDni }) {
  const vynechane = [];
  const vynech = (co, radek, duvod) => vynechane.push({ co, stare_id: radek.id, kod: radek.kod ?? '', duvod });

  const prevedeneTerminy = [];
  for (const t of terminy) {
    const slug = { [PROGRAM_TANDEM]: 'tandemovy-seskok', [PROGRAM_VYCVIK]: 'vycvik-s-1-seskokem' }[t.program];
    if (!slug) vynech('termin', t, 'není to tandem ani výcvik, založit ručně');
    else {
      prevedeneTerminy.push({
        stare_id: t.id, slug, datum: t.datum,
        // Místa blokovaná správcem se z kapacity odečtou, důvod blokace starý web nezná.
        kapacita: Math.max(0, (t.kapacita ?? 0) - (t.blokovano ?? 0)),
      });
    }
  }
  const znameTerminy = new Set(prevedeneTerminy.map((t) => t.stare_id));

  const pocetKodu = new Map();
  const klic = (v) => `${prodejce(v)[0]}|${prectiKod(v.kod)}`;
  for (const v of vouchery) pocetKodu.set(klic(v), (pocetKodu.get(klic(v)) ?? 0) + 1);

  const prevedene = [];
  for (const v of vouchery) {
    const { stav, duvod } = stavVoucheru(v, keDni);
    if (stav === 'pouzity' || stav === 'prosly') continue;
    if (stav === 'nejasny') {
      if (!v.plati_do || v.plati_do >= keDni) vynech('voucher', v, duvod);
      continue;
    }
    const slug = sluzba(v);
    const kod = prectiKod(v.kod);
    if (!slug) { vynech('voucher', v, 'služba v nové nabídce není'); continue; }
    if (!kod || pocetKodu.get(klic(v)) > 1) { vynech('voucher', v, 'kód není jednoznačný'); continue; }
    if (stav === 'rezervovany' && !znameTerminy.has(v.termin_id)) {
      vynech('voucher', v, 'rezervace je na termínu, který se nepřevádí');
      continue;
    }
    const [nazev, prodavajici] = prodejce(v);
    const vlastni = cisty([v.jmeno, v.prijmeni].filter(Boolean).join(' '));
    const kupujici = !vlastni && Boolean(cisty(v.kupujici_jmeno));
    prevedene.push({
      stare_id: v.id, kod, prodejce: nazev, prodavajici, slug,
      platnost_do: v.plati_do ?? null,
      jmeno: vlastni ?? cisty(v.kupujici_jmeno),
      telefon: cisty(kupujici ? v.kupujici_telefon : v.telefon),
      email: cisty(kupujici ? v.kupujici_email : v.email)?.toLowerCase() ?? null,
      poznamka: poznamka(v, kupujici),
      termin_stare_id: stav === 'rezervovany' ? v.termin_id : null,
      rezervovano: stav === 'rezervovany' ? formatujDatum(v.rezervovano) : null,
    });
  }
  return { terminy: prevedeneTerminy, vouchery: prevedene, vynechane };
}

/** Posune data o celé týdny, aby zkouška se starou zálohou měla co převádět a sedly dny v týdnu. */
export function posunData({ terminy, vouchery }, dni) {
  const posun = (d) => (d ? oDniDal(d, dni) : d);
  return {
    terminy: terminy.map((t) => ({ ...t, datum: posun(t.datum) })),
    vouchery: vouchery.map((v) => ({ ...v, platnost_do: posun(v.platnost_do) })),
  };
}

/**
 * Nahradí jména, kontakty, poznámky i kódy smyšlenými. Kód drží tvar, ale
 * skutečný voucher se z něj odvodit nedá: klíč vzniká při každém běhu znovu.
 */
export function nahradOsobniUdaje({ terminy, vouchery }) {
  const tajemstvi = crypto.randomBytes(32);
  const pouzite = new Set(vouchery.map((v) => v.kod));
  const smysleny = (kod) => {
    for (let pokus = 0; ; pokus += 1) {
      const otisk = crypto.createHmac('sha512', tajemstvi).update(`${pokus}|${kod}`).digest();
      const novy = [...kod].map((z, i) => (/\d/.test(z)
        ? String(otisk[i] % 10) : String.fromCharCode(65 + (otisk[i] % 26)))).join('');
      if (!pouzite.has(novy)) { pouzite.add(novy); return novy; }
    }
  };
  return {
    terminy,
    vouchery: vouchery.map((v, i) => ({
      ...v,
      kod: smysleny(v.kod),
      jmeno: v.jmeno && `Zkušební zákazník ${i + 1}`,
      email: v.email && `zkusebni-${i + 1}@example.invalid`,
      telefon: v.telefon && `+420 000 000 ${String(i + 1).padStart(3, '0')}`,
      poznamka: v.poznamka && 'Zkušební poznámka',
    })),
  };
}
