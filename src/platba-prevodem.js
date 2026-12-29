// src/platba-prevodem.js
//
// Platební údaje pro převod: účet z nastavení, variabilní symbol odvozený
// z čísla objednávky a QR platba (formát SPAYD, https://qr-platba.cz).
//
// Dokud v nastavení chybí účet i IBAN, vrací se null a web místo platby řekne,
// že se ozveme. Vymyšlené nebo neúplné údaje se nesmí ukázat nikdy.

import QRCode from 'qrcode';
import { nactiNastaveni } from './nastaveni.js';
import { koruny } from './castka.js';

const DELKA_CESKEHO_IBAN = 24;

/** Kontrola IBAN podle ISO 13616 (zbytek po dělení 97 musí být 1). */
export function jePlatnyIban(iban) {
  const cisty = String(iban ?? '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(cisty)) return false;
  if (cisty.startsWith('CZ') && cisty.length !== DELKA_CESKEHO_IBAN) return false;

  const cislice = (cisty.slice(4) + cisty.slice(0, 4))
    .replace(/[A-Z]/g, (pismeno) => String(pismeno.charCodeAt(0) - 55));
  return BigInt(cislice) % 97n === 1n;
}

/**
 * Přihláška LSD-2026-0042 má symbol 20260042, poukaz POU-2026-0042 pak
 * 920260042 - jinak by dvě různé platby nesly stejné číslo.
 */
export function variabilniSymbol(cislo) {
  const cislice = String(cislo).replace(/\D/g, '');
  return String(cislo).startsWith('POU-') ? `9${cislice}` : cislice;
}

export function retezecSpayd({ iban, castkaHal, vs, zprava }) {
  const castka = `${Math.floor(castkaHal / 100)}.${String(castkaHal % 100).padStart(2, '0')}`;
  // Hvězdička odděluje pole, ve zprávě proto být nesmí.
  const text = zprava.replace(/\*/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 60);
  return `SPD*1.0*ACC:${iban}*AM:${castka}*CC:CZK*X-VS:${vs}*MSG:${text}`;
}

async function ucetSpolku() {
  const nastaveni = await nactiNastaveni();
  const ucet = String(nastaveni['spolek.bankovni_ucet'] ?? '').trim();
  const iban = String(nastaveni['spolek.iban'] ?? '').replace(/\s/g, '').toUpperCase();
  return { ucet: ucet || null, iban: jePlatnyIban(iban) ? iban : null };
}

/** Bez účtu v nastavení nemá web kam poslat peníze a nesmí to slibovat. */
export async function lzePlatitPrevodem() {
  const { ucet, iban } = await ucetSpolku();
  return Boolean(ucet || iban);
}

/**
 * @param {object} p
 * @param {string} p.cislo      číslo přihlášky nebo poukazu
 * @param {number} p.castkaHal
 * @returns {Promise<null | { ucet, iban, vs, castka_hal, qr_svg }>}
 */
export async function platebniUdaje({ cislo, castkaHal }) {
  if (!(castkaHal > 0)) return null;

  const { ucet, iban } = await ucetSpolku();
  if (!ucet && !iban) return null;

  const vs = variabilniSymbol(cislo);
  return {
    ucet,
    iban,
    vs,
    castka_hal: castkaHal,
    qr_svg: iban
      ? await QRCode.toString(
          retezecSpayd({ iban, castkaHal, vs, zprava: `LSD ${cislo}` }),
          { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }
        )
      : null,
  };
}

export function vetaOPlatbe(platba) {
  if (!platba) return '';
  return `Zaplatit můžete převodem na účet ${platba.ucet ?? platba.iban}, ` +
    `variabilní symbol ${platba.vs}, částka ${koruny(platba.castka_hal)}.`;
}
