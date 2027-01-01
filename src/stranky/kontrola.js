// src/stranky/kontrola.js
//
// Kontrola obsahu stránky podle registru. Koncept se ukládá při psaní, takže
// smí být nedopsaný; hlídá se u něj jen tvar a délka. Úplnost se kontroluje
// až při zveřejnění (`prisne`).
//
// Chyby mají klíč „sekce.<id>.<pole>“, u seznamů „sekce.<id>.<pole>.<pořadí>.<pole>“.
// Administrace podle něj chybu ukáže přímo u vstupu.

import { chybaSpatnyVstup } from '../chyby.js';
import { SEKCE, POLE_STRANKY, MAX_SEKCI, VESTAVENE_FOTKY } from './registr.js';
import { neznameUdaje } from './udaje.js';
import { adresyOdkazu, povolenaAdresa } from './odkazy.js';

const ID_SEKCE = /^[a-z0-9-]{1,40}$/;
const MAX_ALT = 255;
const jeObjekt = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function retezec(hodnota) {
  return typeof hodnota === 'string' ? hodnota.replace(/\r\n?/g, '\n').trim() : '';
}

function zkontrolujFotku(vstup, pole, klic, { prisne, chyby }) {
  const fotka = jeObjekt(vstup) ? vstup : {};
  const alt = retezec(fotka.alt);
  if (alt.length > MAX_ALT) chyby[klic] = `Popis fotky smí mít nejvýš ${MAX_ALT} znaků.`;

  let odkud = null;
  if (Number.isInteger(fotka.soubor_id) && fotka.soubor_id > 0) odkud = { soubor_id: fotka.soubor_id };
  else if (Object.hasOwn(VESTAVENE_FOTKY, fotka.vestavena)) odkud = { vestavena: fotka.vestavena };

  if (prisne && !odkud && pole.povinne) chyby[klic] = 'Přidej fotku.';
  if (prisne && odkud && !alt) chyby[klic] = 'Doplň popis, co je na fotce. Čtou ho čtečky pro nevidomé.';
  return odkud ? { ...odkud, alt } : null;
}

function zkontrolujText(vstup, pole, klic, { prisne, chyby }) {
  const hodnota = pole.typ === 'text' ? retezec(vstup) : retezec(vstup).replace(/\s*\n\s*/g, ' ');
  if (hodnota.length > pole.max) {
    chyby[klic] = `Text je dlouhý, vejde se ${pole.max} znaků a má jich ${hodnota.length}.`;
  }
  if (!prisne) return hodnota;

  if (pole.povinne && !hodnota) chyby[klic] = 'Tohle pole je potřeba vyplnit.';
  if (pole.typ === 'odkaz' && hodnota && !povolenaAdresa(hodnota)) {
    chyby[klic] = 'Adresa musí začínat lomítkem (/kontakt) nebo https://.';
  }
  if (pole.typ === 'text') {
    const spatna = adresyOdkazu(hodnota).find((a) => !povolenaAdresa(a));
    if (spatna) chyby[klic] = `Odkaz „${spatna}“ nefunguje. Adresa musí začínat lomítkem (/kontakt) nebo https://.`;
  }
  const [neznamy] = pole.udaje ? neznameUdaje(hodnota) : [];
  if (neznamy) chyby[klic] = `Údaj {${neznamy}} neznáme. Vlož ho znovu tlačítkem „Údaj z Nabídky“.`;
  return hodnota;
}

function zkontrolujSeznam(vstup, pole, klic, volby) {
  const polozky = Array.isArray(vstup) ? vstup : [];
  if (polozky.length > pole.max) {
    throw chybaSpatnyVstup(`${pole.popisek}: nejvýš ${pole.max}.`, { [klic]: `Nejvýš ${pole.max}.` });
  }
  if (volby.prisne && polozky.length < (pole.min ?? 0)) volby.chyby[klic] = 'Přidej aspoň jednu položku, nebo sekci skryj.';
  return polozky.map((p, i) => zkontrolujPole(pole.pole, p, `${klic}.${i}`, volby));
}

function zkontrolujPole(popis, vstup, predpona, volby) {
  const data = jeObjekt(vstup) ? vstup : {};
  const vysledek = {};
  for (const [jmeno, pole] of Object.entries(popis)) {
    const klic = `${predpona}.${jmeno}`;
    if (pole.typ === 'fotka') vysledek[jmeno] = zkontrolujFotku(data[jmeno], pole, klic, volby);
    else if (pole.typ === 'seznam') vysledek[jmeno] = zkontrolujSeznam(data[jmeno], pole, klic, volby);
    else if (pole.typ === 'vyber') {
      vysledek[jmeno] = Object.hasOwn(pole.moznosti, data[jmeno]) ? String(data[jmeno]) : pole.vychozi;
    } else vysledek[jmeno] = zkontrolujText(data[jmeno], pole, klic, volby);
  }
  return vysledek;
}

function zkontrolujSlozeni(stranka, sekce) {
  const typy = sekce.map((s) => s.typ);
  const ids = new Set(sekce.map((s) => s.id));

  if (ids.size !== sekce.length) throw chybaSpatnyVstup('Dvě sekce mají stejné označení. Načti stránku znovu.');
  if (stranka.pevna && typy.join() !== stranka.sekce.join()) {
    throw chybaSpatnyVstup('Na téhle stránce se dají měnit jen texty, ne pořadí a počet sekcí.');
  }
  for (const typ of stranka.sekce) {
    const pocet = typy.filter((t) => t === typ).length;
    if (SEKCE[typ].jednou && pocet > 1) {
      throw chybaSpatnyVstup(`Sekce „${SEKCE[typ].nazev}“ může být na stránce jen jednou.`);
    }
    const misto = SEKCE[typ].na_konci ? typy.at(-1) : typy[0];
    if (SEKCE[typ].povinna && misto !== typ) {
      throw chybaSpatnyVstup(`Stránka musí ${SEKCE[typ].na_konci ? 'končit' : 'začínat'} sekcí „${SEKCE[typ].nazev}“.`);
    }
  }
}

/** Vrátí obsah očištěný od neznámých polí, nebo vyhodí chybu s detaily po polích. */
export function zkontrolujObsah(stranka, vstup, { prisne = false } = {}) {
  if (!jeObjekt(vstup) || !Array.isArray(vstup.sekce)) throw chybaSpatnyVstup('Chybí obsah stránky.');
  if (vstup.sekce.length > MAX_SEKCI) throw chybaSpatnyVstup(`Stránka může mít nejvýš ${MAX_SEKCI} sekcí.`);

  const chyby = {};
  const sekce = vstup.sekce.map((s) => {
    if (!jeObjekt(s) || !ID_SEKCE.test(s.id) || !stranka.sekce.includes(s.typ)) {
      throw chybaSpatnyVstup('Na stránce je sekce, kterou neznáme. Načti stránku znovu.');
    }
    const skryta = s.skryta === true && !stranka.pevna && !SEKCE[s.typ].povinna;
    // Skrytá sekce na webu není, nedopsaná proto zveřejnění nebrání.
    const data = zkontrolujPole(SEKCE[s.typ].pole, s.data, `sekce.${s.id}`, { prisne: prisne && !skryta, chyby });
    return { id: s.id, typ: s.typ, skryta, data };
  });
  zkontrolujSlozeni(stranka, sekce);

  const obsah = {
    ...Object.fromEntries(Object.entries(stranka.pole_stranky ?? POLE_STRANKY).map(([jmeno, pole]) => [
      jmeno, zkontrolujText(vstup[jmeno], pole, `stranka.${jmeno}`, { prisne, chyby }),
    ])),
    sekce,
  };

  if (Object.keys(chyby).length) {
    throw chybaSpatnyVstup(prisne
      ? 'Ještě něco chybí. Oprav prosím označená místa a zveřejni stránku znovu.'
      : Object.values(chyby)[0], chyby);
  }
  return obsah;
}

/** Zavolá `prace({ sekce, pole, hodnota, klic })` pro každé pole s fotkou, i prázdné. */
export function projdiFotky(obsah, prace) {
  const projdi = (sekce, popis, data, predpona) => {
    for (const [jmeno, pole] of Object.entries(popis)) {
      const klic = `${predpona}.${jmeno}`;
      const hodnota = data[jmeno];
      if (pole.typ === 'fotka') prace({ sekce, pole, hodnota, klic });
      if (pole.typ === 'seznam') (hodnota ?? []).forEach((p, i) => projdi(sekce, pole.pole, p, `${klic}.${i}`));
    }
  };
  for (const s of obsah.sekce) projdi(s, SEKCE[s.typ].pole, s.data, `sekce.${s.id}`);
}

/** Id nahraných fotek, které stránka používá, včetně skrytých sekcí. */
export function fotkyObsahu(obsah) {
  const nalezene = new Map();
  projdiFotky(obsah, ({ hodnota, klic }) => {
    if (hodnota?.soubor_id) nalezene.set(hodnota.soubor_id, klic);
  });
  return nalezene;
}

/** Obsah bez fotek, které už nejsou mezi `existujici` (Set s id). */
export function bezSmazanychFotek(obsah, existujici) {
  return JSON.parse(JSON.stringify(obsah), (_, hodnota) =>
    (hodnota?.soubor_id && !existujici.has(hodnota.soubor_id) ? null : hodnota));
}
