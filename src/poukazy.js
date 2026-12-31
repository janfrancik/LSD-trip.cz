// src/poukazy.js
//
// Dárkové poukazy: objednávka, zaplacení, uplatnění. Jedno místo pro web
// i administraci.
//
// Stav se mění vždy pod zámkem řádku a vedle něj vzniká pohyb
// (`poukaz_pohyby`), který se už nikdy nepřepisuje. Kód k uplatnění vzniká až
// zaplacením - nezaplacený poukaz tak nemá co uplatnit.

import crypto from 'node:crypto';
import pool from './db.js';
import config from './config.js';
import { chybaKonflikt, chybaNenalezeno } from './chyby.js';
import { isoDatum, sklon, datum as formatujDatum } from './cas.js';
import { hodnota, nactiNastaveni } from './nastaveni.js';
import { koruny } from './castka.js';
import { najdiNeboZalozZakaznika } from './zakaznici.js';
import { platebniUdaje, vetaOPlatbe } from './platba-prevodem.js';
import { prodavajiciZaznamu, souhlasKUlozeni } from './prodavajici.js';
import {
  nactiPlatneAkce, sAkci, akceProWeb, zaznamAkce, overOcekavanouCenu,
} from './promo-akce.js';
import { posliZeSablony, jeInterni } from './email/sablony.js';

export const STAVY_POUKAZU = ['objednany', 'zaplaceny', 'uplatneny', 'storno'];
export const ZPUSOBY_PLATBY = ['prevod', 'hotove', 'karta'];
export const MAX_OSOB = 10;

// Bez 0/O a 1/I: kód se opisuje z papíru a diktuje po telefonu.
const ABECEDA_KODU = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DELKA_KODU = 8;

function novyKod() {
  return Array.from({ length: DELKA_KODU }, () =>
    ABECEDA_KODU[crypto.randomInt(ABECEDA_KODU.length)]).join('');
}

export function prectiKod(text) {
  return String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatujKod(kod) {
  return kod ? `${kod.slice(0, 4)}-${kod.slice(4)}` : null;
}

export function jeProsly(poukaz) {
  return poukaz.stav === 'zaplaceny' && String(poukaz.platnost_do).slice(0, 10) < isoDatum(new Date());
}

export function popisPoukazu(poukaz) {
  const osob = poukaz.pocet_osob;
  return osob === 1
    ? poukaz.nazev_snapshot
    : `${poukaz.nazev_snapshot} pro ${osob} ${sklon(osob, 'osobu', 'osoby', 'osob')}`;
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

async function zapisPohyb(spojeni, poukazId, typ, udaje = {}) {
  await spojeni.query(
    `INSERT INTO poukaz_pohyby
       (poukaz_id, typ, castka_hal, zpusob_platby, rezervace_id, poznamka, uzivatel_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      poukazId, typ, udaje.castkaHal ?? 0, udaje.zpusobPlatby ?? null,
      udaje.rezervaceId ?? null, udaje.poznamka ?? null, udaje.uzivatelId ?? null,
    ]
  );
}

async function zamkni(spojeni, id) {
  const [[poukaz]] = await spojeni.query('SELECT * FROM poukazy WHERE id = ? FOR UPDATE', [id]);
  if (!poukaz) throw chybaNenalezeno('Poukaz nenalezen.');
  return poukaz;
}

// ------------------------------------------------------------------ nabídka

const KDE_NABIDKA = `
  p.aktivni = 1 AND p.smazano_at IS NULL AND p.poukaz_prodej = 1
  AND p.typ IN ('tandem','kurz','poukaz')
  AND p.cena_na_dotaz = 0 AND p.cena_hal > 0`;

/** Na co se dá koupit poukaz. Pořadí: tandemy, výcvik, kurzy. */
export async function nactiNabidkuPoukazu() {
  const [rows] = await pool.query(
    `SELECT p.id, p.slug, p.typ, p.nazev, p.perex, p.cena_hal, p.prodavajici
       FROM produkty p
      WHERE ${KDE_NABIDKA}
      ORDER BY FIELD(p.typ, 'tandem', 'poukaz', 'kurz'), p.poradi, p.nazev`
  );
  const platne = await nactiPlatneAkce();
  return Promise.all(rows.map(async (p) => {
    const { cena_hal, akce } = sAkci(p, platne);
    return { ...p, cena_hal, akce: await akceProWeb(akce), prodavajici: prodavajiciZaznamu(p) };
  }));
}

// ---------------------------------------------------------------- objednávka

/**
 * Založí poukaz. Stejný `klic` podruhé vrátí původní objednávku, ať klikl
 * člověk dvakrát nebo se požadavek zopakoval po výpadku sítě.
 *
 * @param {object} p
 * @param {string} p.klic        UUID z formuláře
 * @param {string} p.slug        produkt, na který poukaz je
 * @param {number} p.pocetOsob
 * @param {object} p.kontakt     { jmeno, email, telefon }
 * @param {number} [p.ocekavanaCena] cena za osobu, kterou měl zákazník na obrazovce
 * @param {string} [p.zpusobPlatby] vyplněný = rovnou zaplaceno (jen administrace)
 */
export async function zalozPoukaz({
  klic, slug, pocetOsob, kontakt, proKoho = null, vzkaz = null,
  souhlas = false, zdroj = 'web', ocekavanaCena = null, zpusobPlatby = null, uzivatelId = null,
}) {
  const nastaveni = await nactiNastaveni();
  const splatnostDni = nastaveni['rezervace.splatnost_dni'];
  const platnostMesicu = nastaveni['poukazy.platnost_mesicu'];

  try {
    return await vTransakci(async (spojeni) => {
      const puvodni = await najdiPodleKlice(spojeni, klic, slug, pocetOsob);
      if (puvodni) return { id: puvodni.id, novy: false };

      const [[produkt]] = await spojeni.query(
        `SELECT p.id, p.typ, p.nazev, p.cena_hal, p.prodavajici, s.procento AS dph_procento
           FROM produkty p LEFT JOIN dph_sazby s ON s.id = p.dph_sazba_id
          WHERE p.slug = ? AND ${KDE_NABIDKA}`,
        [slug]
      );
      if (!produkt) throw chybaKonflikt('Tenhle poukaz už není v nabídce. Vyber prosím jiný.');

      const { cena_hal: cenaZaOsobu, akce } = sAkci(produkt, await nactiPlatneAkce(spojeni));
      overOcekavanouCenu(ocekavanaCena, cenaZaOsobu);
      const promo = zaznamAkce(akce);

      const prodavajici = prodavajiciZaznamu(produkt);
      const textSouhlasu = souhlasKUlozeni(
        nastaveni['souhlasy.gdpr_poukaz_text'], nastaveni['souhlasy.vop_odkaz']
      );
      const zakaznikId = await najdiNeboZalozZakaznika(spojeni, kontakt);
      const ted = new Date();
      const [vlozeno] = await spojeni.query(
        `INSERT INTO poukazy
           (verejny_token, klic_odeslani, zakaznik_id, produkt_id, nazev_snapshot,
            pocet_osob, cena_hal, dph_procento, prodavajici, pro_koho, vzkaz, zdroj, splatnost,
            souhlas_vop_at, souhlas_vop_text, souhlas_gdpr_at, souhlas_gdpr_text, vytvoril_id,
            promo_akce_id, promo_akce_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 DATE_ADD(?, INTERVAL ? DAY), ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomBytes(16).toString('hex'), klic, zakaznikId, produkt.id, produkt.nazev,
          pocetOsob, cenaZaOsobu * pocetOsob, produkt.dph_procento, prodavajici, proKoho, vzkaz, zdroj,
          isoDatum(ted), splatnostDni,
          // Kupující odklikává jednu větu, která kryje podmínky i osobní údaje.
          souhlas ? ted : null, souhlas ? textSouhlasu : null,
          souhlas ? ted : null, souhlas ? textSouhlasu : null,
          uzivatelId, promo.id, promo.text,
        ]
      );
      const id = vlozeno.insertId;
      const cislo = `POU-${isoDatum(ted).slice(0, 4)}-${String(id).padStart(4, '0')}`;
      await spojeni.query('UPDATE poukazy SET cislo = ? WHERE id = ?', [cislo, id]);
      await zapisPohyb(spojeni, id, 'objednavka', { uzivatelId });

      if (zpusobPlatby) {
        await zaplat(spojeni, await zamkni(spojeni, id), { zpusobPlatby, platnostMesicu, uzivatelId });
      }
      return { id, novy: true };
    });
  } catch (chyba) {
    // Dvě stejná odeslání naráz: druhé narazí na jedinečný klíč a dostane
    // objednávku, kterou založilo to první.
    if (chyba.code !== 'ER_DUP_ENTRY') throw chyba;
    const puvodni = await najdiPodleKlice(pool, klic, slug, pocetOsob);
    if (!puvodni) throw chyba;
    return { id: puvodni.id, novy: false };
  }
}

async function najdiPodleKlice(spojeni, klic, slug, pocetOsob) {
  const [[poukaz]] = await spojeni.query(
    `SELECT v.id, v.pocet_osob, p.slug FROM poukazy v
       JOIN produkty p ON p.id = v.produkt_id WHERE v.klic_odeslani = ?`,
    [klic]
  );
  if (poukaz && (poukaz.slug !== slug || poukaz.pocet_osob !== pocetOsob)) {
    throw chybaKonflikt('Tahle objednávka už odešla. Pro další poukaz prosím obnov stránku.');
  }
  return poukaz ?? null;
}

// ------------------------------------------------------------------- platba

async function zaplat(spojeni, poukaz, { zpusobPlatby, platnostMesicu, uzivatelId }) {
  const [vysledek] = await spojeni.query(
    `UPDATE poukazy
        SET stav = 'zaplaceny', kod = ?, zaplaceno_at = NOW(),
            platnost_do = DATE_ADD(?, INTERVAL ? MONTH)
      WHERE id = ? AND stav = 'objednany'`,
    [novyKod(), isoDatum(new Date()), platnostMesicu, poukaz.id]
  );
  if (vysledek.affectedRows !== 1) throw chybaKonflikt('Poukaz už na zaplacení nečeká.');
  await zapisPohyb(spojeni, poukaz.id, 'platba', {
    castkaHal: poukaz.cena_hal, zpusobPlatby, uzivatelId,
  });
}

export async function oznacZaplaceny(id, { zpusobPlatby, uzivatelId }) {
  const platnostMesicu = await hodnota('poukazy.platnost_mesicu');
  await vTransakci(async (spojeni) =>
    zaplat(spojeni, await zamkni(spojeni, id), { zpusobPlatby, platnostMesicu, uzivatelId }));
}

// --------------------------------------------------------------- uplatnění

// Neexistující, nezaplacený, použitý i prošlý kód dostanou stejnou odpověď.
function chybaNeplatnyKod() {
  const text = 'Tenhle kód poukazu teď uplatnit nejde. Zkontroluj ho, nebo nám zavolej.';
  return chybaKonflikt(text, { poukaz_kod: text });
}

/**
 * Najde poukaz k přihlášce a zamkne ho do konce transakce volajícího.
 * Kdo druhý použije týž kód, počká a uvidí ho už uplatněný.
 */
export async function zamkniPoukazKUplatneni(spojeni, text, { produkt, pocetOsob }) {
  const [[poukaz]] = await spojeni.query(
    `SELECT v.*, p.typ AS produkt_typ, p.cena_hal AS produkt_cena_hal
       FROM poukazy v JOIN produkty p ON p.id = v.produkt_id
      WHERE v.kod = ? FOR UPDATE`,
    [prectiKod(text)]
  );
  if (!poukaz || poukaz.stav !== 'zaplaceny' || jeProsly(poukaz)) throw chybaNeplatnyKod();

  const jinyTandem = poukaz.produkt_typ === 'tandem' && produkt.typ === 'tandem';
  if (poukaz.produkt_id !== produkt.id && !jinyTandem) {
    const zprava = `Poukaz je na „${poukaz.nazev_snapshot}“. Tady ho uplatnit nejde, ozvi se nám.`;
    throw chybaKonflikt(zprava, { poukaz_kod: zprava });
  }
  if (pocetOsob < poukaz.pocet_osob) {
    const zprava = `Poukaz je pro ${poukaz.pocet_osob} lidi a uplatní se celý najednou. ` +
      'Přidej prosím všechny účastníky, nebo nám zavolej.';
    throw chybaKonflikt(zprava, { poukaz_kod: zprava });
  }
  return poukaz;
}

/**
 * Kolik poukaz z ceny pokryje. Na stejný zážitek platí celý, i když mezitím
 * zdražil. Na jiný tandem pokryje dnešní cenu toho svého, zbytek se doplácí.
 */
export function slevaZPoukazu(poukaz, { produktId, cenaZaOsobu }) {
  const naOsobu = poukaz.produkt_id === produktId
    ? cenaZaOsobu
    : Math.min(cenaZaOsobu, poukaz.produkt_cena_hal ?? 0);
  return naOsobu * poukaz.pocet_osob;
}

export async function uplatniNaPrihlasku(spojeni, poukaz, { rezervaceId, uzivatelId = null }) {
  const [vysledek] = await spojeni.query(
    `UPDATE poukazy SET stav = 'uplatneny', uplatneno_at = NOW(), rezervace_id = ?
      WHERE id = ? AND stav = 'zaplaceny'`,
    [rezervaceId, poukaz.id]
  );
  if (vysledek.affectedRows !== 1) throw chybaNeplatnyKod();
  await zapisPohyb(spojeni, poukaz.id, 'uplatneni', { rezervaceId, uzivatelId });
}

/**
 * Přihláška padla (storno, smazání), poukaz se vrací k dalšímu použití.
 * U přihlášky zároveň zmizí sleva, při oživení ji vrací uplatniVracenyPoukaz.
 */
export async function vratPoukazZPrihlasky(spojeni, rezervaceId, uzivatelId = null) {
  const [poukazy] = await spojeni.query(
    `SELECT id, cislo FROM poukazy WHERE rezervace_id = ? AND stav = 'uplatneny' FOR UPDATE`,
    [rezervaceId]
  );
  for (const poukaz of poukazy) {
    await spojeni.query(
      `UPDATE poukazy SET stav = 'zaplaceny', uplatneno_at = NULL, rezervace_id = NULL WHERE id = ?`,
      [poukaz.id]
    );
    await zapisPohyb(spojeni, poukaz.id, 'vraceni', { rezervaceId, uzivatelId });
    await spojeni.query(
      `INSERT INTO rezervace_polozky (rezervace_id, typ, entita_id, nazev_snapshot, cena_jed_hal, celkem_hal)
       SELECT id, 'sleva', ?, ?, sleva_hal, sleva_hal FROM rezervace WHERE id = ?`,
      [poukaz.id, `Vrácený poukaz ${poukaz.cislo}`, rezervaceId]
    );
    await spojeni.query(
      'UPDATE rezervace SET sleva_hal = 0, k_uhrade_hal = cena_hal WHERE id = ?',
      [rezervaceId]
    );
  }
  return poukazy.length;
}

/**
 * Přihláška se vrací mezi živé: poukaz, který se jí při stornu vrátil, se
 * uplatní znovu za stejnou částku. Když ho mezitím použil někdo jiný nebo
 * propadl, přihláška zůstane k zaplacení a volající to má říct obsluze.
 *
 * @returns {Promise<null | { cislo: string, uplatneno: boolean }>} null, když přihláška žádný poukaz neměla
 */
export async function uplatniVracenyPoukaz(spojeni, rezervaceId, uzivatelId = null) {
  const [[polozka]] = await spojeni.query(
    `SELECT entita_id AS poukaz_id, celkem_hal FROM rezervace_polozky
      WHERE rezervace_id = ? AND typ = 'sleva' AND entita_id IS NOT NULL
      ORDER BY id DESC LIMIT 1`,
    [rezervaceId]
  );
  // Záporná poslední sleva znamená, že poukaz na přihlášce pořád je.
  if (!polozka || polozka.celkem_hal <= 0) return null;

  const poukaz = await zamkni(spojeni, polozka.poukaz_id);
  if (poukaz.stav !== 'zaplaceny' || jeProsly(poukaz)) {
    return { cislo: poukaz.cislo, uplatneno: false };
  }

  await uplatniNaPrihlasku(spojeni, poukaz, { rezervaceId, uzivatelId });
  await spojeni.query(
    `UPDATE rezervace SET sleva_hal = LEAST(?, cena_hal), k_uhrade_hal = cena_hal - LEAST(?, cena_hal)
      WHERE id = ?`,
    [polozka.celkem_hal, polozka.celkem_hal, rezervaceId]
  );
  await spojeni.query(
    `INSERT INTO rezervace_polozky (rezervace_id, typ, entita_id, nazev_snapshot, cena_jed_hal, celkem_hal)
     SELECT id, 'sleva', ?, ?, -sleva_hal, -sleva_hal FROM rezervace WHERE id = ?`,
    [poukaz.id, `Dárkový poukaz ${poukaz.cislo}`, rezervaceId]
  );
  return { cislo: poukaz.cislo, uplatneno: true };
}

// --------------------------------------------------------- ruční zásahy

/** Uplatnění mimo přihlášku: člověk přišel s papírem na letiště. */
export async function uplatniRucne(id, { poznamka, uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const poukaz = await zamkni(spojeni, id);
    if (poukaz.stav !== 'zaplaceny') throw chybaKonflikt('Uplatnit jde jen zaplacený poukaz.');
    if (jeProsly(poukaz)) {
      throw chybaKonflikt('Poukaz už neplatí. Když ho chceš uznat, nejdřív mu prodluž platnost.');
    }
    await spojeni.query(
      `UPDATE poukazy SET stav = 'uplatneny', uplatneno_at = NOW() WHERE id = ?`, [id]
    );
    await zapisPohyb(spojeni, id, 'uplatneni', { poznamka, uzivatelId });
  });
}

export async function vratRucne(id, { uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const poukaz = await zamkni(spojeni, id);
    if (poukaz.stav !== 'uplatneny') throw chybaKonflikt('Poukaz není uplatněný.');
    if (poukaz.rezervace_id) {
      throw chybaKonflikt('Poukaz je uplatněný na přihlášce. Vrátí se sám, když ji stornuješ.');
    }
    await spojeni.query(
      `UPDATE poukazy SET stav = 'zaplaceny', uplatneno_at = NULL WHERE id = ?`, [id]
    );
    await zapisPohyb(spojeni, id, 'vraceni', { uzivatelId });
  });
}

export async function prodluz(id, { platnostDo, uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const poukaz = await zamkni(spojeni, id);
    if (poukaz.stav !== 'zaplaceny') throw chybaKonflikt('Prodloužit jde jen zaplacený poukaz.');
    const dosud = String(poukaz.platnost_do).slice(0, 10);
    if (platnostDo <= dosud || platnostDo < isoDatum(new Date())) {
      const zprava = 'Nové datum musí být pozdější než dosavadní platnost i dnešek.';
      throw chybaKonflikt(zprava, { platnost_do: zprava });
    }
    await spojeni.query('UPDATE poukazy SET platnost_do = ? WHERE id = ?', [platnostDo, id]);
    await zapisPohyb(spojeni, id, 'prodlouzeni', {
      poznamka: `${formatujDatum(dosud)} → ${formatujDatum(platnostDo)}`, uzivatelId,
    });
  });
}

export async function stornuj(id, { duvod, uzivatelId }) {
  await vTransakci(async (spojeni) => {
    const poukaz = await zamkni(spojeni, id);
    if (!['objednany', 'zaplaceny'].includes(poukaz.stav)) {
      throw chybaKonflikt('Uplatněný ani už stornovaný poukaz stornovat nejde.');
    }
    await spojeni.query(`UPDATE poukazy SET stav = 'storno' WHERE id = ?`, [id]);
    await zapisPohyb(spojeni, id, 'storno', {
      // Zaplacený poukaz: záporná částka je to, co se má kupujícímu vrátit.
      castkaHal: poukaz.stav === 'zaplaceny' ? -poukaz.cena_hal : 0,
      poznamka: duvod, uzivatelId,
    });
  });
}

// -------------------------------------------------------------------- čtení

const VYBER = `
  SELECT v.*, z.jmeno AS zakaznik_jmeno, z.email AS zakaznik_email,
         z.telefon AS zakaznik_telefon, p.typ AS produkt_typ, p.slug AS produkt_slug,
         r.kod AS rezervace_kod
    FROM poukazy v
    JOIN zakaznici z ON z.id = v.zakaznik_id
    JOIN produkty p ON p.id = v.produkt_id
    LEFT JOIN rezervace r ON r.id = v.rezervace_id`;

export async function nactiPoukaz(id) {
  const [[poukaz]] = await pool.query(`${VYBER} WHERE v.id = ?`, [id]);
  return poukaz ?? null;
}

export async function nactiPoukazProKupujiciho(cislo, token) {
  const [[poukaz]] = await pool.query(`${VYBER} WHERE v.cislo = ?`, [cislo]);
  return poukaz && poukaz.verejny_token === token ? poukaz : null;
}

/** Kam poukaz zaplatit. Null = není co, nebo není kam. */
export async function platbaPoukazu(poukaz) {
  if (poukaz.stav !== 'objednany') return null;
  return platebniUdaje({
    cislo: poukaz.cislo, castkaHal: poukaz.cena_hal, prodavajici: prodavajiciZaznamu(poukaz),
  });
}

export function odkazNaPoukaz(poukaz) {
  return `/poukaz/${poukaz.cislo}?t=${poukaz.verejny_token}`;
}

// ------------------------------------------------------------------ e-maily

/** Vrací výsledek odeslání, nebo null. Chyba e-mailu nesmí shodit prodej. */
export async function posliOPoukazu(klic, poukaz, { prijemce = poukaz.zakaznik_email } = {}) {
  try {
    const platba = await platbaPoukazu(poukaz);
    return await posliZeSablony(klic, {
      prijemce,
      odpovedetNa: jeInterni(klic) ? poukaz.zakaznik_email : null,
      data: {
        jmeno: poukaz.zakaznik_jmeno,
        email: poukaz.zakaznik_email ?? '',
        telefon: poukaz.zakaznik_telefon ?? '',
        poukaz: popisPoukazu(poukaz),
        cena: koruny(poukaz.cena_hal),
        cislo: poukaz.cislo,
        kod: formatujKod(poukaz.kod) ?? '',
        platnost: poukaz.platnost_do ? formatujDatum(poukaz.platnost_do) : '',
        platba: vetaOPlatbe(platba),
        odkaz: config.url(odkazNaPoukaz(poukaz)),
        odkaz_admin: config.url(`/admin/poukazy/${poukaz.id}`),
      },
      vazby: { zakaznikId: poukaz.zakaznik_id },
    });
  } catch (chyba) {
    console.error(`[poukazy] e-mail ${klic} k ${poukaz.cislo} neodešel:`, chyba.message);
    return null;
  }
}
