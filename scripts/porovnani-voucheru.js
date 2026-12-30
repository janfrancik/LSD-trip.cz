// scripts/porovnani-voucheru.js
//
// Pravidla, podle kterých se kódy od prodejce porovnají s vouchery ze starého
// webu (tabulka callendar_order). Bez databáze a souborů, ať jdou otestovat.

import { prectiKod } from '../src/poukazy.js';

export const STAVY = ['pouzity', 'rezervovany', 'volny', 'prosly', 'nejasny', 'neznamy'];

/**
 * Stav voucheru ke dni zálohy. Starý web nezapisoval, že člověk opravdu
 * skočil, jen termín, na který se s kódem přihlásil. Při zrušení termínu
 * správce termín odebral, takže voucher bez termínu použitý není.
 */
export function stavVoucheru(radek, keDni) {
  if (radek.ma_termin) {
    if (radek.termin_datum) {
      return radek.termin_datum < keDni
        ? { stav: 'pouzity', duvod: 'termín už proběhl' }
        : { stav: 'rezervovany', duvod: 'termín teprve bude' };
    }
    const roky = String(radek.termin_text ?? '').match(/\d{4}/g);
    if (roky && Math.max(...roky.map(Number)) < Number(keDni.slice(0, 4))) {
      return { stav: 'pouzity', duvod: 'termín proběhl v dřívějším roce' };
    }
    return { stav: 'nejasny', duvod: 'u termínu chybí datum' };
  }
  if (!radek.schvaleny) return { stav: 'nejasny', duvod: 'voucher nebyl schválený' };
  if (!radek.plati_do) return { stav: 'nejasny', duvod: 'chybí platnost' };
  return radek.plati_do < keDni
    ? { stav: 'prosly', duvod: 'platnost skončila' }
    : { stav: 'volny', duvod: 'bez termínu a v platnosti' };
}

/** Tvar kódu bez jeho obsahu: 9 je číslice, A písmeno. */
const tvarKodu = (kod) => kod.replace(/[A-Z]/g, 'A').replace(/\d/g, '9');
/** U kódů s písmeny na náhodných místech rozhoduje délka, ne pozice písmen. */
const druhKodu = (kod) => (/^\d+[A-Z]\d{3}$/.test(kod) ? tvarKodu(kod) : `${kod.length} znaků`);

/**
 * @param {string[]} p.kody        kódy ze souboru prodejce, už bez pomlček
 * @param {object[]} p.stare       vouchery ze starého webu
 * @param {Set<string>} p.zHistorie  kódy, které se objevily v historii úprav
 * @param {string} p.keDni         den zálohy, RRRR-MM-DD
 */
export function porovnej({ kody, stare, zHistorie, keDni }) {
  const podleKodu = new Map();
  for (const radek of stare) {
    const kod = prectiKod(radek.kod);
    const zaznam = {
      kod, ...stavVoucheru(radek, keDni),
      program: radek.program, prodejce: radek.prodejce, plati_do: radek.plati_do,
      termin: radek.termin_datum ?? radek.termin_text ?? null,
    };
    // Dva kódy, které se liší jen pomlčkami, nejde rozlišit.
    podleKodu.set(kod, podleKodu.has(kod)
      ? { ...zaznam, stav: 'nejasny', duvod: 'kód je ve starém webu vícekrát' }
      : zaznam);
  }

  const zeSouboru = kody.map((kod) => podleKodu.get(kod) ?? (zHistorie.has(kod)
    ? { kod, stav: 'nejasny', duvod: 've starém webu byl, ale někdo ho smazal nebo přepsal' }
    : { kod, stav: 'neznamy', duvod: 'starý web ho nezná' }));

  const vSouboru = new Set(kody);
  const jenVeStarem = [...podleKodu.values()].filter((v) => !vSouboru.has(v.kod)
    && (['volny', 'rezervovany'].includes(v.stav)
      || (v.stav === 'nejasny' && (!v.plati_do || v.plati_do >= keDni))));

  const druhySouboru = new Set(kody.map(druhKodu));
  const druhyStare = new Set([...podleKodu.keys()].map(druhKodu));
  return {
    zeSouboru,
    jenVeStarem,
    shodnych: zeSouboru.filter((v) => podleKodu.has(v.kod)).length,
    neznameDruhy: [...druhySouboru].filter((d) => !druhyStare.has(d)),
  };
}

export function pocty(vouchery) {
  return Object.fromEntries(STAVY.map((s) => [s, vouchery.filter((v) => v.stav === s).length]));
}
