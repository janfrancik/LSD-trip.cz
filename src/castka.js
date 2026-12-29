// src/castka.js

/** Haléře na "4 700 Kč". Mezery jsou pevné, částka se nesmí zalomit. */
export function koruny(hal) {
  const kc = String(Math.round((hal ?? 0) / 100));
  return `${kc.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0Kč`;
}
