// Názvy akcí z auditu pro lidi, společné pro přehled a obrazovku Audit.
//
// Popis je záměrně podstatné jméno, ne sloveso: "úprava poptávky", ne
// "upravil poptávku". Čeština by u sloves vyžadovala rod, a jména v týmu jsou
// ženská i mužská - tohle funguje pro kohokoli.

const AKCE = {
  prihlaseni: 'přihlášení',
  odhlaseni: 'odhlášení',
  prihlaseni_selhalo: 'neúspěšné přihlášení',
  vytvoreni: 'vytvoření',
  zmena: 'úprava',
  smazani: 'smazání',
  obnoveni: 'obnovení',
  odpoved: 'odpověď na poptávku',
  anonymizace: 'smazání osobních údajů zákazníka',
  zmena_hesla: 'změna hesla',
  heslo_nastaveno: 'nastavení hesla',
  heslo_zadano: 'zadání hesla správcem',
  pozvanka_odeslana: 'odeslání pozvánky',
  reset_hesla_odeslan: 'odeslání odkazu na heslo',
  '2fa_zapnuto': 'zapnutí dvoufázového ověření',
  '2fa_vypnuto': 'vypnutí dvoufázového ověření',
  opakovane_odeslani: 'opakované odeslání e-mailu',
  hromadne_odeslani: 'hromadné odeslání e-mailů',
  promo_akce_ukonceni: 'předčasné ukončení cenové akce',
  stranka_zverejneni: 'zveřejnění stránky',
  stranka_zahozeni: 'zahození rozdělaných změn stránky',
  stranka_navrat: 'návrat ke starší podobě stránky',
  akceptace_import: 'načtení zadání k otestování',
  akceptace_vysledek: 'výsledek testu',
  akceptace_k_pretestovani: 'vrácení k přetestování',
  akceptace_hlaseni: 'hlášení problému',
  akceptace_hlaseni_presun: 'přesun hlášení do jiné verze',
  akceptace_testeri: 'výběr testerů',
  akceptace_tester_odebran: 'odebrání testera',
  akceptace_oznameni: 'oznámení testerům',
  akceptace_schvaleni: 'schválení verze',
  akceptace_nasazeni: 'nasazení verze do produkce',
};

// 2. pád, protože se skládá do "úprava uživatele Jan Novák".
const ENTITY = {
  uzivatel: 'uživatele',
  poptavka: 'poptávky',
  nastaveni: 'nastavení',
  poukaz: 'poukazu',
  rezervace: 'přihlášky',
  termin: 'termínu',
  misto: 'místa',
  produkt: 'nabídky',
  promo_akce: 'cenové akce',
  galerie: 'fotogalerie',
  stranka: 'stránky',
  soubor: 'souboru',
  zakaznik: 'zákazníka',
  email: 'e-mailu',
  email_sablona: 'šablony e-mailu',
  dph_sazba: 'sazby DPH',
  akceptace_hlaseni: 'hlášení problému',
  voucher: 'voucheru',
  voucher_import: 'importu voucherů',
  voucher_prodejce: 'prodejce voucherů',
};

const S_ENTITOU = ['vytvoreni', 'zmena', 'smazani', 'obnoveni'];

export function nazevAkce({ akce, entita }) {
  const nazev = AKCE[akce] ?? akce;
  return S_ENTITOU.includes(akce) ? `${nazev} ${ENTITY[entita] ?? entita}` : nazev;
}

export function popisAkce(a) {
  const nazev = nazevAkce(a);
  if (!a.popis) return nazev;
  return S_ENTITOU.includes(a.akce) ? `${nazev} ${a.popis}` : `${nazev} (${a.popis})`;
}
