// public/admin/assets/js/ikony.js
//
// Kreslené ikony administrace. Znaky z písma (◆ ▦ ⚿) vypadaly na každém
// telefonu jinak a některé systémy je kreslily jako barevné obrázky.

const TVARY = {
  prehled: '<path d="M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M9.5 20.5V14h5v6.5"/>',
  poptavky: '<path d="M20.5 11.5c0 4-3.8 7-8.5 7-1 0-2-.1-2.9-.4L4.5 20l1.3-3.4C4.3 15.3 3.5 13.5 3.5 11.5c0-4 3.8-7 8.5-7s8.5 3 8.5 7z"/><path d="M8.5 10h7M8.5 13.2h4.5"/>',
  prihlasky: '<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5V3.2h6v1.3"/><path d="m8.8 13 2.2 2.2 4.3-4.6"/>',
  poukazy: '<rect x="3.5" y="9" width="17" height="11.5" rx="2"/><path d="M3.5 13.5h17M12 9v11.5"/><path d="M12 9C8 9 6.5 7.5 7 5.7 7.6 3.8 11 4 12 9c1-5 4.4-5.2 5-3.3C17.5 7.5 16 9 12 9z"/>',
  vouchery: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5v2.2a2.3 2.3 0 0 0 0 4.6v2.2A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5v-2.2a2.3 2.3 0 0 0 0-4.6z"/><path d="M14.5 6v2M14.5 11v2M14.5 16v2"/>',
  terminy: '<rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M3.5 10.5h17M8 3.5v4M16 3.5v4"/><path d="M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 17.5h.01M12 17.5h.01"/>',
  nabidka: '<path d="M3.5 11.5C4 6.5 7.5 3.5 12 3.5s8 3 8.5 8c-1.7-1.4-4-1.4-5.7 0-1.7-1.4-3.9-1.4-5.6 0-1.7-1.4-4-1.4-5.7 0z"/><path d="m3.8 11.8 7.2 6.5M20.2 11.8 13 18.3M9.2 11.5l2.3 6.5M14.8 11.5 12.5 18"/><circle cx="12" cy="19.5" r="1.4"/>',
  akce: '<path d="M4 4.5h7.6L20 12.9a1.6 1.6 0 0 1 0 2.3L15.2 20a1.6 1.6 0 0 1-2.3 0L4 11.6z"/><circle cx="8.2" cy="8.6" r="1.2"/><path d="m11.2 14.6 3.6-3.6"/>',
  stranky: '<path d="M6.5 3.5h7.5l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5z"/><path d="M13.5 3.8v4.7h4.7M8.5 12.5h7M8.5 16h4.5"/>',
  galerie: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="8.7" cy="10" r="1.6"/><path d="m4 17 4.8-4 3.2 2.6 3.6-3.9 4.7 4.6"/>',
  emaily: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.7 7.5-5.7"/>',
  uzivatele: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5c.3-3.6 2.7-5.7 6-5.7s5.7 2.1 6 5.7"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.9M17.3 14.3c2.1.7 3.5 2.5 3.7 5.2"/>',
  nastaveni: '<path d="M4 7h9M17.5 7H20M4 12h2.5M11 12h9M4 17h9M17.5 17H20"/><circle cx="15.2" cy="7" r="2.2"/><circle cx="8.7" cy="12" r="2.2"/><circle cx="15.2" cy="17" r="2.2"/>',
  audit: '<path d="M4.2 9.5A8.3 8.3 0 1 1 3.7 13"/><path d="M4 4.8v4.9h4.9"/><path d="M12 7.8v4.7l3.2 2"/>',
  akceptace: '<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.6 2.6 4.9-5.3"/>',
  ucet: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.8 20c.5-4 3.3-6.2 7.2-6.2s6.7 2.2 7.2 6.2"/>',
  odhlasit: '<path d="M13.5 4.5h-7A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5h7"/><path d="M10.5 12H20M16.5 8.3 20.2 12l-3.7 3.7"/>',
  zvonek: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5h4"/>',
  vlajka: '<path d="M6 21V4"/><path d="M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0"/>',
  vic: '<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
};

export function ikona(nazev) {
  return `<svg class="ikona" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TVARY[nazev]}</svg>`;
}
